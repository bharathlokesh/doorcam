$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$frontendDir = Join-Path $root "frontend"

Write-Host "Starting Sentinel AI DoorCam on http://localhost:3000 ..." -ForegroundColor Green
Set-Location $frontendDir
npm.cmd run dev
