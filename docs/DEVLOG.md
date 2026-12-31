# Engineering Devlog — Bugs Caught & Architectural Corrections

A running log of concrete defects caught through automated tests, live debugging, and code review during the build of SplitLedger.

## 1. Parallel Retainer Overdraft Race Condition (SQL Concurrency)
* **Symptom:** When firing concurrent settlement requests against the same prepaid retainer pool, standard `READ COMMITTED` reads let multiple transactions observe the same pre-deduction balance before any write lock is acquired.
* **Fix:** Added explicit `WITH (UPDLOCK, HOLDLOCK)` on `dbo.RetainerPacks` inside `dbo.usp_PostSplitSettlement` (ordered by primary key to prevent deadlocks), combined with a schema-level `CHECK (RemainingAmount >= 0)` guard and `SET XACT_ABORT ON`.
* **Verification:** `PostSettlement_10ConcurrentRequestsExceedingRetainer_AllowsExactlyOneAndZeroOverdraft` in `SettlementIntegrationTests.cs` fires 10 simultaneous `$108.00` draws against a `$108.00` pool and asserts **1 success, 9 SQL `50002` conflicts, and `$0.00` final balance**.

## 2. Floating-Point Remainder Drift in Multi-Tender UI Splits
* **Symptom:** JavaScript IEEE-754 floating-point subtraction (`100 - (33.33 + 33.33 + 33.34)`) can leave microscopic residuals (`1.42e-14`), causing naive `remaining === 0` checks to leave the checkout button permanently locked.
* **Fix:** Moved all frontend subtotal, discount, tax, tip, and tender-reconciliation math to integer cents (`Math.round(amount * 100)`) in `frontend/src/utils/money.js`.
* **Verification:** Covered by Jest specs in `frontend/tests/unit/money.test.js` and Playwright 1-cent mismatch assertions in `frontend/tests/e2e/settlement-lifecycle.spec.js`.

## 3. Transitive `Microsoft.Data.SqlClient` Runtime Resolution on .NET 8 Tests
* **Symptom:** `dotnet test` threw `System.PlatformNotSupportedException: Microsoft.Data.SqlClient is not supported on this platform` even though `SplitLedger.Api` compiled cleanly—because the test project only inherited the compile-time reference stub transitively without copying the platform-specific `runtimes/win` assembly.
* **Fix:** Pinned `Microsoft.Data.SqlClient` (`5.2.2`) explicitly in both `SplitLedger.Api.csproj` and `SplitLedger.Tests.csproj` and targeted `net8.0` consistently.

## 4. Integration Test Fixture Leakage into Live Development Tables
* **Symptom:** Early runs of `SettlementIntegrationTests` created isolated `Test Client` records and settlements that remained visible in the live Ledger Inspector and Retainer views after `dotnet test` finished.
* **Fix:** Wrapped every integration test in deterministic `try / finally` teardown (`CleanupFixtureAsync`) deleting `RetainerLedger`, `SettlementTenders`, `SettlementLines`, `Settlements`, `RetainerPacks`, and `Clients` in strict foreign-key order.

## 5. Timezone Boundary Clipping on Payout Reporting
* **Symptom:** Filtering payroll reports with inclusive local dates (`BETWEEN @From AND @To`) risks dropping late-UTC settlements or double-counting midnight edges.
* **Fix:** Standardized all persistence on `DATETIMEOFFSET(3)` UTC timestamps and queried `dbo.usp_GetStaffPayoutReport` using half-open intervals (`s.CreatedAtUtc >= @FromUtc AND s.CreatedAtUtc < @ToUtc`).