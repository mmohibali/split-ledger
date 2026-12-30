using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace SplitLedger.Api.Middleware;

public sealed class SqlExceptionMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<SqlExceptionMiddleware> _logger;

    public SqlExceptionMiddleware(RequestDelegate next, ILogger<SqlExceptionMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await _next(context);
        }
        catch (SqlException ex) when (ex.Number is >= 50001 and <= 50008)
        {
            var (status, title) = ex.Number switch
            {
                50001 => (StatusCodes.Status400BadRequest, "Tender Reconciliation Failed"),
                50002 => (StatusCodes.Status409Conflict, "Insufficient Retainer Balance"),
                50003 => (StatusCodes.Status409Conflict, "Settlement Already Voided"),
                50004 or 50005 or 50006 or 50007 => (StatusCodes.Status400BadRequest, "Validation Error"),
                50008 => (StatusCodes.Status404NotFound, "Resource Not Found"),
                _ => (StatusCodes.Status400BadRequest, "Database Domain Error")
            };

            _logger.LogWarning("SQL Domain Error {ErrorNumber}: {Message}", ex.Number, ex.Message);

            var problem = new ProblemDetails
            {
                Status = status,
                Title = title,
                Detail = ex.Message,
                Instance = context.Request.Path
            };
            problem.Extensions["sqlErrorCode"] = ex.Number;

            context.Response.StatusCode = status;
            context.Response.ContentType = "application/problem+json";
            await context.Response.WriteAsJsonAsync(problem);
        }
    }
}