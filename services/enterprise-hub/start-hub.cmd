@echo off
title Beiliande Enterprise Hub (http://127.0.0.1:8787)
cd /d "%~dp0"
echo Starting Beiliande Enterprise Hub on http://0.0.0.0:8787 ...
node server.mjs
pause
