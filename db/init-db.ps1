param(
    [string]$ContainerName = "splitledger-sql",
    [string]$SaPassword = "SplitLedger!2026",
    [string]$DatabaseName = "SplitLedgerDb"
)

$ErrorActionPreference = "Stop"

Write-Host "Ensuring database '$DatabaseName' exists..." -ForegroundColor Cyan
$createDbSql = "IF DB_ID(N'$DatabaseName') IS NULL CREATE DATABASE [$DatabaseName];"
docker exec $ContainerName /opt/mssql-tools18/bin/sqlcmd -S localhost -U sa -P $SaPassword -C -b -Q $createDbSql
if ($LASTEXITCODE -ne 0) { throw "Failed to ensure database exists." }

$migrationDir = Join-Path $PSScriptRoot "migrations"
$files = Get-ChildItem -Path $migrationDir -Filter "*.sql" | Sort-Object Name

foreach ($file in $files) {
    Write-Host "Applying migration: $($file.Name)..." -ForegroundColor Yellow
    Get-Content -Raw $file.FullName | docker exec -i $ContainerName /opt/mssql-tools18/bin/sqlcmd -S localhost -U sa -P $SaPassword -d $DatabaseName -C -b
    if ($LASTEXITCODE -ne 0) {
        throw "Migration failed on $($file.Name)"
    }
}

Write-Host "All migrations applied successfully." -ForegroundColor Green