$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
if (!(Test-Path $python)) {
    $localRuntime = 'D:\MeetFlowAI-runtime-01a28fd5\venv\Scripts\python.exe'
    if (Test-Path $localRuntime) { $python = $localRuntime }
    else { $python = (Get-Command python -ErrorAction Stop).Source }
}
if (!(Test-Path (Join-Path $PSScriptRoot '.env'))) {
    throw 'Copy .env.example to .env and configure the provider key first.'
}
$api = Start-Process -FilePath $python -ArgumentList @('-m','uvicorn','backend.app.main:app','--host','127.0.0.1','--port','8000') -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $PSScriptRoot 'api-out.log') -RedirectStandardError (Join-Path $PSScriptRoot 'api-error.log') -PassThru
try {
    Write-Host 'MeetFlow AI: http://localhost:5173'
    Write-Host 'API logs: api-error.log'
    Push-Location (Join-Path $PSScriptRoot 'frontend')
    try { npm run dev } finally { Pop-Location }
} finally {
    if (!$api.HasExited) { Stop-Process -Id $api.Id }
}
