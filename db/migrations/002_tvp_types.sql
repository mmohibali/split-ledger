SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

IF TYPE_ID('dbo.SettlementLineInput') IS NULL
BEGIN
    CREATE TYPE dbo.SettlementLineInput AS TABLE (
        StaffId     INT           NOT NULL,
        ItemType    NVARCHAR(20)  NOT NULL,
        Description NVARCHAR(200) NOT NULL,
        Quantity    INT           NOT NULL,
        UnitPrice   DECIMAL(18,2) NOT NULL,
        TipAmount   DECIMAL(18,2) NOT NULL
    );
END
GO

IF TYPE_ID('dbo.TenderSplitInput') IS NULL
BEGIN
    CREATE TYPE dbo.TenderSplitInput AS TABLE (
        Method        NVARCHAR(20)  NOT NULL,
        RetainerId    INT           NULL,
        Amount        DECIMAL(18,2) NOT NULL,
        ReferenceCode NVARCHAR(100) NULL
    );
END
GO