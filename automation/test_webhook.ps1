<#
.SYNOPSIS
  POST three sample files to the Sheet QA n8n webhook and pretty-print each JSON response.

.PARAMETER WebhookUrl
  n8n test or production webhook URL. Defaults to the local Listen-for-test-event URL.
#>
[CmdletBinding()]
param(
    [string]$WebhookUrl = "http://localhost:5678/webhook-test/sheet-qa-check"
)

$ErrorActionPreference = "Stop"

function Write-Section {
    param([string]$Title)
    Write-Host ""
    Write-Host ("=" * 72)
    Write-Host $Title
    Write-Host ("=" * 72)
}

function Invoke-SheetQaUpload {
    param(
        [string]$Label,
        [string]$FilePath,
        [string]$ContentType
    )

    Write-Section $Label
    Write-Host "File: $FilePath"
    Write-Host "POST $WebhookUrl"

    $curlArgs = @(
        "-sS",
        "-X", "POST",
        "-F", "file=@$FilePath;type=$ContentType",
        "-w", "`nHTTP_STATUS:%{http_code}",
        $WebhookUrl
    )

    $raw = & curl.exe @curlArgs
    if ($LASTEXITCODE -ne 0) {
        throw "curl.exe failed with exit code $LASTEXITCODE. Is n8n listening, and did you click Listen for test event?"
    }

    $text = ($raw | Out-String).TrimEnd()
    $status = $null
    if ($text -match "HTTP_STATUS:(\d+)\s*$") {
        $status = $Matches[1]
        $text = ($text -replace "HTTP_STATUS:\d+\s*$", "").Trim()
    }

    Write-Host "HTTP status: $status"
    if ([string]::IsNullOrWhiteSpace($text)) {
        Write-Host "(empty body)"
        return
    }

    try {
        $parsed = $text | ConvertFrom-Json
        $parsed | ConvertTo-Json -Depth 8
    }
    catch {
        Write-Host $text
    }
}

$tempRoot = $env:TEMP
$messyPath = Join-Path $tempRoot "sheet_qa_messy.csv"
$cleanPath = Join-Path $tempRoot "sheet_qa_clean.csv"
$dummyPath = Join-Path $tempRoot "sheet_qa_dummy.txt"

$messyCsv = @"
Order Date,Region,Product Line,Sales Rep,Revenue,Units,Discount %,Customer Tier
2026-01-06,North,Analytics,Asha Mehta,1200,10,5%,Gold
2026-01-07,South,Platform,Luis Ortega,N/A,12,8%,Silver
2026-01-08,East,Support,Priya Shah,1180,9,0%,Bronze
2026-01-09,West,Hardware,Kenji Sato,1250,11,10%,Gold
2026-01-10,North,Analytics,Nora Blake,1210,10,5%,Silver
2026-01-11,South,Platform,Asha Mehta,,8,12%,Bronze
2026-01-12,East,Support,Luis Ortega,1195,9,5%,Gold
2026-01-13,West,Hardware,Priya Shah,1230,11,8%,Silver
2026-01-06,North,Analytics,Asha Mehta,1200,10,5%,Gold
2026-01-15,North,Analytics,Kenji Sato,250000,80,5%,Gold
2026-01-16,South,Platform,Nora Blake,1220,10,0%,Bronze
"@

$cleanCsv = @"
Order Date,Region,Product Line,Sales Rep,Revenue,Units,Discount %,Customer Tier
2026-01-06,North,Analytics,Asha Mehta,1200,10,5,Gold
2026-01-07,South,Platform,Luis Ortega,1210,11,5,Silver
2026-01-08,East,Support,Priya Shah,1190,9,8,Bronze
2026-01-09,West,Hardware,Kenji Sato,1225,12,5,Gold
2026-01-10,North,Analytics,Nora Blake,1185,10,8,Silver
2026-01-11,South,Platform,Asha Mehta,1230,11,5,Bronze
2026-01-12,East,Support,Luis Ortega,1205,9,8,Gold
2026-01-13,West,Hardware,Priya Shah,1215,12,5,Silver
2026-01-14,North,Analytics,Kenji Sato,1198,10,8,Gold
2026-01-15,South,Platform,Nora Blake,1222,11,5,Bronze
"@

$utf8NoBom = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText($messyPath, $messyCsv, $utf8NoBom)
[System.IO.File]::WriteAllText($cleanPath, $cleanCsv, $utf8NoBom)
[System.IO.File]::WriteAllText($dummyPath, "not a spreadsheet", $utf8NoBom)

Write-Host "Temporary test files:"
Write-Host "  $messyPath"
Write-Host "  $cleanPath"
Write-Host "  $dummyPath"
Write-Host "Webhook: $WebhookUrl"
Write-Host "Using curl.exe so PowerShell's curl alias is never invoked."

try {
    Invoke-SheetQaUpload -Label "1/3 Messy CSV (expect ALERT)" -FilePath $messyPath -ContentType "text/csv"
    Invoke-SheetQaUpload -Label "2/3 Clean CSV (expect PASS)" -FilePath $cleanPath -ContentType "text/csv"
    Invoke-SheetQaUpload -Label "3/3 Dummy TXT (expect ERROR 415/422)" -FilePath $dummyPath -ContentType "text/plain"
}
finally {
    Remove-Item -Path $messyPath, $cleanPath, $dummyPath -ErrorAction SilentlyContinue
    Write-Host ""
    Write-Host "Removed temporary test files from $tempRoot"
}
