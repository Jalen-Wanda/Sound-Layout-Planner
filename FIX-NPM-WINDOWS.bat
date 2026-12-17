@echo off
setlocal
cd /d "%~dp0"
title SoundPlan - Repair npm install

echo.
echo  SOUNDPLAN - WINDOWS INSTALL REPAIR
echo  ----------------------------------

echo Checking project folder...
if not exist "package.json" (
  echo ERROR: package.json was not found.
  echo Run this file from the extracted SoundPlan project folder.
  pause
  exit /b 1
)

findstr /I /C:"\"name\": \"soundplan\"" package.json >nul
if errorlevel 1 (
  echo ERROR: This does not appear to be the SoundPlan project folder.
  echo Open the folder containing the SoundPlan package.json and run this file again.
  pause
  exit /b 1
)

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js was not found. Install the LTS version from https://nodejs.org/en/download/
  start "" "https://nodejs.org/en/download/"
  pause
  exit /b 1
)
where npm >nul 2>&1
if errorlevel 1 (
  echo npm was not found. Repair the Node.js installation and ensure npm is added to PATH.
  start "" "https://nodejs.org/en/download/"
  pause
  exit /b 1
)

echo.
echo This project does not use the Linux-only inotify package.
echo Removing this folder's old node_modules and package-lock.json, if present...
if exist "node_modules" rmdir /s /q "node_modules"
if exist "package-lock.json" del /q "package-lock.json"

echo.
echo Verifying npm cache...
call npm.cmd cache verify
if errorlevel 1 goto failed

echo.
echo Installing dependencies declared by this SoundPlan package.json...
call npm.cmd install
if errorlevel 1 goto failed

echo.
echo Install completed. Starting SoundPlan...
call npm.cmd run dev
exit /b %errorlevel%

:failed
echo.
echo The repair did not complete. Confirm you are online and that this folder contains the SoundPlan package.json.
echo If EBADPLATFORM still names inotify, run: npm prefix
echo Then check that the reported folder is this SoundPlan directory.
pause
exit /b 1
