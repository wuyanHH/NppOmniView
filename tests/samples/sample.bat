@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion

REM ==========================================================
REM  NppOmniView Batch 脚本测试样本 (.bat -> DocFormat.Code)
REM ==========================================================
set "DIST_DIR=dist\NppOmniView"
set "TARGET_DIR=D:\Software\Notepad++\plugins\NppOmniView"

echo [1/3] Checking distribution folder...
if not exist "%DIST_DIR%" (
    echo [ERROR] Missing %DIST_DIR%. Run pack_for_agent.ps1 first.
    exit /b 1
)

echo [2/3] Checking Notepad++ running state...
tasklist /FI "IMAGENAME eq notepad++.exe" 2>nul | find /I "notepad++.exe" >nul
if "%ERRORLEVEL%"=="0" (
    echo [WARN] Notepad++ is currently running. Close it before copying DLLs.
    exit /b 2
)

echo [3/3] Deploying files...
if not exist "%TARGET_DIR%" mkdir "%TARGET_DIR%"
xcopy "%DIST_DIR%\*" "%TARGET_DIR%\" /E /Y /I >nul
echo [OK] Deployment finished successfully.
endlocal
