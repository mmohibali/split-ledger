// backend/src/SplitLedger.Api/Controllers/WorkspaceController.cs
using Microsoft.AspNetCore.Mvc;
using SplitLedger.Api.Models;
using SplitLedger.Api.Repositories;

namespace SplitLedger.Api.Controllers;

[ApiController]
[Route("api")]
public sealed class WorkspaceController : ControllerBase
{
    private readonly ISettlementRepository _repository;

    public WorkspaceController(ISettlementRepository repository)
    {
        _repository = repository;
    }

    [HttpGet("meta")]
    public async Task<ActionResult<WorkspaceMetaDto>> GetMeta(CancellationToken ct)
    {
        return Ok(await _repository.GetWorkspaceMetaAsync(ct));
    }

    [HttpGet("retainers")]
    public async Task<ActionResult<RetainerSummaryDto>> GetRetainers([FromQuery] int? clientId, CancellationToken ct)
    {
        return Ok(await _repository.GetRetainerSummaryAsync(clientId, ct));
    }

    [HttpGet("reports/payouts")]
    public async Task<ActionResult<IReadOnlyList<StaffPayoutRowDto>>> GetPayoutReport(
        [FromQuery] DateTimeOffset? fromUtc,
        [FromQuery] DateTimeOffset? toUtc,
        CancellationToken ct)
    {
        var end = toUtc ?? DateTimeOffset.UtcNow.AddDays(1);
        var start = fromUtc ?? end.AddDays(-30);
        return Ok(await _repository.GetStaffPayoutReportAsync(start, end, ct));
    }
}