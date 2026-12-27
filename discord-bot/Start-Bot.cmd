@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 22.14 or newer to run this bot.
  pause
  exit /b 1
)
if not exist "music" mkdir "music"
if not exist ".env" if not defined DISCORD_TOKEN copy /-Y ".env.example" ".env" >nul
node -e "for (const pkg of Object.keys(require('./package.json').dependencies)) require.resolve(pkg)" 2>nul
if errorlevel 1 (
  call npm.cmd ci
  if errorlevel 1 goto fail
)
if not exist ".tools\yt-dlp.exe" if not defined YTDLP_PATH (
  call npm.cmd run setup:youtube
  if errorlevel 1 echo YouTube setup failed. Local files are still supported.
)
node src\bot.js
if not errorlevel 1 exit /b 0
:fail
echo See README.md and check your .env file.
pause
exit /b 1
