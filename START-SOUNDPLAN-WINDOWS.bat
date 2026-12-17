@echo off
setlocal
cd /d "%~dp0"
title SoundPlan - Local development

echo.
echo  SOUNDPLAN - LOCAL DEVELOPMENT
 echo -----------------------------------

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js was not found on PATH.
  echo Install the current Node.js LTS Windows installer from:
  echo https://nodejs.org/en/download/
  echo.
  echo During installation, keep the option to add Node.js to PATH enabled.
  echo Close this window after installation, open it again, and run this file.
  start "" "https://nodejs.org/en/download/"
  pause
  exit /b 1
)

where npm >nul 2>&1
if errorlevel 1 (
  echo Node.js is installed, but npm was not found on PATH.
  echo Re-run the Node.js LTS installer and make sure npm and PATH options are enabled.
  start "" "https://nodejs.org/en/download/"
  pause
  exit /b 1
)

echo Detected Node.js:
node --version
echo Detected npm:
npm --version
echo.

if not exist "node_modules" (
  echo Installing project dependencies. This is only needed the first time...
  if exist "package-lock.json" (
    findstr /I /C:"inotify" package-lock.json >nul
    if not errorlevel 1 (
      echo Found a stale Linux-only inotify entry in the lockfile. Removing the old lockfile...
      del /q "package-lock.json"
    )
  )
  call npm.cmd install
  if errorlevel 1 goto install_failed
)

echo.
echo Starting SoundPlan. Keep this window open while using the app.
echo Press Ctrl+C to stop the development server.
echo.
call npm.cmd run dev
exit /b %errorlevel%

:install_failed
echo.
echo Dependency installation failed. Check your internet connection and try again.
pause
exit /b 1
