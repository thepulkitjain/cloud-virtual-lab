# ==============================================================================
# Production & Staging Smoke-Test Script (Non-Destructive)
# Cloud Virtual Lab and Secure Storage Management System
# ==============================================================================

param(
  [string]$BackendUrl = "http://localhost:5000",
  [string]$FrontendUrl = "http://localhost",
  [int]$TimeoutSeconds = 10
)

$ErrorActionPreference = "Stop"

function Test-ValidHttpUrl {
  param([string]$Url, [string]$Label)

  if ([string]::IsNullOrWhiteSpace($Url)) {
    Write-Host "[FAIL] $Label cannot be empty." -ForegroundColor Red
    return $false
  }

  $parsed = $null
  if (-not [System.Uri]::TryCreate($Url.Trim(), [System.UriKind]::Absolute, [ref]$parsed)) {
    Write-Host "[FAIL] $Label is not a valid absolute URL: '$Url'" -ForegroundColor Red
    return $false
  }

  if ($parsed.Scheme -ne "http" -and $parsed.Scheme -ne "https") {
    Write-Host "[FAIL] $Label must use http or https scheme: '$Url'" -ForegroundColor Red
    return $false
  }

  return $true
}

if ($TimeoutSeconds -lt 1 -or $TimeoutSeconds -gt 120) {
  Write-Host "[FAIL] TimeoutSeconds must be between 1 and 120." -ForegroundColor Red
  exit 1
}

if (-not (Test-ValidHttpUrl -Url $BackendUrl -Label "BackendUrl")) { exit 1 }
if (-not (Test-ValidHttpUrl -Url $FrontendUrl -Label "FrontendUrl")) { exit 1 }

$BackendBase = $BackendUrl.Trim().TrimEnd('/')
$FrontendBase = $FrontendUrl.Trim().TrimEnd('/')

Write-Host "==================================================" -ForegroundColor Cyan
Write-Host " Cloud Virtual Lab - Non-Destructive Smoke Tests" -ForegroundColor Cyan
Write-Host " Backend : $BackendBase" -ForegroundColor Cyan
Write-Host " Frontend: $FrontendBase" -ForegroundColor Cyan
Write-Host " Timeout : ${TimeoutSeconds}s" -ForegroundColor Cyan
Write-Host "==================================================" -ForegroundColor Cyan

$script:PassedCount = 0
$script:FailedCount = 0

function Invoke-SmokeCheck {
  param(
    [string]$Name,
    [string]$Url,
    [int]$ExpectedStatus,
    [scriptblock]$BodyValidator = $null
  )

  $statusCode = $null
  $bodyContent = ""

  try {
    $response = Invoke-WebRequest -Uri $Url -Method Get -TimeoutSec $TimeoutSeconds -UseBasicParsing
    $statusCode = [int]$response.StatusCode
    $bodyContent = $response.Content
  } catch [System.Net.WebException] {
    $webEx = $_.Exception
    if ($null -ne $webEx.Response) {
      $httpResp = [System.Net.HttpWebResponse]$webEx.Response
      $statusCode = [int]$httpResp.StatusCode
      try {
        $reader = New-Object System.IO.StreamReader($httpResp.GetResponseStream())
        $bodyContent = $reader.ReadToEnd()
        $reader.Close()
      } catch {
        $bodyContent = ""
      }
    } else {
      Write-Host "[FAIL] $Name - Request error: $($webEx.Message)" -ForegroundColor Red
      $script:FailedCount++
      return
    }
  } catch {
    # PowerShell 7+ HttpResponseException or timeout
    if ($_.Exception.PSObject.Properties["Response"] -and $null -ne $_.Exception.Response) {
      $statusCode = [int]$_.Exception.Response.StatusCode
    } else {
      Write-Host "[FAIL] $Name - Request failed: $($_.Exception.Message)" -ForegroundColor Red
      $script:FailedCount++
      return
    }
  }

  if ($statusCode -ne $ExpectedStatus) {
    Write-Host "[FAIL] $Name - Expected HTTP $ExpectedStatus, received HTTP $statusCode ($Url)" -ForegroundColor Red
    $script:FailedCount++
    return
  }

  if ($null -ne $BodyValidator) {
    try {
      $isValidBody = & $BodyValidator $bodyContent
      if (-not $isValidBody) {
        Write-Host "[FAIL] $Name - HTTP $statusCode received, but response payload validation failed." -ForegroundColor Red
        $script:FailedCount++
        return
      }
    } catch {
      Write-Host "[FAIL] $Name - Failed to parse response payload." -ForegroundColor Red
      $script:FailedCount++
      return
    }
  }

  Write-Host "[PASS] $Name (HTTP $statusCode)" -ForegroundColor Green
  $script:PassedCount++
}

# 1. Backend Health Endpoint
Invoke-SmokeCheck -Name "Backend Health (/api/health)" -Url "$BackendBase/api/health" -ExpectedStatus 200 -BodyValidator {
  param($raw)
  $json = $raw | ConvertFrom-Json
  return ($json.status -eq "healthy")
}

# 2. Frontend Health Endpoint
Invoke-SmokeCheck -Name "Frontend Health (/healthz)" -Url "$FrontendBase/healthz" -ExpectedStatus 200

# 3. API Availability (Public Lab Catalog)
Invoke-SmokeCheck -Name "API Availability (/api/v1/labs)" -Url "$BackendBase/api/v1/labs" -ExpectedStatus 200 -BodyValidator {
  param($raw)
  $json = $raw | ConvertFrom-Json
  return ($json.success -eq $true)
}

# 4. Authentication Endpoint Availability (Unauthenticated 401 guard)
Invoke-SmokeCheck -Name "Auth Endpoint Guard (/api/v1/auth/me)" -Url "$BackendBase/api/v1/auth/me" -ExpectedStatus 401

# 5. Unknown API Route 404 Handling
Invoke-SmokeCheck -Name "API 404 Handler" -Url "$BackendBase/api/v1/nonexistent-smoke-check" -ExpectedStatus 404

$TotalChecks = $script:PassedCount + $script:FailedCount
Write-Host "--------------------------------------------------" -ForegroundColor Cyan
Write-Host " Summary: $($script:PassedCount)/$TotalChecks passed, $($script:FailedCount) failed." -ForegroundColor Cyan
Write-Host "--------------------------------------------------" -ForegroundColor Cyan

if ($script:FailedCount -gt 0) {
  exit 1
}
exit 0
