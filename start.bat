@echo off
title Student Cheat Code
echo Starting Student Cheat Code...
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install it from https://nodejs.org and run this file again.
  pause
  exit /b
)
rem Optional: remove "rem" from the next two lines and fill in your keys
rem set ANTHROPIC_API_KEY=paste-your-ai-key-here
rem set ADMIN_KEY=choose-a-password
start "" http://localhost:3000
node server.js
pause
