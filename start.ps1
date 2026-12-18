# One-command startup for Windows 11 + PowerShell (with graceful port conflict handling)
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

Write-Host "=== AffectiveBeat — Facial Emotion-Driven Intelligent Music Player ===" -ForegroundColor Cyan

# Ensure Node.js is on PATH (checks system PATH first, then local portable node-runtime)
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    $PortableNode = Join-Path (Split-Path -Parent $Root) "node-runtime\node-v26.15.1-win-x64"
    if (Test-Path (Join-Path $PortableNode "node.exe")) {
        $env:PATH = "$PortableNode;$env:PATH"
        Write-Host "Using portable Node.js from $PortableNode" -ForegroundColor Yellow
    } else {
        Write-Error "Node.js not found. Please install Node.js LTS from https://nodejs.org."
    }
}

$VenvPy = Join-Path $Root ".venv\Scripts\python.exe"
if (-not (Test-Path $VenvPy)) {
    Write-Host "Creating Python virtual environment..." -ForegroundColor Yellow
    python -m venv .venv
    & $VenvPy -m pip install -r backend\requirements.txt
}

# Generate benchmark artifacts if missing
if (-not (Test-Path (Join-Path $Root "experiments\outputs\all_benchmarks.json"))) {
    Write-Host "Generating IEEE benchmark artifacts..." -ForegroundColor Yellow
    & $VenvPy experiments\run_benchmarks.py
}

function Find-FreePort([int]$StartPort) {
    $port = $StartPort
    while ($port -lt ($StartPort + 20)) {
        $inUse = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
        if (-not $inUse) { return $port }
        $port++
    }
    return $StartPort
}

$BackendPort = Find-FreePort 8000
if ($BackendPort -ne 8000) {
    Write-Host "Port 8000 is already in use; starting FastAPI on free port $BackendPort." -ForegroundColor Yellow
}
$FrontendPort = Find-FreePort 5173
if ($FrontendPort -ne 5173) {
    Write-Host "Port 5173 is already in use; starting Vite on free port $FrontendPort." -ForegroundColor Yellow
}

$env:VITE_API_TARGET = "http://127.0.0.1:$BackendPort"
Write-Host "Starting FastAPI backend on http://127.0.0.1:$BackendPort ..." -ForegroundColor Green
$BackendProc = Start-Process -FilePath $VenvPy -ArgumentList "-m","uvicorn","backend.app.main:app","--host","127.0.0.1","--port","$BackendPort" -PassThru -NoNewWindow

try {
    Start-Sleep -Seconds 2
    Write-Host "Starting Vite React frontend on http://localhost:$FrontendPort ..." -ForegroundColor Green
    Set-Location (Join-Path $Root "frontend")
    if (-not (Test-Path "node_modules")) { npm install }
    npm run dev -- --port $FrontendPort
} finally {
    if ($BackendProc -and -not $BackendProc.HasExited) {
        Write-Host "Stopping backend process..." -ForegroundColor Yellow
        Stop-Process -Id $BackendProc.Id -Force
    }
}
