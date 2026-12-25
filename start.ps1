# 1-Command Launcher for Windows PowerShell (Docker Compose or Local Node Fallback)
$ErrorActionPreference = "Stop"

$hasDocker = Get-Command docker -ErrorAction SilentlyContinue
if ($hasDocker -and $args -contains "--docker") {
    Write-Host "Starting MQTT SmartHouse via Docker Compose (Mosquitto + Simulator + HMI)..." -ForegroundColor Cyan
    docker compose up --build
    exit $LASTEXITCODE
}

if (-not (Test-Path "node_modules")) {
    Write-Host "Installing dependencies (npm install)..." -ForegroundColor Yellow
    npm install
}

Write-Host "Starting MQTT SmartHouse locally (1-command mode)..." -ForegroundColor Green
Write-Host "Open http://localhost:3000 in your browser once ready." -ForegroundColor Cyan
npm start
