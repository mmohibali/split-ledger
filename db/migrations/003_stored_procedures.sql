SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

/* ============================================================================
   1. usp_GetSettlementById (shared helper returning 3 result sets)
   ============================================================================ */
CREATE OR ALTER PROCEDURE dbo.usp_GetSettlementById
    @SettlementId INT,
    @IsReplay     BIT = 0
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Settlements WHERE SettlementId = @SettlementId)
        THROW 50008, 'Settlement not found.', 1;

    SELECT
        s.SettlementId,
        s.InvoiceNumber,
        s.ClientId,
        c.Name AS ClientName,
        s.IdempotencyKey,
        s.Subtotal,
        s.DiscountAmount,
        s.TaxRate,
        s.TaxAmount,
        s.TipsTotal,
        s.TotalAmount,
        s.Status,
        s.VoidReason,
        s.VoidedAtUtc,
        s.CreatedAtUtc,
        @IsReplay AS IsReplay
    FROM dbo.Settlements s
    INNER JOIN dbo.Clients c ON c.ClientId = s.ClientId
    WHERE s.SettlementId = @SettlementId;

    SELECT
        sl.LineId,
        sl.SettlementId,
        sl.StaffId,
        sm.FullName AS StaffName,
        sl.ItemType,
        sl.Description,
        sl.Quantity,
        sl.UnitPrice,
        sl.LineTotal,
        sl.TipAmount
    FROM dbo.SettlementLines sl
    INNER JOIN dbo.StaffMembers sm ON sm.StaffId = sl.StaffId
    WHERE sl.SettlementId = @SettlementId
    ORDER BY sl.LineId ASC;

    SELECT
        st.TenderId,
        st.SettlementId,
        st.Method,
        st.RetainerId,
        st.Amount,
        st.ReferenceCode
    FROM dbo.SettlementTenders st
    WHERE st.SettlementId = @SettlementId
    ORDER BY st.TenderId ASC;
END
GO

/* ============================================================================
   2. usp_PostSplitSettlement (Atomic TVP + Idempotency + UPDLOCK Retainer Lock)
   ============================================================================ */
CREATE OR ALTER PROCEDURE dbo.usp_PostSplitSettlement
    @ClientId       INT,
    @IdempotencyKey UNIQUEIDENTIFIER,
    @DiscountAmount DECIMAL(18,2) = 0,
    @TaxRate        DECIMAL(5,4)  = 0.0800,
    @Lines          dbo.SettlementLineInput READONLY,
    @Tenders        dbo.TenderSplitInput    READONLY
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRAN;

        -- Step 1: Idempotency check under range/update lock to serialize duplicate retries
        DECLARE @ExistingSettlementId INT = NULL;
        SELECT @ExistingSettlementId = s.SettlementId
        FROM dbo.Settlements s WITH (UPDLOCK, HOLDLOCK)
        WHERE s.IdempotencyKey = @IdempotencyKey;

        IF @ExistingSettlementId IS NOT NULL
        BEGIN
            COMMIT TRAN;
            EXEC dbo.usp_GetSettlementById @SettlementId = @ExistingSettlementId, @IsReplay = 1;
            RETURN;
        END

        -- Step 2: Input invariants
        IF NOT EXISTS (SELECT 1 FROM dbo.Clients WHERE ClientId = @ClientId)
            THROW 50008, 'Client not found.', 1;

        IF NOT EXISTS (SELECT 1 FROM @Lines)
            THROW 50004, 'At least one line item is required.', 1;

        IF NOT EXISTS (SELECT 1 FROM @Tenders)
            THROW 50005, 'At least one payment tender is required.', 1;

        IF EXISTS (SELECT 1 FROM @Lines WHERE Quantity <= 0 OR UnitPrice < 0 OR TipAmount < 0 OR ItemType NOT IN ('SERVICE', 'PRODUCT'))
            THROW 50004, 'One or more line items contain invalid quantities, prices, tips, or item types.', 1;

        IF EXISTS (SELECT 1 FROM @Tenders WHERE Amount <= 0 OR Method NOT IN ('CARD', 'BANK_TRANSFER', 'RETAINER', 'CREDIT_NOTE'))
            THROW 50005, 'One or more tenders contain invalid amounts or methods.', 1;

        IF EXISTS (SELECT 1 FROM @Tenders WHERE Method = 'RETAINER' AND RetainerId IS NULL)
            THROW 50007, 'RetainerId is required when payment method is RETAINER.', 1;

        -- Step 3: Authoritative server-side financial calculations
        DECLARE @Subtotal DECIMAL(18,2);
        DECLARE @TipsTotal DECIMAL(18,2);

        SELECT
            @Subtotal  = CAST(SUM(CAST(Quantity AS DECIMAL(18,2)) * UnitPrice) AS DECIMAL(18,2)),
            @TipsTotal = CAST(SUM(TipAmount) AS DECIMAL(18,2))
        FROM @Lines;

        IF @DiscountAmount < 0 OR @DiscountAmount > @Subtotal
            THROW 50006, 'Discount amount must be between 0 and subtotal.', 1;

        DECLARE @TaxableBase DECIMAL(18,2) = @Subtotal - @DiscountAmount;
        DECLARE @TaxAmount   DECIMAL(18,2) = ROUND(@TaxableBase * @TaxRate, 2);
        DECLARE @TotalAmount DECIMAL(18,2) = @TaxableBase + @TaxAmount + @TipsTotal;

        DECLARE @TenderSum DECIMAL(18,2) = (SELECT CAST(SUM(Amount) AS DECIMAL(18,2)) FROM @Tenders);
        IF @TenderSum <> @TotalAmount
            THROW 50001, 'Tender total does not match settlement total.', 1;

        -- Step 4: Aggregate and pessimistically lock any retainer packs (ascending PK order prevents deadlocks)
        DECLARE @RetainerTotals TABLE (
            RetainerId INT NOT NULL PRIMARY KEY,
            DrawAmount DECIMAL(18,2) NOT NULL
        );

        INSERT INTO @RetainerTotals (RetainerId, DrawAmount)
        SELECT RetainerId, CAST(SUM(Amount) AS DECIMAL(18,2))
        FROM @Tenders
        WHERE Method = 'RETAINER'
        GROUP BY RetainerId;

        DECLARE @ExpectedRetainerCount INT = (SELECT COUNT(*) FROM @RetainerTotals);
        IF @ExpectedRetainerCount > 0
        BEGIN
            DECLARE @ValidLockedCount  INT = 0;
            DECLARE @InsufficientCount INT = 0;

            SELECT
                @ValidLockedCount  = COUNT(*),
                @InsufficientCount = SUM(CASE WHEN rp.RemainingAmount < rt.DrawAmount THEN 1 ELSE 0 END)
            FROM dbo.RetainerPacks rp WITH (UPDLOCK, HOLDLOCK)
            INNER JOIN @RetainerTotals rt ON rt.RetainerId = rp.RetainerId
            WHERE rp.ClientId = @ClientId
              AND rp.ExpiresAtUtc >= SYSUTCDATETIME();

            IF @ValidLockedCount <> @ExpectedRetainerCount
                THROW 50007, 'One or more retainers are invalid, expired, or do not belong to this client.', 1;

            IF ISNULL(@InsufficientCount, 0) > 0
                THROW 50002, 'Insufficient retainer balance.', 1;
        END

        -- Step 5: Persist immutable settlement header, lines, and tenders
        DECLARE @Seq BIGINT = NEXT VALUE FOR dbo.SeqInvoiceNumber;
        DECLARE @InvoiceNumber NVARCHAR(32) = CONCAT('INV-', YEAR(SYSUTCDATETIME()), '-', @Seq);

        INSERT INTO dbo.Settlements (
            InvoiceNumber, ClientId, IdempotencyKey,
            Subtotal, DiscountAmount, TaxRate, TaxAmount, TipsTotal, TotalAmount, Status
        )
        VALUES (
            @InvoiceNumber, @ClientId, @IdempotencyKey,
            @Subtotal, @DiscountAmount, @TaxRate, @TaxAmount, @TipsTotal, @TotalAmount, 'POSTED'
        );

        DECLARE @NewSettlementId INT = SCOPE_IDENTITY();

        INSERT INTO dbo.SettlementLines (
            SettlementId, StaffId, ItemType, Description, Quantity, UnitPrice, LineTotal, TipAmount
        )
        SELECT
            @NewSettlementId,
            StaffId,
            ItemType,
            Description,
            Quantity,
            UnitPrice,
            CAST(Quantity AS DECIMAL(18,2)) * UnitPrice,
            TipAmount
        FROM @Lines;

        INSERT INTO dbo.SettlementTenders (
            SettlementId, Method, RetainerId, Amount, ReferenceCode
        )
        SELECT
            @NewSettlementId,
            Method,
            RetainerId,
            Amount,
            ReferenceCode
        FROM @Tenders;

        -- Step 6: Deduct locked retainers & append immutable RetainerLedger entries
        IF @ExpectedRetainerCount > 0
        BEGIN
            DECLARE @UpdatedRetainers TABLE (
                RetainerId   INT NOT NULL,
                DrawAmount   DECIMAL(18,2) NOT NULL,
                BalanceAfter DECIMAL(18,2) NOT NULL
            );

            UPDATE rp
            SET rp.RemainingAmount = rp.RemainingAmount - rt.DrawAmount
            OUTPUT INSERTED.RetainerId, rt.DrawAmount, INSERTED.RemainingAmount
            INTO @UpdatedRetainers (RetainerId, DrawAmount, BalanceAfter)
            FROM dbo.RetainerPacks rp
            INNER JOIN @RetainerTotals rt ON rt.RetainerId = rp.RetainerId;

            INSERT INTO dbo.RetainerLedger (
                RetainerId, SettlementId, EntryType, DeltaAmount, BalanceAfter, Notes
            )
            SELECT
                RetainerId,
                @NewSettlementId,
                'DRAWDOWN',
                -DrawAmount,
                BalanceAfter,
                CONCAT('Settlement drawdown for ', @InvoiceNumber)
            FROM @UpdatedRetainers;
        END

        COMMIT TRAN;

        EXEC dbo.usp_GetSettlementById @SettlementId = @NewSettlementId, @IsReplay = 0;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0
            ROLLBACK TRAN;
        THROW;
    END CATCH
END
GO

/* ============================================================================
   3. usp_VoidSettlement (Immutable Reversal & Retainer Balance Restoration)
   ============================================================================ */
CREATE OR ALTER PROCEDURE dbo.usp_VoidSettlement
    @SettlementId INT,
    @VoidReason   NVARCHAR(300)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NULLIF(LTRIM(RTRIM(@VoidReason)), '') IS NULL
        THROW 50004, 'Void reason is required.', 1;

    BEGIN TRY
        BEGIN TRAN;

        DECLARE @CurrentStatus NVARCHAR(20);
        DECLARE @InvoiceNumber NVARCHAR(32);

        SELECT
            @CurrentStatus = Status,
            @InvoiceNumber = InvoiceNumber
        FROM dbo.Settlements WITH (UPDLOCK, HOLDLOCK)
        WHERE SettlementId = @SettlementId;

        IF @CurrentStatus IS NULL
            THROW 50008, 'Settlement not found.', 1;

        IF @CurrentStatus = 'VOIDED'
            THROW 50003, 'Settlement is already voided.', 1;

        UPDATE dbo.Settlements
        SET Status      = 'VOIDED',
            VoidReason  = @VoidReason,
            VoidedAtUtc = SYSUTCDATETIME()
        WHERE SettlementId = @SettlementId;

        DECLARE @RetainerRefunds TABLE (
            RetainerId   INT NOT NULL PRIMARY KEY,
            RefundAmount DECIMAL(18,2) NOT NULL
        );

        INSERT INTO @RetainerRefunds (RetainerId, RefundAmount)
        SELECT RetainerId, CAST(SUM(Amount) AS DECIMAL(18,2))
        FROM dbo.SettlementTenders
        WHERE SettlementId = @SettlementId
          AND Method = 'RETAINER'
          AND RetainerId IS NOT NULL
        GROUP BY RetainerId;

        IF EXISTS (SELECT 1 FROM @RetainerRefunds)
        BEGIN
            DECLARE @RestoredRetainers TABLE (
                RetainerId   INT NOT NULL,
                RefundAmount DECIMAL(18,2) NOT NULL,
                BalanceAfter DECIMAL(18,2) NOT NULL
            );

            UPDATE rp
            SET rp.RemainingAmount = rp.RemainingAmount + rr.RefundAmount
            OUTPUT INSERTED.RetainerId, rr.RefundAmount, INSERTED.RemainingAmount
            INTO @RestoredRetainers (RetainerId, RefundAmount, BalanceAfter)
            FROM dbo.RetainerPacks rp WITH (UPDLOCK, HOLDLOCK)
            INNER JOIN @RetainerRefunds rr ON rr.RetainerId = rp.RetainerId;

            INSERT INTO dbo.RetainerLedger (
                RetainerId, SettlementId, EntryType, DeltaAmount, BalanceAfter, Notes
            )
            SELECT
                RetainerId,
                @SettlementId,
                'REVERSAL',
                RefundAmount,
                BalanceAfter,
                CONCAT('Void reversal for ', @InvoiceNumber, ': ', @VoidReason)
            FROM @RestoredRetainers;
        END

        COMMIT TRAN;

        EXEC dbo.usp_GetSettlementById @SettlementId = @SettlementId, @IsReplay = 0;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0
            ROLLBACK TRAN;
        THROW;
    END CATCH
END
GO

/* ============================================================================
   4. usp_GetSettlements (Ledger Inspector Listing)
   ============================================================================ */
CREATE OR ALTER PROCEDURE dbo.usp_GetSettlements
    @Status   NVARCHAR(20)  = NULL,
    @ClientId INT           = NULL,
    @Search   NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        s.SettlementId,
        s.InvoiceNumber,
        s.ClientId,
        c.Name AS ClientName,
        s.IdempotencyKey,
        s.Subtotal,
        s.DiscountAmount,
        s.TaxRate,
        s.TaxAmount,
        s.TipsTotal,
        s.TotalAmount,
        s.Status,
        s.VoidReason,
        s.VoidedAtUtc,
        s.CreatedAtUtc,
        (SELECT COUNT(*) FROM dbo.SettlementTenders st WHERE st.SettlementId = s.SettlementId) AS TenderCount
    FROM dbo.Settlements s
    INNER JOIN dbo.Clients c ON c.ClientId = s.ClientId
    WHERE (@Status IS NULL OR s.Status = @Status)
      AND (@ClientId IS NULL OR s.ClientId = @ClientId)
      AND (
          @Search IS NULL
          OR s.InvoiceNumber LIKE '%' + @Search + '%'
          OR c.Name LIKE '%' + @Search + '%'
      )
    ORDER BY s.CreatedAtUtc DESC, s.SettlementId DESC;
END
GO

/* ============================================================================
   5. usp_GetClientRetainerSummary (Packs + Chronological Ledger)
   ============================================================================ */
CREATE OR ALTER PROCEDURE dbo.usp_GetClientRetainerSummary
    @ClientId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        rp.RetainerId,
        rp.ClientId,
        c.Name AS ClientName,
        rp.PackName,
        rp.InitialAmount,
        rp.RemainingAmount,
        CAST(ROUND(((rp.InitialAmount - rp.RemainingAmount) / rp.InitialAmount) * 100.0, 1) AS DECIMAL(5,1)) AS UtilizationPct,
        rp.ExpiresAtUtc,
        rp.CreatedAtUtc
    FROM dbo.RetainerPacks rp
    INNER JOIN dbo.Clients c ON c.ClientId = rp.ClientId
    WHERE (@ClientId IS NULL OR rp.ClientId = @ClientId)
    ORDER BY rp.RetainerId ASC;

    SELECT
        rl.LedgerEntryId,
        rl.RetainerId,
        rl.SettlementId,
        s.InvoiceNumber,
        rl.EntryType,
        rl.DeltaAmount,
        rl.BalanceAfter,
        rl.Notes,
        rl.CreatedAtUtc
    FROM dbo.RetainerLedger rl
    INNER JOIN dbo.RetainerPacks rp ON rp.RetainerId = rl.RetainerId
    LEFT JOIN dbo.Settlements s ON s.SettlementId = rl.SettlementId
    WHERE (@ClientId IS NULL OR rp.ClientId = @ClientId)
    ORDER BY rl.CreatedAtUtc DESC, rl.LedgerEntryId DESC;
END
GO

/* ============================================================================
   6. usp_GetStaffPayoutReport (Window Functions + Tiered Commission Accelerator)
   ============================================================================ */
CREATE OR ALTER PROCEDURE dbo.usp_GetStaffPayoutReport
    @FromUtc DATETIMEOFFSET(3),
    @ToUtc   DATETIMEOFFSET(3)
AS
BEGIN
    SET NOCOUNT ON;

    WITH NetLines AS (
        SELECT
            sl.StaffId,
            sl.ItemType,
            CAST(
                sl.LineTotal *
                CASE WHEN s.Subtotal > 0 THEN (s.Subtotal - s.DiscountAmount) / s.Subtotal ELSE 1.0 END
            AS DECIMAL(18,4)) AS NetLineRevenue,
            sl.TipAmount
        FROM dbo.SettlementLines sl
        INNER JOIN dbo.Settlements s ON s.SettlementId = sl.SettlementId
        WHERE s.Status = 'POSTED'
          AND s.CreatedAtUtc >= @FromUtc
          AND s.CreatedAtUtc < @ToUtc
    ),
    StaffAgg AS (
        SELECT
            sm.StaffId,
            sm.FullName,
            sm.Role,
            sm.ServiceCommissionRate,
            sm.ProductCommissionRate,
            sm.TierBonusThreshold,
            sm.TierBonusRate,
            CAST(ROUND(ISNULL(SUM(CASE WHEN nl.ItemType = 'SERVICE' THEN nl.NetLineRevenue ELSE 0 END), 0), 2) AS DECIMAL(18,2)) AS ServiceRevenue,
            CAST(ROUND(ISNULL(SUM(CASE WHEN nl.ItemType = 'PRODUCT' THEN nl.NetLineRevenue ELSE 0 END), 0), 2) AS DECIMAL(18,2)) AS ProductRevenue,
            CAST(ROUND(ISNULL(SUM(nl.TipAmount), 0), 2) AS DECIMAL(18,2)) AS TipsTotal
        FROM dbo.StaffMembers sm
        LEFT JOIN NetLines nl ON nl.StaffId = sm.StaffId
        WHERE sm.IsActive = 1
        GROUP BY
            sm.StaffId, sm.FullName, sm.Role,
            sm.ServiceCommissionRate, sm.ProductCommissionRate,
            sm.TierBonusThreshold, sm.TierBonusRate
    ),
    CommissionCalc AS (
        SELECT
            sa.*,
            (sa.ServiceRevenue + sa.ProductRevenue) AS NetTotalRevenue,
            CAST(ROUND(
                (sa.ServiceRevenue * sa.ServiceCommissionRate) +
                (sa.ProductRevenue * sa.ProductCommissionRate),
                2
            ) AS DECIMAL(18,2)) AS BaseCommission,
            CAST(ROUND(
                CASE
                    WHEN (sa.ServiceRevenue + sa.ProductRevenue) > sa.TierBonusThreshold
                    THEN ((sa.ServiceRevenue + sa.ProductRevenue) - sa.TierBonusThreshold) * sa.TierBonusRate
                    ELSE 0
                END,
                2
            ) AS DECIMAL(18,2)) AS TierBonus
        FROM StaffAgg sa
    )
    SELECT
        cc.StaffId,
        cc.FullName,
        cc.Role,
        cc.ServiceRevenue,
        cc.ProductRevenue,
        cc.NetTotalRevenue,
        cc.BaseCommission,
        cc.TierBonus,
        cc.TipsTotal,
        CAST(cc.BaseCommission + cc.TierBonus + cc.TipsTotal AS DECIMAL(18,2)) AS TotalPayout,
        CAST(
            CASE
                WHEN SUM(cc.NetTotalRevenue) OVER () > 0
                THEN ROUND((cc.NetTotalRevenue / SUM(cc.NetTotalRevenue) OVER ()) * 100.0, 1)
                ELSE 0
            END
        AS DECIMAL(5,1)) AS StudioRevenueSharePct
    FROM CommissionCalc cc
    ORDER BY TotalPayout DESC, cc.FullName ASC;
END
GO

/* ============================================================================
   7. usp_GetWorkspaceMeta (Clients & Active Staff for Checkout Dropdowns)
   ============================================================================ */
CREATE OR ALTER PROCEDURE dbo.usp_GetWorkspaceMeta
AS
BEGIN
    SET NOCOUNT ON;

    SELECT ClientId, Name, Email, Tier
    FROM dbo.Clients
    ORDER BY Name ASC;

    SELECT StaffId, FullName, Role, ServiceCommissionRate, ProductCommissionRate, TierBonusThreshold, TierBonusRate
    FROM dbo.StaffMembers
    WHERE IsActive = 1
    ORDER BY FullName ASC;
END
GO