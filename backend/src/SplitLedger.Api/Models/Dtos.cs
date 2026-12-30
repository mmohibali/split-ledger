using System.ComponentModel.DataAnnotations;

namespace SplitLedger.Api.Models;

public sealed record ClientDto(int ClientId, string Name, string Email, string Tier);

public sealed record StaffMemberDto(
    int StaffId,
    string FullName,
    string Role,
    decimal ServiceCommissionRate,
    decimal ProductCommissionRate,
    decimal TierBonusThreshold,
    decimal TierBonusRate);

public sealed record WorkspaceMetaDto(
    IReadOnlyList<ClientDto> Clients,
    IReadOnlyList<StaffMemberDto> Staff);

public sealed record SettlementLineRequest(
    [Range(1, int.MaxValue)] int StaffId,
    [Required] string ItemType,
    [Required, MaxLength(200)] string Description,
    [Range(1, 10000)] int Quantity,
    [Range(0, 1000000)] decimal UnitPrice,
    [Range(0, 100000)] decimal TipAmount);

public sealed record TenderSplitRequest(
    [Required] string Method,
    int? RetainerId,
    [Range(0.01, 10000000)] decimal Amount,
    [MaxLength(100)] string? ReferenceCode);

public sealed record CreateSettlementRequest(
    [Range(1, int.MaxValue)] int ClientId,
    [Range(0, 10000000)] decimal DiscountAmount,
    [Range(0, 0.5)] decimal TaxRate,
    [Required, MinLength(1)] List<SettlementLineRequest> Lines,
    [Required, MinLength(1)] List<TenderSplitRequest> Tenders);

public sealed record VoidSettlementRequest(
    [Required, MinLength(3), MaxLength(300)] string Reason);

public sealed record SettlementHeaderDto(
    int SettlementId,
    string InvoiceNumber,
    int ClientId,
    string ClientName,
    Guid IdempotencyKey,
    decimal Subtotal,
    decimal DiscountAmount,
    decimal TaxRate,
    decimal TaxAmount,
    decimal TipsTotal,
    decimal TotalAmount,
    string Status,
    string? VoidReason,
    DateTimeOffset? VoidedAtUtc,
    DateTimeOffset CreatedAtUtc,
    bool IsReplay);

public sealed record SettlementSummaryDto(
    int SettlementId,
    string InvoiceNumber,
    int ClientId,
    string ClientName,
    Guid IdempotencyKey,
    decimal Subtotal,
    decimal DiscountAmount,
    decimal TaxRate,
    decimal TaxAmount,
    decimal TipsTotal,
    decimal TotalAmount,
    string Status,
    string? VoidReason,
    DateTimeOffset? VoidedAtUtc,
    DateTimeOffset CreatedAtUtc,
    int TenderCount);

public sealed record SettlementLineDto(
    int LineId,
    int SettlementId,
    int StaffId,
    string StaffName,
    string ItemType,
    string Description,
    int Quantity,
    decimal UnitPrice,
    decimal LineTotal,
    decimal TipAmount);

public sealed record SettlementTenderDto(
    int TenderId,
    int SettlementId,
    string Method,
    int? RetainerId,
    decimal Amount,
    string? ReferenceCode);

public sealed record SettlementReceiptDto(
    SettlementHeaderDto Header,
    IReadOnlyList<SettlementLineDto> Lines,
    IReadOnlyList<SettlementTenderDto> Tenders);

public sealed record RetainerPackDto(
    int RetainerId,
    int ClientId,
    string ClientName,
    string PackName,
    decimal InitialAmount,
    decimal RemainingAmount,
    decimal UtilizationPct,
    DateTimeOffset ExpiresAtUtc,
    DateTimeOffset CreatedAtUtc);

public sealed record RetainerLedgerEntryDto(
    int LedgerEntryId,
    int RetainerId,
    int? SettlementId,
    string? InvoiceNumber,
    string EntryType,
    decimal DeltaAmount,
    decimal BalanceAfter,
    string? Notes,
    DateTimeOffset CreatedAtUtc);

public sealed record RetainerSummaryDto(
    IReadOnlyList<RetainerPackDto> Packs,
    IReadOnlyList<RetainerLedgerEntryDto> Ledger);

public sealed record StaffPayoutRowDto(
    int StaffId,
    string FullName,
    string Role,
    decimal ServiceRevenue,
    decimal ProductRevenue,
    decimal NetTotalRevenue,
    decimal BaseCommission,
    decimal TierBonus,
    decimal TipsTotal,
    decimal TotalPayout,
    decimal StudioRevenueSharePct);