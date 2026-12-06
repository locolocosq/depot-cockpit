@echo off
rem Startet das Depot-Cockpit im Hintergrund und öffnet es im Browser.
cd /d "%~dp0"
powershell -NoProfile -Command "if (-not (Get-NetTCPConnection -LocalPort 8120 -State Listen -ErrorAction SilentlyContinue)) { Start-Process -WindowStyle Hidden -FilePath node -ArgumentList 'server/main.js' -WorkingDirectory '%~dp0'; Start-Sleep -Seconds 2 }"
start "" http://localhost:8120
