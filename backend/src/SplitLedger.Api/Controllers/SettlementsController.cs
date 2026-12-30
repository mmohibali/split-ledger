// backend/src/SplitLedger.Api/Controllers/SettlementsController.cs
using Microsoft.AspNetCore.Mvc;
using SplitLedger.Api.Models;
using SplitLedger.Api.Repositories;

namespace SplitLedger.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public sealed class SettlementsController : ControllerBase
{
    private readonly ISettlementRepository _repository;

    public SettlementsController(ISettlementRepository repository)
    {
        _repository = repository;
    }

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<SettlementSummaryDto>>> List(
        [FromQuery] string? status,
        [FromQuery] int? clientId,
        [FromQuery] string? search,
        CancellationToken ct)
    {
        var items = await _repository.GetSettlementsAsync(status, clientId, search, ct);
        return Ok(items);
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<SettlementReceiptDto>> GetById(int id, CancellationToken ct)
    {
        var receipt = await _repository.GetSettlementByIdAsync(id, ct);
        return Ok(receipt);
    }

    [HttpPost]
    public async Task<ActionResult<SettlementReceiptDto>> Post(
        [FromHeader(Name = "Idempotency-Key")] string? idempotencyKeyHeader,
        [FromBody] CreateSettlementRequest request,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(idempotencyKeyHeader) || !Guid.TryParse(idempotencyKeyHeader, out var idempotencyKey))
        {
            return BadRequest(new ProblemDetails
            {
                Status = StatusCodes.Status400BadRequest,
                Title = "Missing or Invalid Idempotency-Key",
                Detail = "A valid UUID must be supplied in the 'Idempotency-Key' request header."
            });
        }

        var receipt = await _repository.PostSplitSettlementAsync(idempotencyKey, request, ct);
        return receipt.Header.IsReplay
            ? Ok(receipt)
            : CreatedAtAction(nameof(GetById), new { id = receipt.Header.SettlementId }, receipt);
    }

    [HttpPost("{id:int}/void")]
    public async Task<ActionResult<SettlementReceiptDto>> Void(
        int id,
        [FromBody] VoidSettlementRequest request,
        CancellationToken ct)
    {
        var receipt = await _repository.VoidSettlementAsync(id, request.Reason, ct);
        return Ok(receipt);
    }
}