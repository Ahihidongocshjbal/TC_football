@echo off
setlocal
cd /d "%~dp0"
echo.
echo TRUECHIP - PLAYER PHOTO DOWNLOADER
echo ----------------------------------
echo Run the PowerShell script from this folder.
echo.
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0download-players.ps1"
set "EXITCODE=%ERRORLEVEL%"
echo.
if not "%EXITCODE%"=="0" (
  echo Download finished with errors. Read photo-download-report.txt for details.
) else (
  echo All available player photos have been processed.
)
echo.
pause
exit /b %EXITCODE%
