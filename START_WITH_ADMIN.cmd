@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title EverFall - Local Admin

where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js 20 or newer is required.
  echo Download it from https://nodejs.org/
  pause
  exit /b 1
)

node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 20 ? 0 : 1)"
if errorlevel 1 (
  echo ERROR: Node.js 20 or newer is required.
  node --version
  pause
  exit /b 1
)

if not exist "node_modules\ws\package.json" (
  echo ERROR: The EverFall package is incomplete or damaged.
  pause
  exit /b 1
)

if not defined PLAYABLE_PORT set "PLAYABLE_PORT=8080"
set "PLAYABLE_HOST=127.0.0.1"
set "PLAYABLE_DISABLE_BROWSER="

node -e "const net=require('node:net');const port=Number(process.env.PLAYABLE_PORT||8080);const socket=net.createConnection({host:'127.0.0.1',port});socket.once('connect',()=>{socket.destroy();process.exit(2)});socket.once('error',()=>process.exit(0));setTimeout(()=>{socket.destroy();process.exit(0)},750)"
if errorlevel 1 (
  echo.
  echo Port %PLAYABLE_PORT% is already in use. If EverFall is running, press Ctrl+C
  echo in its existing console first, then run this file again.
  pause
  exit /b 1
)

echo Starting EverFall with the local administrator console enabled.
echo Enter an administrator token when prompted. The token will be hidden.
echo Keep this console open while using EverFall. Press Ctrl+C to save and stop.
echo.

set "PLAYABLE_BROWSER_PATH=/admin"
powershell.exe -NoLogo -NoProfile -Command "$secure = Read-Host 'Administrator token' -AsSecureString; $credential = New-Object System.Management.Automation.PSCredential('everfall-admin', $secure); $token = $credential.GetNetworkCredential().Password; if ([string]::IsNullOrWhiteSpace($token)) { Write-Error 'The administrator token cannot be empty.'; exit 2 }; $env:PLAYABLE_ADMIN_TOKEN = $token; & node.exe scripts/playable-launcher.mjs; exit $LASTEXITCODE"
if errorlevel 1 (
  echo.
  echo EverFall administrator mode stopped with an error.
  pause
  exit /b 1
)
exit /b 0
