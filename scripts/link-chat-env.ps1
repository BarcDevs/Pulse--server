# Turns chat on for the local Node server: adds the chat settings it needs to .env, taking the shared
# internal API key from ../pulse--chat/.env. Only adds a setting that is missing, never changes an
# existing one, and never prints a value.
$serverEnv = Join-Path $PSScriptRoot '..\.env'
$chatEnv = Join-Path $PSScriptRoot '..\..\pulse--chat\.env'

$keyLine = Get-Content $chatEnv | Where-Object { $_ -match '^CHAT_INTERNAL_API_KEY=.+' } | Select-Object -First 1
if (-not $keyLine) {
    Write-Host 'CHAT_INTERNAL_API_KEY is not set in pulse--chat/.env, nothing was changed.'
    exit 1
}

$wanted = [ordered]@{
    CHAT_SERVICE_URL         = 'http://localhost:8081'
    CHAT_SERVICE_API_VERSION = 'v1'
    CHAT_INTERNAL_API_KEY    = ($keyLine -replace '^CHAT_INTERNAL_API_KEY=', '')
    REDIS_HOST               = 'localhost'
}

$existing = Get-Content $serverEnv -ErrorAction SilentlyContinue
$raw = Get-Content $serverEnv -Raw -ErrorAction SilentlyContinue
if ($raw -and -not $raw.EndsWith("`n")) { Add-Content -Path $serverEnv -Value '' }
$added = @()
foreach ($name in $wanted.Keys) {
    if ($existing -match "^$name=") { continue }
    Add-Content -Path $serverEnv -Value "$name=$($wanted[$name])"
    $added += $name
}

if ($added.Count -eq 0) {
    Write-Host 'The chat settings were already in .env, nothing was changed.'
} else {
    Write-Host "Added to .env: $($added -join ', '). Restart the dev server."
}
