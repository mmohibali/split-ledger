SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID('dbo.SeqInvoiceNumber', 'SO') IS NULL
BEGIN
    CREATE SEQUENCE dbo.SeqInvoiceNumber
        AS BIGINT
        START WITH 1001
        INCREMENT BY 1;
END
GO

IF OBJECT_ID('dbo.Clients', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.Clients (
        ClientId     INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Clients PRIMARY KEY,
        Name         NVARCHAR(150) NOT NULL,
        Email        NVARCHAR(200) NOT NULL CONSTRAINT UQ_Clients_Email UNIQUE,
        Tier         NVARCHAR(20)  NOT NULL CONSTRAINT CK_Clients_Tier CHECK (Tier IN ('STANDARD', 'VIP')),
        CreatedAtUtc DATETIMEOFFSET(3) NOT NULL CONSTRAINT DF_Clients_CreatedAtUtc DEFAULT SYSUTCDATETIME()
    );
END
GO

IF OBJECT_ID('dbo.StaffMembers', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.StaffMembers (
        StaffId               INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_StaffMembers PRIMARY KEY,
        FullName              NVARCHAR(150) NOT NULL,
        Role                  NVARCHAR(80)  NOT NULL,
        ServiceCommissionRate DECIMAL(5,4)  NOT NULL CONSTRAINT CK_Staff_ServiceRate CHECK (ServiceCommissionRate >= 0 AND ServiceCommissionRate <= 1),
        ProductCommissionRate DECIMAL(5,4)  NOT NULL CONSTRAINT CK_Staff_ProductRate CHECK (ProductCommissionRate >= 0 AND ProductCommissionRate <= 1),
        TierBonusThreshold    DECIMAL(18,2) NOT NULL CONSTRAINT CK_Staff_Threshold CHECK (TierBonusThreshold >= 0),
        TierBonusRate         DECIMAL(5,4)  NOT NULL CONSTRAINT DF_Staff_TierBonusRate DEFAULT 0.0300,
        IsActive              BIT           NOT NULL CONSTRAINT DF_Staff_IsActive DEFAULT 1
    );
END
GO

IF OBJECT_ID('dbo.RetainerPacks', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.RetainerPacks (
        RetainerId      INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_RetainerPacks PRIMARY KEY,
        ClientId        INT NOT NULL CONSTRAINT FK_RetainerPacks_Clients FOREIGN KEY REFERENCES dbo.Clients(ClientId),
        PackName        NVARCHAR(150) NOT NULL,
        InitialAmount   DECIMAL(18,2) NOT NULL CONSTRAINT CK_RetainerPacks_Initial CHECK (InitialAmount > 0),
        RemainingAmount DECIMAL(18,2) NOT NULL CONSTRAINT CK_RetainerPacks_Remaining CHECK (RemainingAmount >= 0),
        ExpiresAtUtc    DATETIMEOFFSET(3) NOT NULL,
        CreatedAtUtc    DATETIMEOFFSET(3) NOT NULL CONSTRAINT DF_RetainerPacks_CreatedAtUtc DEFAULT SYSUTCDATETIME()
    );

    CREATE NONCLUSTERED INDEX IX_RetainerPacks_ClientId ON dbo.RetainerPacks (ClientId) INCLUDE (RemainingAmount, ExpiresAtUtc);
END
GO

IF OBJECT_ID('dbo.Settlements', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.Settlements (
        SettlementId   INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Settlements PRIMARY KEY,
        InvoiceNumber  NVARCHAR(32) NOT NULL CONSTRAINT UQ_Settlements_InvoiceNumber UNIQUE,
        ClientId       INT NOT NULL CONSTRAINT FK_Settlements_Clients FOREIGN KEY REFERENCES dbo.Clients(ClientId),
        IdempotencyKey UNIQUEIDENTIFIER NOT NULL CONSTRAINT UQ_Settlements_IdempotencyKey UNIQUE,
        Subtotal       DECIMAL(18,2) NOT NULL CONSTRAINT CK_Settlements_Subtotal CHECK (Subtotal >= 0),
        DiscountAmount DECIMAL(18,2) NOT NULL CONSTRAINT DF_Settlements_Discount DEFAULT 0 CHECK (DiscountAmount >= 0),
        TaxRate        DECIMAL(5,4)  NOT NULL CONSTRAINT DF_Settlements_TaxRate DEFAULT 0.0800,
        TaxAmount      DECIMAL(18,2) NOT NULL CONSTRAINT CK_Settlements_Tax CHECK (TaxAmount >= 0),
        TipsTotal      DECIMAL(18,2) NOT NULL CONSTRAINT DF_Settlements_Tips DEFAULT 0 CHECK (TipsTotal >= 0),
        TotalAmount    DECIMAL(18,2) NOT NULL CONSTRAINT CK_Settlements_Total CHECK (TotalAmount >= 0),
        Status         NVARCHAR(20)  NOT NULL CONSTRAINT DF_Settlements_Status DEFAULT 'POSTED' CHECK (Status IN ('POSTED', 'VOIDED')),
        VoidReason     NVARCHAR(300) NULL,
        VoidedAtUtc    DATETIMEOFFSET(3) NULL,
        CreatedAtUtc   DATETIMEOFFSET(3) NOT NULL CONSTRAINT DF_Settlements_CreatedAtUtc DEFAULT SYSUTCDATETIME()
    );

    CREATE NONCLUSTERED INDEX IX_Settlements_CreatedAtUtc ON dbo.Settlements (CreatedAtUtc DESC) INCLUDE (Status, ClientId, TotalAmount);
END
GO

IF OBJECT_ID('dbo.SettlementLines', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.SettlementLines (
        LineId       INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_SettlementLines PRIMARY KEY,
        SettlementId INT NOT NULL CONSTRAINT FK_SettlementLines_Settlements FOREIGN KEY REFERENCES dbo.Settlements(SettlementId),
        StaffId      INT NOT NULL CONSTRAINT FK_SettlementLines_Staff FOREIGN KEY REFERENCES dbo.StaffMembers(StaffId),
        ItemType     NVARCHAR(20)  NOT NULL CONSTRAINT CK_SettlementLines_ItemType CHECK (ItemType IN ('SERVICE', 'PRODUCT')),
        Description  NVARCHAR(200) NOT NULL,
        Quantity     INT           NOT NULL CONSTRAINT CK_SettlementLines_Qty CHECK (Quantity > 0),
        UnitPrice    DECIMAL(18,2) NOT NULL CONSTRAINT CK_SettlementLines_UnitPrice CHECK (UnitPrice >= 0),
        LineTotal    DECIMAL(18,2) NOT NULL CONSTRAINT CK_SettlementLines_LineTotal CHECK (LineTotal >= 0),
        TipAmount    DECIMAL(18,2) NOT NULL CONSTRAINT DF_SettlementLines_Tip DEFAULT 0 CHECK (TipAmount >= 0)
    );

    CREATE NONCLUSTERED INDEX IX_SettlementLines_SettlementId ON dbo.SettlementLines (SettlementId);
    CREATE NONCLUSTERED INDEX IX_SettlementLines_StaffId ON dbo.SettlementLines (StaffId) INCLUDE (SettlementId, ItemType, LineTotal, TipAmount);
END
GO

IF OBJECT_ID('dbo.SettlementTenders', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.SettlementTenders (
        TenderId      INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_SettlementTenders PRIMARY KEY,
        SettlementId  INT NOT NULL CONSTRAINT FK_SettlementTenders_Settlements FOREIGN KEY REFERENCES dbo.Settlements(SettlementId),
        Method        NVARCHAR(20)  NOT NULL CONSTRAINT CK_SettlementTenders_Method CHECK (Method IN ('CARD', 'BANK_TRANSFER', 'RETAINER', 'CREDIT_NOTE')),
        RetainerId    INT NULL CONSTRAINT FK_SettlementTenders_Retainer FOREIGN KEY REFERENCES dbo.RetainerPacks(RetainerId),
        Amount        DECIMAL(18,2) NOT NULL CONSTRAINT CK_SettlementTenders_Amount CHECK (Amount > 0),
        ReferenceCode NVARCHAR(100) NULL
    );

    CREATE NONCLUSTERED INDEX IX_SettlementTenders_SettlementId ON dbo.SettlementTenders (SettlementId);
END
GO

IF OBJECT_ID('dbo.RetainerLedger', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.RetainerLedger (
        LedgerEntryId INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_RetainerLedger PRIMARY KEY,
        RetainerId    INT NOT NULL CONSTRAINT FK_RetainerLedger_Retainer FOREIGN KEY REFERENCES dbo.RetainerPacks(RetainerId),
        SettlementId  INT NULL CONSTRAINT FK_RetainerLedger_Settlement FOREIGN KEY REFERENCES dbo.Settlements(SettlementId),
        EntryType     NVARCHAR(20)  NOT NULL CONSTRAINT CK_RetainerLedger_Type CHECK (EntryType IN ('INITIAL', 'DRAWDOWN', 'REVERSAL')),
        DeltaAmount   DECIMAL(18,2) NOT NULL,
        BalanceAfter  DECIMAL(18,2) NOT NULL CONSTRAINT CK_RetainerLedger_Balance CHECK (BalanceAfter >= 0),
        Notes         NVARCHAR(250) NULL,
        CreatedAtUtc  DATETIMEOFFSET(3) NOT NULL CONSTRAINT DF_RetainerLedger_CreatedAtUtc DEFAULT SYSUTCDATETIME()
    );

    CREATE NONCLUSTERED INDEX IX_RetainerLedger_RetainerId_CreatedAtUtc ON dbo.RetainerLedger (RetainerId, CreatedAtUtc DESC);
END
GO