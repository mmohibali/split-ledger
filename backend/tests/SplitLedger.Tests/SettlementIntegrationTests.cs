using Dapper;
using Microsoft.Data.SqlClient;
using SplitLedger.Api.Models;
using SplitLedger.Api.Repositories;

namespace SplitLedger.Tests;

public sealed class SettlementIntegrationTests
{
    private const string ConnectionString =
        "Server=localhost,1433;Database=SplitLedgerDb;User Id=sa;Password=SplitLedger!2026;TrustServerCertificate=True;MultipleActiveResultSets=True;";

    private readonly SettlementRepository _repo = new(ConnectionString);

    private static async Task<(int ClientId, int RetainerId, int StaffId)> CreateIsolatedFixtureAsync(decimal retainerAmount)
    {
        await using var conn = new SqlConnection(ConnectionString);
        var uniqueEmail = $"test-{Guid.NewGuid():N}@splitledger.test";

        var clientId = await conn.ExecuteScalarAsync<int>(
            "INSERT INTO dbo.Clients (Name, Email, Tier) OUTPUT INSERTED.ClientId VALUES (@Name, @Email, 'VIP');",
            new { Name = $"Test Client {uniqueEmail[..12]}", Email = uniqueEmail });

        var retainerId = await conn.ExecuteScalarAsync<int>(
            """
            INSERT INTO dbo.RetainerPacks (ClientId, PackName, InitialAmount, RemainingAmount, ExpiresAtUtc)
            OUTPUT INSERTED.RetainerId
            VALUES (@ClientId, 'Test Retainer', @Amt, @Amt, DATEADD(DAY, 30, SYSUTCDATETIME()));
            """,
            new { ClientId = clientId, Amt = retainerAmount });

        await conn.ExecuteAsync(
            """
            INSERT INTO dbo.RetainerLedger (RetainerId, SettlementId, EntryType, DeltaAmount, BalanceAfter, Notes)
            VALUES (@RetainerId, NULL, 'INITIAL', @Amt, @Amt, 'Test seed');
            """,
            new { RetainerId = retainerId, Amt = retainerAmount });

        var staffId = await conn.ExecuteScalarAsync<int>("SELECT TOP 1 StaffId FROM dbo.StaffMembers ORDER BY StaffId;");
        return (clientId, retainerId, staffId);
    }

    private static async Task CleanupFixtureAsync(int clientId)
    {
        await using var conn = new SqlConnection(ConnectionString);
        await conn.ExecuteAsync(
            """
            DELETE rl FROM dbo.RetainerLedger rl
            INNER JOIN dbo.RetainerPacks rp ON rp.RetainerId = rl.RetainerId
            WHERE rp.ClientId = @ClientId;

            DELETE st FROM dbo.SettlementTenders st
            INNER JOIN dbo.Settlements s ON s.SettlementId = st.SettlementId
            WHERE s.ClientId = @ClientId;

            DELETE sl FROM dbo.SettlementLines sl
            INNER JOIN dbo.Settlements s ON s.SettlementId = sl.SettlementId
            WHERE s.ClientId = @ClientId;

            DELETE FROM dbo.Settlements WHERE ClientId = @ClientId;
            DELETE FROM dbo.RetainerPacks WHERE ClientId = @ClientId;
            DELETE FROM dbo.Clients WHERE ClientId = @ClientId;
            """,
            new { ClientId = clientId });
    }

    [Fact]
    public async Task PostSettlement_DuplicateIdempotencyKey_ReplaysWithoutDoubleDeduction()
    {
        var (clientId, retainerId, staffId) = await CreateIsolatedFixtureAsync(500.00m);
        try
        {
            var idempotencyKey = Guid.NewGuid();
            var request = new CreateSettlementRequest(
                ClientId: clientId,
                DiscountAmount: 0m,
                TaxRate: 0.08m,
                Lines: [new(staffId, "SERVICE", "Retainer Work", 1, 200.00m, 0m)],
                Tenders: [new("RETAINER", retainerId, 216.00m, "RET-01")]);

            var first = await _repo.PostSplitSettlementAsync(idempotencyKey, request);
            var replay = await _repo.PostSplitSettlementAsync(idempotencyKey, request);

            Assert.False(first.Header.IsReplay);
            Assert.True(replay.Header.IsReplay);
            Assert.Equal(first.Header.SettlementId, replay.Header.SettlementId);

            var summary = await _repo.GetRetainerSummaryAsync(clientId);
            Assert.Equal(284.00m, summary.Packs.Single(p => p.RetainerId == retainerId).RemainingAmount);
        }
        finally
        {
            await CleanupFixtureAsync(clientId);
        }
    }

    [Fact]
    public async Task PostSettlement_10ConcurrentRequestsExceedingRetainer_AllowsExactlyOneAndZeroOverdraft()
    {
        var (clientId, retainerId, staffId) = await CreateIsolatedFixtureAsync(108.00m);
        try
        {
            var tasks = Enumerable.Range(0, 10).Select(async _ =>
            {
                var req = new CreateSettlementRequest(
                    ClientId: clientId,
                    DiscountAmount: 0m,
                    TaxRate: 0.08m,
                    Lines: [new(staffId, "SERVICE", "Parallel Draw", 1, 100.00m, 0m)],
                    Tenders: [new("RETAINER", retainerId, 108.00m, null)]);

                try
                {
                    await _repo.PostSplitSettlementAsync(Guid.NewGuid(), req);
                    return (Succeeded: true, ErrorNumber: 0);
                }
                catch (SqlException ex)
                {
                    return (Succeeded: false, ErrorNumber: ex.Number);
                }
            });

            var results = await Task.WhenAll(tasks);

            Assert.Equal(1, results.Count(r => r.Succeeded));
            Assert.Equal(9, results.Count(r => !r.Succeeded && r.ErrorNumber == 50002));

            var summary = await _repo.GetRetainerSummaryAsync(clientId);
            Assert.Equal(0.00m, summary.Packs.Single(p => p.RetainerId == retainerId).RemainingAmount);
        }
        finally
        {
            await CleanupFixtureAsync(clientId);
        }
    }

    [Fact]
    public async Task VoidSettlement_RestoresRetainerBalance_AndBlocksSecondVoid()
    {
        var (clientId, retainerId, staffId) = await CreateIsolatedFixtureAsync(400.00m);
        try
        {
            var posted = await _repo.PostSplitSettlementAsync(
                Guid.NewGuid(),
                new CreateSettlementRequest(
                    ClientId: clientId,
                    DiscountAmount: 0m,
                    TaxRate: 0.00m,
                    Lines: [new(staffId, "SERVICE", "Design Discovery", 1, 300.00m, 0m)],
                    Tenders: [new("RETAINER", retainerId, 300.00m, "RET-VOID-TEST")]));

            var voided = await _repo.VoidSettlementAsync(posted.Header.SettlementId, "Scope cancelled by client");

            Assert.Equal("VOIDED", voided.Header.Status);
            var summary = await _repo.GetRetainerSummaryAsync(clientId);
            Assert.Equal(400.00m, summary.Packs.Single(p => p.RetainerId == retainerId).RemainingAmount);
            Assert.Contains(summary.Ledger, e => e.EntryType == "REVERSAL" && e.DeltaAmount == 300.00m);

            var ex = await Assert.ThrowsAsync<SqlException>(() =>
                _repo.VoidSettlementAsync(posted.Header.SettlementId, "Duplicate void attempt"));
            Assert.Equal(50003, ex.Number);
        }
        finally
        {
            await CleanupFixtureAsync(clientId);
        }
    }
}