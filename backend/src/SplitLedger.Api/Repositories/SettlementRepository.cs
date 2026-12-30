// backend/src/SplitLedger.Api/Repositories/SettlementRepository.cs
using System.Data;
using Dapper;
using Microsoft.Data.SqlClient;
using SplitLedger.Api.Models;

namespace SplitLedger.Api.Repositories;

public sealed class SettlementRepository : ISettlementRepository
{
    private readonly string _connectionString;

    public SettlementRepository(IConfiguration configuration)
    {
        _connectionString = configuration.GetConnectionString("DefaultConnection")
            ?? throw new InvalidOperationException("Connection string 'DefaultConnection' is missing.");
    }

    public SettlementRepository(string connectionString)
    {
        _connectionString = connectionString;
    }

    private SqlConnection CreateConnection() => new(_connectionString);

    public async Task<WorkspaceMetaDto> GetWorkspaceMetaAsync(CancellationToken ct = default)
    {
        await using var conn = CreateConnection();
        using var multi = await conn.QueryMultipleAsync(
            new CommandDefinition("dbo.usp_GetWorkspaceMeta", commandType: CommandType.StoredProcedure, cancellationToken: ct));

        var clients = (await multi.ReadAsync<ClientDto>()).ToList();
        var staff = (await multi.ReadAsync<StaffMemberDto>()).ToList();
        return new WorkspaceMetaDto(clients, staff);
    }

    public async Task<SettlementReceiptDto> PostSplitSettlementAsync(
        Guid idempotencyKey,
        CreateSettlementRequest request,
        CancellationToken ct = default)
    {
        var linesTable = BuildLinesTvp(request.Lines);
        var tendersTable = BuildTendersTvp(request.Tenders);

        var parameters = new DynamicParameters();
        parameters.Add("@ClientId", request.ClientId, DbType.Int32);
        parameters.Add("@IdempotencyKey", idempotencyKey, DbType.Guid);
        parameters.Add("@DiscountAmount", request.DiscountAmount, DbType.Decimal);
        parameters.Add("@TaxRate", request.TaxRate, DbType.Decimal);
        parameters.Add("@Lines", linesTable.AsTableValuedParameter("dbo.SettlementLineInput"));
        parameters.Add("@Tenders", tendersTable.AsTableValuedParameter("dbo.TenderSplitInput"));

        await using var conn = CreateConnection();
        using var multi = await conn.QueryMultipleAsync(
            new CommandDefinition("dbo.usp_PostSplitSettlement", parameters, commandType: CommandType.StoredProcedure, cancellationToken: ct));

        return await ReadReceiptAsync(multi);
    }

    public async Task<IReadOnlyList<SettlementSummaryDto>> GetSettlementsAsync(
        string? status,
        int? clientId,
        string? search,
        CancellationToken ct = default)
    {
        await using var conn = CreateConnection();
        var rows = await conn.QueryAsync<SettlementSummaryDto>(
            new CommandDefinition(
                "dbo.usp_GetSettlements",
                new { Status = status, ClientId = clientId, Search = search },
                commandType: CommandType.StoredProcedure,
                cancellationToken: ct));

        return rows.ToList();
    }

    public async Task<SettlementReceiptDto> GetSettlementByIdAsync(int settlementId, CancellationToken ct = default)
    {
        await using var conn = CreateConnection();
        using var multi = await conn.QueryMultipleAsync(
            new CommandDefinition(
                "dbo.usp_GetSettlementById",
                new { SettlementId = settlementId, IsReplay = false },
                commandType: CommandType.StoredProcedure,
                cancellationToken: ct));

        return await ReadReceiptAsync(multi);
    }

    public async Task<SettlementReceiptDto> VoidSettlementAsync(int settlementId, string reason, CancellationToken ct = default)
    {
        await using var conn = CreateConnection();
        using var multi = await conn.QueryMultipleAsync(
            new CommandDefinition(
                "dbo.usp_VoidSettlement",
                new { SettlementId = settlementId, VoidReason = reason },
                commandType: CommandType.StoredProcedure,
                cancellationToken: ct));

        return await ReadReceiptAsync(multi);
    }

    public async Task<RetainerSummaryDto> GetRetainerSummaryAsync(int? clientId, CancellationToken ct = default)
    {
        await using var conn = CreateConnection();
        using var multi = await conn.QueryMultipleAsync(
            new CommandDefinition(
                "dbo.usp_GetClientRetainerSummary",
                new { ClientId = clientId },
                commandType: CommandType.StoredProcedure,
                cancellationToken: ct));

        var packs = (await multi.ReadAsync<RetainerPackDto>()).ToList();
        var ledger = (await multi.ReadAsync<RetainerLedgerEntryDto>()).ToList();
        return new RetainerSummaryDto(packs, ledger);
    }

    public async Task<IReadOnlyList<StaffPayoutRowDto>> GetStaffPayoutReportAsync(
        DateTimeOffset fromUtc,
        DateTimeOffset toUtc,
        CancellationToken ct = default)
    {
        await using var conn = CreateConnection();
        var rows = await conn.QueryAsync<StaffPayoutRowDto>(
            new CommandDefinition(
                "dbo.usp_GetStaffPayoutReport",
                new { FromUtc = fromUtc, ToUtc = toUtc },
                commandType: CommandType.StoredProcedure,
                cancellationToken: ct));

        return rows.ToList();
    }

    private static async Task<SettlementReceiptDto> ReadReceiptAsync(SqlMapper.GridReader multi)
    {
        var header = await multi.ReadSingleAsync<SettlementHeaderDto>();
        var lines = (await multi.ReadAsync<SettlementLineDto>()).ToList();
        var tenders = (await multi.ReadAsync<SettlementTenderDto>()).ToList();
        return new SettlementReceiptDto(header, lines, tenders);
    }

    private static DataTable BuildLinesTvp(IEnumerable<SettlementLineRequest> lines)
    {
        var table = new DataTable();
        table.Columns.Add("StaffId", typeof(int));
        table.Columns.Add("ItemType", typeof(string));
        table.Columns.Add("Description", typeof(string));
        table.Columns.Add("Quantity", typeof(int));
        table.Columns.Add("UnitPrice", typeof(decimal));
        table.Columns.Add("TipAmount", typeof(decimal));

        foreach (var l in lines)
        {
            table.Rows.Add(
                l.StaffId,
                l.ItemType.Trim().ToUpperInvariant(),
                l.Description.Trim(),
                l.Quantity,
                l.UnitPrice,
                l.TipAmount);
        }

        return table;
    }

    private static DataTable BuildTendersTvp(IEnumerable<TenderSplitRequest> tenders)
    {
        var table = new DataTable();
        table.Columns.Add("Method", typeof(string));
        table.Columns.Add("RetainerId", typeof(int));
        table.Columns.Add("Amount", typeof(decimal));
        table.Columns.Add("ReferenceCode", typeof(string));

        foreach (var t in tenders)
        {
            table.Rows.Add(
                t.Method.Trim().ToUpperInvariant(),
                t.RetainerId.HasValue ? t.RetainerId.Value : DBNull.Value,
                t.Amount,
                string.IsNullOrWhiteSpace(t.ReferenceCode) ? DBNull.Value : t.ReferenceCode.Trim());
        }

        return table;
    }
}