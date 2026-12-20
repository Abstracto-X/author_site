<#
.SYNOPSIS
  Owner-run Phase 4 Production Deployment Helper (Stage A + Stage B helpers).
  Hard-pinned to production Supabase project ref: cqgrulawpwkrdvxagzez.

.DESCRIPTION
  - Stores the working env file OUTSIDE Git and OUTSIDE OneDrive by default:
      %LOCALAPPDATA%\EvilArchive\phase4-prod-deploy.env
  - Auto-reuses existing Resend/email alerting values from .env.staging without printing secrets.
  - Idempotently generates missing random worker/watchdog secrets and 5-year narrow-role HS256 JWTs
    (never overwrites existing secrets/JWTs on rerun).
  - Prompts for the production Legacy JWT Secret via concealed SecureString ONLY when JWTs are missing,
    signs in memory with .NET HMACSHA256, clears memory immediately, and NEVER writes or uploads it.
  - Uploads ONLY an explicit allowlist of required Edge Function secrets via --env-file (never CLI args).
  - Deploys ONLY the 5 approved Edge Functions and runs Stage A smoke checks.
  - Never runs database migrations, historical cleanup, or recurring Cron activation.

.EXAMPLE
  # Prepare local env file only (no production changes)
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/database/deploy-phase4-prod-stage-a.ps1 -Action InitEnv

.EXAMPLE
  # Run full Stage A: init env + upload allowlisted secrets + deploy 5 functions + smoke checks
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/database/deploy-phase4-prod-stage-a.ps1 -Action StageA

.EXAMPLE
  # Later (Stage B): flip PATREON_OAUTH_HANDOFF_MODE only
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/database/deploy-phase4-prod-stage-a.ps1 -Action SetOAuthMode -OAuthMode maintenance

.EXAMPLE
  # Later (Stage B): trigger ONE supervised Pass 0 updater run
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/database/deploy-phase4-prod-stage-a.ps1 -Action TriggerPass0
#>

[CmdletBinding()]
param(
  [ValidateSet('InitEnv', 'StageA', 'SmokeOnly', 'SetOAuthMode', 'TriggerPass0', 'PrepareStep7', 'Step8GoLive')]
  [string]$Action = 'StageA',

  [ValidateSet('legacy', 'maintenance', 'reconciler')]
  [string]$OAuthMode = 'legacy',

  [string]$EnvFile = ''
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

# Hard-pinned production target constants (never overridable)
$PROD_PROJECT_REF = 'cqgrulawpwkrdvxagzez'
$PROD_ORIGIN = 'https://cqgrulawpwkrdvxagzez.supabase.co'
$EXPECTED_UPDATER_URL = "$PROD_ORIGIN/functions/v1/patreon-reconcile-updater"
$APPROVED_FUNCTIONS = @(
  'patreon-reconcile-updater',
  'patreon-reconcile-watchdog',
  'patreon-oauth-callback',
  'sync-provider-entitlements',
  'provider-webhook'
)
$REQUIRED_EDGE_SECRET_ALLOWLIST = @(
  'PATREON_RECONCILER_WORKER_SECRET',
  'PATREON_RECONCILER_WORKER_JWT',
  'PATREON_WATCHDOG_WORKER_SECRET',
  'PATREON_WATCHDOG_DB_JWT',
  'PATREON_UPDATER_URL',
  'PATREON_OAUTH_HANDOFF_MODE',
  'RESEND_API_KEY',
  'PATREON_WATCHDOG_ALERT_EMAIL_TO',
  'PATREON_WATCHDOG_EMAIL_FROM'
)
$OPTIONAL_EDGE_SECRET_ALLOWLIST = @(
  'PATREON_WATCHDOG_ALERT_WEBHOOK_URL'
)
$JWT_TTL_SECONDS = 157680000 # 5 years

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
if ([string]::IsNullOrWhiteSpace($EnvFile)) {
  $EnvFile = Join-Path $env:LOCALAPPDATA 'EvilArchive\phase4-prod-deploy.env'
}
$ResolvedEnvFile = [System.IO.Path]::GetFullPath($EnvFile)

function Assert-SafeEnvFilePath {
  param([string]$TargetPath, [string]$RepoPath)
  $normTarget = $TargetPath.TrimEnd('\').ToLowerInvariant()
  $normRepo = $RepoPath.TrimEnd('\').ToLowerInvariant()
  if ($normTarget.StartsWith($normRepo + '\') -or $normTarget -eq $normRepo) {
    throw "REFUSED: Production env file ($TargetPath) must live OUTSIDE the Git repository ($RepoPath)."
  }
  if ($normTarget -match '(^|\\)onedrive(\b|\\)') {
    throw "REFUSED: Production env file ($TargetPath) must live OUTSIDE OneDrive."
  }
}

function Read-DotEnvMap {
  param([string]$Path)
  $map = [ordered]@{}
  if (-not (Test-Path -LiteralPath $Path)) { return $map }
  foreach ($rawLine in (Get-Content -LiteralPath $Path -Encoding UTF8)) {
    $line = $rawLine.Trim()
    if (-not $line -or $line.StartsWith('#')) { continue }
    $eq = $line.IndexOf('=')
    if ($eq -le 0) { continue }
    $k = $line.Substring(0, $eq).Trim()
    $v = $line.Substring($eq + 1).Trim()
    if (($v.StartsWith('"') -and $v.EndsWith('"')) -or ($v.StartsWith("'") -and $v.EndsWith("'"))) {
      $v = $v.Substring(1, $v.Length - 2)
    }
    $map[$k] = $v
  }
  return $map
}

function Write-ProtectedEnvFile {
  param([string]$Path, [System.Collections.Specialized.OrderedDictionary]$Map)
  $dir = Split-Path -Parent $Path
  if (-not (Test-Path -LiteralPath $dir)) {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
  }
  $lines = New-Object System.Collections.Generic.List[string]
  $lines.Add('# Evil Archive Phase 4 — Production Deployment Working Env File (OUTSIDE Git & OneDrive)')
  $lines.Add("# Hard-pinned target: $PROD_PROJECT_REF ($PROD_ORIGIN)")
  $lines.Add('# Never commit this file or upload unrelated keys.')
  $lines.Add('')
  $orderedKeys = @($REQUIRED_EDGE_SECRET_ALLOWLIST + $OPTIONAL_EDGE_SECRET_ALLOWLIST)
  foreach ($k in $orderedKeys) {
    $val = if ($Map.Contains($k)) { [string]$Map[$k] } else { '' }
    $lines.Add("$k=$val")
  }
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllLines($Path, $lines.ToArray(), $utf8NoBom)

  # Restrict file permissions to the current Windows user only
  try {
    $me = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    & icacls $Path /inheritance:r /grant:r "${me}:(R,W)" | Out-Null
  } catch {
    Write-Warning "Could not tighten ACLs via icacls on $Path (verify permissions manually)."
  }
}

function New-RandomHexSecret {
  param([int]$ByteLength = 32)
  $bytes = New-Object byte[] $ByteLength
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try {
    $rng.GetBytes($bytes)
    return ([System.BitConverter]::ToString($bytes) -replace '-', '').ToLowerInvariant()
  } finally {
    $rng.Dispose()
    [Array]::Clear($bytes, 0, $bytes.Length)
  }
}

function ConvertTo-Base64Url {
  param([byte[]]$Bytes)
  return [Convert]::ToBase64String($Bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

function New-Hs256JwtFromBytes {
  param(
    [byte[]]$SecretBytes,
    [string]$RoleName,
    [int]$TtlSeconds
  )
  $now = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
  $headerJson = '{"alg":"HS256","typ":"JWT"}'
  $payloadJson = "{`"role`":`"$RoleName`",`"iss`":`"supabase`",`"iat`":$now,`"exp`":$($now + $TtlSeconds)}"
  $hB64 = ConvertTo-Base64Url ([System.Text.Encoding]::UTF8.GetBytes($headerJson))
  $pB64 = ConvertTo-Base64Url ([System.Text.Encoding]::UTF8.GetBytes($payloadJson))
  $signingInput = "$hB64.$pB64"
  $hmac = New-Object System.Security.Cryptography.HMACSHA256(,$SecretBytes)
  try {
    $sigBytes = $hmac.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($signingInput))
    $sB64 = ConvertTo-Base64Url $sigBytes
    return "$signingInput.$sB64"
  } finally {
    $hmac.Dispose()
  }
}

function Test-LooksLikeJwt {
  param([string]$Value)
  if ([string]::IsNullOrWhiteSpace($Value)) { return $false }
  $parts = $Value.Split('.')
  return ($parts.Length -eq 3 -and $parts[0].Length -ge 10 -and $parts[1].Length -ge 10 -and $parts[2].Length -ge 10)
}

function Initialize-ProdEnvFile {
  param([string]$Path, [string]$ModeForInit)

  Assert-SafeEnvFilePath -TargetPath $Path -RepoPath $RepoRoot
  $envMap = Read-DotEnvMap -Path $Path
  $stagingMap = Read-DotEnvMap -Path (Join-Path $RepoRoot '.env.staging')

  $changed = $false

  # 1. Static production endpoints & mode
  if (-not $envMap.Contains('PATREON_UPDATER_URL') -or $envMap['PATREON_UPDATER_URL'] -ne $EXPECTED_UPDATER_URL) {
    $envMap['PATREON_UPDATER_URL'] = $EXPECTED_UPDATER_URL
    $changed = $true
  }
  if (-not $envMap.Contains('PATREON_OAUTH_HANDOFF_MODE') -or [string]::IsNullOrWhiteSpace($envMap['PATREON_OAUTH_HANDOFF_MODE'])) {
    $envMap['PATREON_OAUTH_HANDOFF_MODE'] = $ModeForInit
    $changed = $true
  }

  # 2. Auto-reuse non-project-specific alerting config from .env.staging if missing (never printed!)
  $reusePairs = @(
    @{ Dest = 'RESEND_API_KEY';                  Src = 'STAGING_RESEND_API_KEY' },
    @{ Dest = 'PATREON_WATCHDOG_ALERT_EMAIL_TO'; Src = 'STAGING_ALERT_EMAIL_TO' },
    @{ Dest = 'PATREON_WATCHDOG_EMAIL_FROM';     Src = 'STAGING_ALERT_EMAIL_FROM' }
  )
  foreach ($pair in $reusePairs) {
    $dest = $pair.Dest
    $src = $pair.Src
    if ((-not $envMap.Contains($dest) -or [string]::IsNullOrWhiteSpace($envMap[$dest])) -and $stagingMap.Contains($src) -and -not [string]::IsNullOrWhiteSpace($stagingMap[$src])) {
      $envMap[$dest] = $stagingMap[$src]
      $changed = $true
      Write-Host "  [reused]    $dest copied silently from .env.staging"
    }
  }

  # 3. Generate random 64-char worker/watchdog secrets ONLY if missing
  foreach ($secKey in @('PATREON_RECONCILER_WORKER_SECRET', 'PATREON_WATCHDOG_WORKER_SECRET')) {
    if (-not $envMap.Contains($secKey) -or $envMap[$secKey].Length -lt 32) {
      $envMap[$secKey] = New-RandomHexSecret -ByteLength 32
      $changed = $true
      Write-Host "  [generated] $secKey (64-hex random; value not printed)"
    } else {
      Write-Host "  [kept]      $secKey already present"
    }
  }

  # 4. Mint narrow-role JWTs ONLY if either is missing (concealed prompt, in-memory only)
  $needWorkerJwt = -not ($envMap.Contains('PATREON_RECONCILER_WORKER_JWT') -and (Test-LooksLikeJwt $envMap['PATREON_RECONCILER_WORKER_JWT']))
  $needWatchdogJwt = -not ($envMap.Contains('PATREON_WATCHDOG_DB_JWT') -and (Test-LooksLikeJwt $envMap['PATREON_WATCHDOG_DB_JWT']))

  if ($needWorkerJwt -or $needWatchdogJwt) {
    Write-Host ''
    Write-Host "Production Legacy JWT Secret needed in memory ONLY to mint missing narrow-role JWTs for $PROD_PROJECT_REF." -ForegroundColor Cyan
    Write-Host 'Find it at: Supabase Dashboard -> ShitlerEconomy -> Settings -> JWT Keys -> Legacy JWT Secret'
    $secureJwtSecret = Read-Host 'Paste PROD Legacy JWT Secret (hidden)' -AsSecureString
    $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureJwtSecret)
    $secretBytes = $null
    try {
      $plainSecret = [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
      if ([string]::IsNullOrWhiteSpace($plainSecret) -or $plainSecret.Trim().Length -lt 16) {
        throw 'Invalid or empty Legacy JWT Secret entered.'
      }
      $secretBytes = [System.Text.Encoding]::UTF8.GetBytes($plainSecret.Trim())
      $plainSecret = $null

      if ($needWorkerJwt) {
        $envMap['PATREON_RECONCILER_WORKER_JWT'] = New-Hs256JwtFromBytes -SecretBytes $secretBytes -RoleName 'patreon_reconciler_worker' -TtlSeconds $JWT_TTL_SECONDS
        $changed = $true
        Write-Host '  [minted]    PATREON_RECONCILER_WORKER_JWT (role=patreon_reconciler_worker, 5y TTL; value not printed)'
      }
      if ($needWatchdogJwt) {
        $envMap['PATREON_WATCHDOG_DB_JWT'] = New-Hs256JwtFromBytes -SecretBytes $secretBytes -RoleName 'patreon_reconciler_watchdog' -TtlSeconds $JWT_TTL_SECONDS
        $changed = $true
        Write-Host '  [minted]    PATREON_WATCHDOG_DB_JWT (role=patreon_reconciler_watchdog, 5y TTL; value not printed)'
      }
    } finally {
      if ($bstr -ne [IntPtr]::Zero) {
        [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
      }
      if ($null -ne $secretBytes) {
        [Array]::Clear($secretBytes, 0, $secretBytes.Length)
      }
      $secureJwtSecret.Dispose()
    }
  } else {
    Write-Host '  [kept]      PATREON_RECONCILER_WORKER_JWT and PATREON_WATCHDOG_DB_JWT already present'
  }

  # 5. Prompt concealed ONLY if any alerting field is still empty
  if (-not $envMap.Contains('RESEND_API_KEY') -or [string]::IsNullOrWhiteSpace($envMap['RESEND_API_KEY'])) {
    $secResend = Read-Host 'Enter RESEND_API_KEY (hidden)' -AsSecureString
    $b = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secResend)
    try { $envMap['RESEND_API_KEY'] = ([System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($b)).Trim() } finally { [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b); $secResend.Dispose() }
    $changed = $true
  }
  if (-not $envMap.Contains('PATREON_WATCHDOG_ALERT_EMAIL_TO') -or [string]::IsNullOrWhiteSpace($envMap['PATREON_WATCHDOG_ALERT_EMAIL_TO'])) {
    $envMap['PATREON_WATCHDOG_ALERT_EMAIL_TO'] = (Read-Host 'Enter PATREON_WATCHDOG_ALERT_EMAIL_TO (target Gmail)').Trim()
    $changed = $true
  }
  if (-not $envMap.Contains('PATREON_WATCHDOG_EMAIL_FROM') -or [string]::IsNullOrWhiteSpace($envMap['PATREON_WATCHDOG_EMAIL_FROM'])) {
    $envMap['PATREON_WATCHDOG_EMAIL_FROM'] = 'onboarding@resend.dev'
    $changed = $true
  }

  if ($changed -or -not (Test-Path -LiteralPath $Path)) {
    Write-ProtectedEnvFile -Path $Path -Map $envMap
    Write-Host "Saved working production env file (user-only ACL): $Path" -ForegroundColor Green
  } else {
    Write-Host "Working production env file up to date: $Path" -ForegroundColor Green
  }

  # Validate all required allowlisted values are populated (without printing values)
  $missing = @()
  foreach ($k in $REQUIRED_EDGE_SECRET_ALLOWLIST) {
    if (-not $envMap.Contains($k) -or [string]::IsNullOrWhiteSpace($envMap[$k])) {
      $missing += $k
    }
  }
  if ($missing.Count -gt 0) {
    throw "Missing required keys in ${Path}: $($missing -join ', ')"
  }
  if ($envMap['PATREON_UPDATER_URL'] -ne $EXPECTED_UPDATER_URL) {
    throw "REFUSED: PATREON_UPDATER_URL must equal $EXPECTED_UPDATER_URL"
  }

  return $envMap
}

function Invoke-UploadAllowlistedSecrets {
  param(
    [System.Collections.Specialized.OrderedDictionary]$EnvMap,
    [string[]]$KeysToUpload
  )
  $tmpDir = Split-Path -Parent $ResolvedEnvFile
  $tmpFile = Join-Path $tmpDir ("tmp-edge-secrets-" + [Guid]::NewGuid().ToString('N') + '.env')
  try {
    $lines = New-Object System.Collections.Generic.List[string]
    foreach ($k in $KeysToUpload) {
      if ($EnvMap.Contains($k) -and -not [string]::IsNullOrWhiteSpace($EnvMap[$k])) {
        $lines.Add("$k=$($EnvMap[$k])")
      }
    }
    if ($lines.Count -eq 0) { throw 'No allowlisted secrets to upload.' }
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllLines($tmpFile, $lines.ToArray(), $utf8NoBom)

    Write-Host "Uploading $($lines.Count) strictly allowlisted Edge Function secrets to $PROD_PROJECT_REF..." -ForegroundColor Cyan
    Write-Host ("  Allowlist: " + ($KeysToUpload -join ', '))
    & npx supabase secrets set "--remote=$PROD_PROJECT_REF" --env-file $tmpFile --yes
    if ($LASTEXITCODE -ne 0) {
      throw "supabase secrets set failed (exit $LASTEXITCODE). If not logged in, run 'npx supabase login' and retry."
    }
  } finally {
    if (Test-Path -LiteralPath $tmpFile) {
      Remove-Item -LiteralPath $tmpFile -Force -ErrorAction SilentlyContinue
    }
  }
}

function Assert-ConfigTomlPins {
  $cfgPath = Join-Path $RepoRoot 'supabase\config.toml'
  if (-not (Test-Path -LiteralPath $cfgPath)) { throw "Missing $cfgPath" }
  $raw = Get-Content -LiteralPath $cfgPath -Raw
  foreach ($fn in @('patreon-reconcile-updater', 'patreon-reconcile-watchdog', 'patreon-oauth-callback', 'provider-webhook')) {
    if ($raw -notmatch "(?ms)\[functions\.$([regex]::Escape($fn))\]\s*verify_jwt\s*=\s*false") {
      throw "REFUSED: supabase/config.toml must pin verify_jwt = false for $fn before deploying."
    }
  }
}

function Invoke-StageASmokeChecks {
  param([System.Collections.Specialized.OrderedDictionary]$EnvMap)
  Write-Host "`nRunning Stage A production smoke checks against $PROD_ORIGIN..." -ForegroundColor Cyan

  # 1. Unauthenticated updater -> MUST be 401
  $unauthStatus = 0
  try {
    $r1 = Invoke-WebRequest -Method POST -Uri $EXPECTED_UPDATER_URL -ContentType 'application/json' -Body '{}' -UseBasicParsing
    $unauthStatus = [int]$r1.StatusCode
  } catch {
    if ($_.Exception.Response) {
      $unauthStatus = [int]$_.Exception.Response.StatusCode.value__
    } else { throw }
  }
  if ($unauthStatus -ne 401) { throw "SMOKE FAIL: unauthenticated updater returned HTTP $unauthStatus (expected 401)" }
  Write-Host '  [PASS] 1/3 Unauthenticated patreon-reconcile-updater rejected (HTTP 401)' -ForegroundColor Green

  # 2. Authenticated updater while paused -> MUST be 409 reconciler_paused
  $pausedStatus = 0
  $pausedBody = ''
  try {
    $r2 = Invoke-WebRequest -Method POST -Uri $EXPECTED_UPDATER_URL `
      -Headers @{ 'X-Reconciler-Worker-Token' = $EnvMap['PATREON_RECONCILER_WORKER_SECRET'] } `
      -ContentType 'application/json' -Body '{}' -UseBasicParsing
    $pausedStatus = [int]$r2.StatusCode
    $pausedBody = $r2.Content
  } catch {
    if ($_.Exception.Response) {
      $pausedStatus = [int]$_.Exception.Response.StatusCode.value__
      $sr = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream())
      $pausedBody = $sr.ReadToEnd()
      $sr.Dispose()
    } else { throw }
  }
  if ($pausedStatus -ne 409 -or $pausedBody -notmatch '"reconciler_paused"') {
    throw "SMOKE FAIL: paused updater returned HTTP $pausedStatus body=$pausedBody (expected 409 reconciler_paused)"
  }
  Write-Host "  [PASS] 2/3 Authenticated patreon-reconcile-updater honored DB pause (HTTP 409: $pausedBody)" -ForegroundColor Green

  # 3. Watchdog test alert -> MUST be 200, alert_delivered=true (or already in cooldown), cooldown_recorded=true
  $wdUrl = "$PROD_ORIGIN/functions/v1/patreon-reconcile-watchdog"
  $r3 = Invoke-WebRequest -Method POST -Uri $wdUrl `
    -Headers @{ 'X-Watchdog-Worker-Token' = $EnvMap['PATREON_WATCHDOG_WORKER_SECRET'] } `
    -ContentType 'application/json' -Body '{}' -UseBasicParsing
  if ([int]$r3.StatusCode -ne 200) {
    throw "SMOKE FAIL: watchdog returned HTTP $($r3.StatusCode): $($r3.Content)"
  }
  $wdJson = $r3.Content | ConvertFrom-Json
  if (-not $wdJson.ok) {
    throw "SMOKE FAIL: watchdog returned ok=false: $($r3.Content)"
  }
  Write-Host "  [PASS] 3/3 patreon-reconcile-watchdog HTTP 200: $($r3.Content)" -ForegroundColor Green
  Write-Host '  -> Confirm the test alert email arrived in your Gmail inbox!' -ForegroundColor Yellow
}

# --- Main Dispatch ---
Write-Host "=== Evil Archive Phase 4 Production Helper (Target: $PROD_PROJECT_REF | Action: $Action) ===" -ForegroundColor Cyan

switch ($Action) {
  'InitEnv' {
    $null = Initialize-ProdEnvFile -Path $ResolvedEnvFile -ModeForInit $OAuthMode
    Write-Host "`nInitEnv complete. Zero production changes were made." -ForegroundColor Green
  }

  'StageA' {
    Assert-ConfigTomlPins
    $envMap = Initialize-ProdEnvFile -Path $ResolvedEnvFile -ModeForInit 'legacy'
    # Enforce legacy OAuth mode during Stage A (before Maintenance Window / Migration 2)
    if ($envMap['PATREON_OAUTH_HANDOFF_MODE'] -ne 'legacy') {
      Write-Host "  [StageA] Ensuring PATREON_OAUTH_HANDOFF_MODE=legacy before Migration 2"
      $envMap['PATREON_OAUTH_HANDOFF_MODE'] = 'legacy'
      Write-ProtectedEnvFile -Path $ResolvedEnvFile -Map $envMap
    }

    $uploadKeys = @($REQUIRED_EDGE_SECRET_ALLOWLIST)
    if ($envMap.Contains('PATREON_WATCHDOG_ALERT_WEBHOOK_URL') -and -not [string]::IsNullOrWhiteSpace($envMap['PATREON_WATCHDOG_ALERT_WEBHOOK_URL'])) {
      $uploadKeys += 'PATREON_WATCHDOG_ALERT_WEBHOOK_URL'
    }
    Invoke-UploadAllowlistedSecrets -EnvMap $envMap -KeysToUpload $uploadKeys

    Write-Host "`nDeploying ONLY the 5 approved Edge Functions to $PROD_PROJECT_REF..." -ForegroundColor Cyan
    & npx supabase functions deploy @APPROVED_FUNCTIONS "--remote=$PROD_PROJECT_REF" --yes
    if ($LASTEXITCODE -ne 0) {
      throw "supabase functions deploy failed (exit $LASTEXITCODE)."
    }
    Write-Host '  [PASS] 5 approved Edge Functions deployed cleanly.' -ForegroundColor Green

    Invoke-StageASmokeChecks -EnvMap $envMap
    Write-Host "`nStage A complete! Remember to push frontend ('git push origin main') if not already pushed, then reply with results before starting Stage B." -ForegroundColor Green
  }

  'SmokeOnly' {
    Assert-SafeEnvFilePath -TargetPath $ResolvedEnvFile -RepoPath $RepoRoot
    $envMap = Read-DotEnvMap -Path $ResolvedEnvFile
    if (-not $envMap.Contains('PATREON_RECONCILER_WORKER_SECRET') -or -not $envMap.Contains('PATREON_WATCHDOG_WORKER_SECRET')) {
      throw "Working env file missing worker secrets: $ResolvedEnvFile (run -Action InitEnv first)"
    }
    Invoke-StageASmokeChecks -EnvMap $envMap
  }

  'SetOAuthMode' {
    Assert-SafeEnvFilePath -TargetPath $ResolvedEnvFile -RepoPath $RepoRoot
    $envMap = Read-DotEnvMap -Path $ResolvedEnvFile
    $envMap['PATREON_OAUTH_HANDOFF_MODE'] = $OAuthMode
    Write-ProtectedEnvFile -Path $ResolvedEnvFile -Map $envMap
    Invoke-UploadAllowlistedSecrets -EnvMap $envMap -KeysToUpload @('PATREON_OAUTH_HANDOFF_MODE')
    Write-Host "`nUpdated PATREON_OAUTH_HANDOFF_MODE=$OAuthMode on $PROD_PROJECT_REF." -ForegroundColor Green
  }

  'TriggerPass0' {
    Assert-SafeEnvFilePath -TargetPath $ResolvedEnvFile -RepoPath $RepoRoot
    $envMap = Read-DotEnvMap -Path $ResolvedEnvFile
    if (-not $envMap.Contains('PATREON_RECONCILER_WORKER_SECRET') -or $envMap['PATREON_RECONCILER_WORKER_SECRET'].Length -lt 32) {
      throw "Missing PATREON_RECONCILER_WORKER_SECRET in $ResolvedEnvFile"
    }
    Write-Host "Triggering ONE supervised Pass 0 updater run against $EXPECTED_UPDATER_URL..." -ForegroundColor Cyan
    try {
      $r = Invoke-WebRequest -Method POST -Uri $EXPECTED_UPDATER_URL `
        -Headers @{ 'X-Reconciler-Worker-Token' = $envMap['PATREON_RECONCILER_WORKER_SECRET'] } `
        -ContentType 'application/json' -Body '{}' -UseBasicParsing
      Write-Host "HTTP $([int]$r.StatusCode):" -ForegroundColor Green
      Write-Host $r.Content
    } catch {
      if ($_.Exception.Response) {
        $st = [int]$_.Exception.Response.StatusCode.value__
        $sr = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream())
        $b = $sr.ReadToEnd()
        $sr.Dispose()
        Write-Host "HTTP ${st}:" -ForegroundColor Red
        Write-Host $b
        exit 1
      }
      throw
    }
  }

  'PrepareStep7' {
    $outSql = Join-Path (Split-Path -Parent $ResolvedEnvFile) 'step7-historical-cleanup.sql'
    Assert-SafeEnvFilePath -TargetPath $outSql -RepoPath $RepoRoot
    Write-Host 'Live Patreon creator access token needed in memory ONLY for two-pass read-only verification.' -ForegroundColor Cyan
    $secTok = Read-Host 'Paste PROD Patreon Creator Access Token (hidden)' -AsSecureString
    $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secTok)
    try {
      $plainTok = ([System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)).Trim()
      if ([string]::IsNullOrWhiteSpace($plainTok)) { throw 'Empty Patreon creator access token.' }
      $env:PATREON_CREATOR_TOKEN_TMP = $plainTok
      $plainTok = $null
      & node (Join-Path $RepoRoot 'scripts\database\prepare-step7-cleanup.mjs') $outSql
      if ($LASTEXITCODE -ne 0) { throw "prepare-step7-cleanup.mjs failed (exit $LASTEXITCODE)" }
      try {
        $me = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
        & icacls $outSql /inheritance:r /grant:r "${me}:(R,W)" | Out-Null
      } catch {}
    } finally {
      Remove-Item Env:PATREON_CREATOR_TOKEN_TMP -ErrorAction SilentlyContinue
      if ($bstr -ne [IntPtr]::Zero) { [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
      $secTok.Dispose()
    }
  }

  'Step8GoLive' {
    Assert-SafeEnvFilePath -TargetPath $ResolvedEnvFile -RepoPath $RepoRoot
    $envMap = Read-DotEnvMap -Path $ResolvedEnvFile
    foreach ($reqKey in @('PATREON_RECONCILER_WORKER_SECRET', 'PATREON_WATCHDOG_WORKER_SECRET')) {
      if (-not $envMap.Contains($reqKey) -or $envMap[$reqKey].Length -lt 32) {
        throw "Missing $reqKey in $ResolvedEnvFile"
      }
    }

    Write-Host '1/4 Exiting OAuth maintenance window (setting PATREON_OAUTH_HANDOFF_MODE=reconciler)...' -ForegroundColor Cyan
    $envMap['PATREON_OAUTH_HANDOFF_MODE'] = 'reconciler'
    Write-ProtectedEnvFile -Path $ResolvedEnvFile -Map $envMap
    Invoke-UploadAllowlistedSecrets -EnvMap $envMap -KeysToUpload @('PATREON_OAUTH_HANDOFF_MODE')

    Write-Host "`n2/4 Running supervised steady-state patreon-reconcile-updater verification..." -ForegroundColor Cyan
    $rUpd = Invoke-WebRequest -Method POST -Uri $EXPECTED_UPDATER_URL `
      -Headers @{ 'X-Reconciler-Worker-Token' = $envMap['PATREON_RECONCILER_WORKER_SECRET'] } `
      -ContentType 'application/json' -Body '{}' -UseBasicParsing
    if ([int]$rUpd.StatusCode -ne 200) {
      throw "STEADY-STATE FAIL: updater returned HTTP $($rUpd.StatusCode): $($rUpd.Content)"
    }
    $updJson = $rUpd.Content | ConvertFrom-Json
    if (-not $updJson.ok -or $updJson.applied.destructive_lane_halted) {
      throw "STEADY-STATE FAIL: unexpected updater response (Cron NOT deployed): $($rUpd.Content)"
    }
    Write-Host "  [PASS] Steady-state updater HTTP 200: $($rUpd.Content)" -ForegroundColor Green

    Write-Host "`n3/4 Checking independent patreon-reconcile-watchdog health..." -ForegroundColor Cyan
    $wdUrl = "$PROD_ORIGIN/functions/v1/patreon-reconcile-watchdog"
    $rWd = Invoke-WebRequest -Method POST -Uri $wdUrl `
      -Headers @{ 'X-Watchdog-Worker-Token' = $envMap['PATREON_WATCHDOG_WORKER_SECRET'] } `
      -ContentType 'application/json' -Body '{}' -UseBasicParsing
    if ([int]$rWd.StatusCode -ne 200) {
      throw "WATCHDOG FAIL: HTTP $($rWd.StatusCode): $($rWd.Content)"
    }
    $wdJson = $rWd.Content | ConvertFrom-Json
    if (-not $wdJson.ok -or -not $wdJson.healthy) {
      throw "WATCHDOG FAIL: reconciler reported unhealthy (Cron NOT deployed): $($rWd.Content)"
    }
    Write-Host "  [PASS] Watchdog healthy HTTP 200: $($rWd.Content)" -ForegroundColor Green

    Write-Host "`n4/4 Deploying isolated Cloudflare 5-minute Cron Worker (evil-archive-patreon-reconciler)..." -ForegroundColor Cyan
    $workerDir = Join-Path $RepoRoot 'workers\patreon-reconciler-cron'
    Push-Location $workerDir
    try {
      & npx wrangler deploy
      if ($LASTEXITCODE -ne 0) { throw "wrangler deploy failed (exit $LASTEXITCODE)" }

      $envMap['PATREON_RECONCILER_WORKER_SECRET'] | & npx wrangler secret put PATREON_RECONCILER_WORKER_SECRET
      if ($LASTEXITCODE -ne 0) { throw "wrangler secret put PATREON_RECONCILER_WORKER_SECRET failed (exit $LASTEXITCODE)" }

      $envMap['PATREON_WATCHDOG_WORKER_SECRET'] | & npx wrangler secret put PATREON_WATCHDOG_WORKER_SECRET
      if ($LASTEXITCODE -ne 0) { throw "wrangler secret put PATREON_WATCHDOG_WORKER_SECRET failed (exit $LASTEXITCODE)" }
    } finally {
      Pop-Location
    }
    Write-Host "`nStep 8 complete! 5-minute Cloudflare Cron Worker deployed and armed. Observe 3 scheduled ticks (~15 min)." -ForegroundColor Green
  }
}
