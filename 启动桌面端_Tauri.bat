@echo off
chcp 65001 >nul
cd /d "%~dp0tauri-app"
if not defined CARGO_TARGET_DIR if exist "E:\code\.tauri-target-cache" set "CARGO_TARGET_DIR=E:\code\.tauri-target-cache"
if not exist node_modules call pnpm install
call pnpm run tauri:dev
