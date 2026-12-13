@echo off
title Briskcoin (BKC) Explorer Server
cd /d "%~dp0"
echo Starting Briskcoin Explorer on http://localhost:3002/explorer.html ...
echo Make sure Briskcoin Core is running with RPC enabled (server=1 in briskcoin.conf).
echo.
start "" "http://localhost:3002/explorer.html"
"C:\Program Files\nodejs\node.exe" explorer-server.js
pause
