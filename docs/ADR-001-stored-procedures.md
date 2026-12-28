# ADR-001: T-SQL Stored Procedures & Dapper Over EF Core for Ledger Write Paths

## Status
Accepted

## Context
Multi-tender billing requires atomic validation of invoice totals, idempotency verification, pessimistic locking on prepaid retainer rows, multi-table inserts, and ledger appends. Standard ORM change-tracking introduces multiple network round-trips, implicit transaction scopes, and subtle read-modify-write race conditions under parallel traffic.

## Decision
All write and analytical read paths execute versioned SQL Server stored procedures via **Dapper** and **Table-Valued Parameters (TVPs)**.

## Consequences
* **Single Round-Trip Atomicity:** Entire line-item arrays and split tenders travel in one RPC call inside `SET XACT_ABORT ON`.
* **Explicit Concurrency Control:** `WITH (UPDLOCK, HOLDLOCK)` eliminates parallel retainer overdrafts deterministically.
* **Typed Error Contracts:** Custom SQL error numbers (`50001`–`50008`) map cleanly to RFC 7807 HTTP `ProblemDetails` (`400`, `404`, `409`).
* **Trade-off:** Schema changes require disciplined versioned SQL migration scripts instead of auto-generated ORM migrations.