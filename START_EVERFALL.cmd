@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title EverFall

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

echo Starting EverFall...
echo The browser will open automatically.
echo Keep this window open while playing. Press Ctrl+C to save and stop.
echo.
node scripts\playable-launcher.mjs
if errorlevel 1 (
  echo.
  echo EverFall stopped with an error. See data\playable-server.log.
  pause
  exit /b 1
)
exit /b 0
