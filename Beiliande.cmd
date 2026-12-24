@echo off
setlocal
cd /d "%~dp0"
set "DSH_HOME=%USERPROFILE%\.beiliande"
start "Beiliande" "apps\desktop\node_modules\electron\dist\electron.exe" "%CD%\apps\desktop"
