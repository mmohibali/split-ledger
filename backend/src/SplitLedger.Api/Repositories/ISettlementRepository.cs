// backend/src/SplitLedger.Api/Repositories/ISettlementRepository.cs
using SplitLedger.Api.Models;

namespace SplitLedger.Api.Repositories;

public interface ISettlementRepository
{
    Task<WorkspaceMetaDto> GetWorkspaceMetaAsync(CancellationToken ct = default);
    Task<SettlementReceiptDto> PostSplitSettlementAsync(Guid idempotencyKey, CreateSettlementRequest request, CancellationToken ct = default);
    Task<IReadOnlyList<SettlementSummaryDto>> GetSettlementsAsync(string? status, int? clientId, string? search, CancellationToken ct = default);
    Task<SettlementReceiptDto> GetSettlementByIdAsync(int settlementId, CancellationToken ct = default);
    Task<SettlementReceiptDto> VoidSettlementAsync(int settlementId, string reason, CancellationToken ct = default);
    Task<RetainerSummaryDto> GetRetainerSummaryAsync(int? clientId, CancellationToken ct = default);
    Task<IReadOnlyList<StaffPayoutRowDto>> GetStaffPayoutReportAsync(DateTimeOffset fromUtc, DateTimeOffset toUtc, CancellationToken ct = default);
}