SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

IF NOT EXISTS (SELECT 1 FROM dbo.Clients)
BEGIN
    INSERT INTO dbo.Clients (Name, Email, Tier) VALUES
    (N'Northstar Robotics',  N'ap@northstar-robotics.io', 'VIP'),
    (N'Verve Architecture',  N'finance@verve-arch.com',   'VIP'),
    (N'Kestrel Commerce',    N'billing@kestrelshop.co',   'STANDARD'),
    (N'Solstice Media Lab',  N'ops@solsticelab.tv',       'STANDARD');
END
GO

IF NOT EXISTS (SELECT 1 FROM dbo.StaffMembers)
BEGIN
    INSERT INTO dbo.StaffMembers (FullName, Role, ServiceCommissionRate, ProductCommissionRate, TierBonusThreshold, TierBonusRate) VALUES
    (N'Amina Tariq',   N'Principal Brand Strategist', 0.2500, 0.1000, 2000.00, 0.0300),
    (N'Devon Brooks',  N'Lead Systems Designer',      0.2200, 0.1000, 1800.00, 0.0300),
    (N'Hana Sato',     N'Senior Motion Director',     0.2000, 0.1200, 1500.00, 0.0300),
    (N'Lucas Almeida', N'Creative Technologist',      0.1800, 0.1000, 1500.00, 0.0250);
END
GO

IF NOT EXISTS (SELECT 1 FROM dbo.RetainerPacks)
BEGIN
    DECLARE @NorthstarId INT = (SELECT ClientId FROM dbo.Clients WHERE Email = N'ap@northstar-robotics.io');
    DECLARE @VerveId     INT = (SELECT ClientId FROM dbo.Clients WHERE Email = N'finance@verve-arch.com');
    DECLARE @KestrelId   INT = (SELECT ClientId FROM dbo.Clients WHERE Email = N'billing@kestrelshop.co');

    INSERT INTO dbo.RetainerPacks (ClientId, PackName, InitialAmount, RemainingAmount, ExpiresAtUtc) VALUES
    (@NorthstarId, N'Q1 Engineering & Brand Retainer', 5000.00, 5000.00, DATEADD(MONTH, 6, SYSUTCDATETIME())),
    (@VerveId,     N'Visual Identity Credit Pack',     2500.00, 2500.00, DATEADD(MONTH, 4, SYSUTCDATETIME())),
    (@KestrelId,   N'Growth Sprint Prepay',            1200.00, 1200.00, DATEADD(MONTH, 3, SYSUTCDATETIME()));

    INSERT INTO dbo.RetainerLedger (RetainerId, SettlementId, EntryType, DeltaAmount, BalanceAfter, Notes)
    SELECT RetainerId, NULL, 'INITIAL', InitialAmount, RemainingAmount, CONCAT('Initial funding: ', PackName)
    FROM dbo.RetainerPacks;
END
GO

-- Seed 2 realistic posted settlements through the actual stored procedure so balances & ledgers stay consistent
IF NOT EXISTS (SELECT 1 FROM dbo.Settlements)
BEGIN
    DECLARE @Client1 INT = (SELECT ClientId FROM dbo.Clients WHERE Email = N'ap@northstar-robotics.io');
    DECLARE @Client2 INT = (SELECT ClientId FROM dbo.Clients WHERE Email = N'finance@verve-arch.com');
    DECLARE @Retainer1 INT = (SELECT TOP 1 RetainerId FROM dbo.RetainerPacks WHERE ClientId = @Client1);
    DECLARE @Staff1 INT = (SELECT TOP 1 StaffId FROM dbo.StaffMembers WHERE FullName = N'Amina Tariq');
    DECLARE @Staff2 INT = (SELECT TOP 1 StaffId FROM dbo.StaffMembers WHERE FullName = N'Devon Brooks');
    DECLARE @Staff3 INT = (SELECT TOP 1 StaffId FROM dbo.StaffMembers WHERE FullName = N'Hana Sato');

    DECLARE @Lines1 dbo.SettlementLineInput;
    INSERT INTO @Lines1 VALUES
        (@Staff1, 'SERVICE', N'Architecture & Brand System Audit', 1, 1800.00, 100.00),
        (@Staff2, 'PRODUCT', N'Component Token Kit License',       1,  450.00,   0.00);
    -- Subtotal = 2250, Discount = 150, Taxable = 2100, Tax (8%) = 168.00, Tips = 100.00 => Total = 2368.00
    DECLARE @Tenders1 dbo.TenderSplitInput;
    INSERT INTO @Tenders1 VALUES
        ('RETAINER', @Retainer1, 1500.00, N'RET-INIT-01'),
        ('CARD',     NULL,        868.00, N'VISA-4242');

    EXEC dbo.usp_PostSplitSettlement
        @ClientId       = @Client1,
        @IdempotencyKey = '11111111-1111-1111-1111-111111111111',
        @DiscountAmount = 150.00,
        @TaxRate        = 0.0800,
        @Lines          = @Lines1,
        @Tenders        = @Tenders1;

    DECLARE @Lines2 dbo.SettlementLineInput;
    INSERT INTO @Lines2 VALUES
        (@Staff3, 'SERVICE', N'Launch Reel Direction & Color Grade', 2, 850.00, 75.00);
    -- Subtotal = 1700, Discount = 0, Tax (8%) = 136.00, Tips = 75.00 => Total = 1911.00
    DECLARE @Tenders2 dbo.TenderSplitInput;
    INSERT INTO @Tenders2 VALUES
        ('BANK_TRANSFER', NULL, 1911.00, N'WIRE-88210');

    EXEC dbo.usp_PostSplitSettlement
        @ClientId       = @Client2,
        @IdempotencyKey = '22222222-2222-2222-2222-222222222222',
        @DiscountAmount = 0.00,
        @TaxRate        = 0.0800,
        @Lines          = @Lines2,
        @Tenders        = @Tenders2;
END
GO