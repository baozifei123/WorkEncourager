@echo off
chcp 65001 >nul
cd /d "%~dp0tauri-app"
if not defined CARGO_TARGET_DIR if exist "E:\code\.tauri-target-cache" set "CARGO_TARGET_DIR=E:\code\.tauri-target-cache"
if not exist node_modules call pnpm install
call pnpm run tauri:build || exit /b 1
echo.
if defined CARGO_TARGET_DIR (
  echo [完成] 安装包位于: %CARGO_TARGET_DIR%\release\bundle\nsis\
) else (
  echo [完成] 安装包位于: %~dp0tauri-app\src-tauri\target\release\bundle\nsis\
)
pause
