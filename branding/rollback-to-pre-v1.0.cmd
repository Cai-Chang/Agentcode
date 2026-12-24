@echo off
setlocal
cd /d "%~dp0\.."

echo ==================================================
echo   Beiliande 一键回滚到改造前旧版本 (v0-pre-redesign)
echo   注：不会删除 %%USERPROFILE%%\.beiliande 中的历史会话数据
echo ==================================================
echo.

echo [1/4] 正在关闭正在运行的 Beiliande 进程...
taskkill /F /IM electron.exe >nul 2>&1

echo [2/4] 正在检出旧版本基线 v0-pre-redesign ...
git checkout -B rollback-pre-v1.0 v0-pre-redesign
if errorlevel 1 (
  echo [错误] Git 切换失败，请检查工作区是否有未保存更改。
  pause
  exit /b 1
)

echo [3/4] 正在重新构建旧版本产物...
call npm run build:artifacts
if errorlevel 1 (
  echo [错误] 构建失败，请查看上方日志。
  pause
  exit /b 1
)

echo [4/4] 回滚完成！现在可以双击 Beiliande.cmd 启动旧版本。
echo 如需切回 v1.0，请运行：git checkout master ^&^& npm run build:artifacts
pause
