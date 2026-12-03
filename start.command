#!/bin/bash
# Double-click on Mac, or run:  bash start.command   (Linux too)
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed. Install it from https://nodejs.org and run this again."
  read -p "Press Enter to close"; exit 1
fi
# Optional: uncomment and fill in your keys
# export ANTHROPIC_API_KEY="paste-your-ai-key-here"
# export ADMIN_KEY="choose-a-password"
(sleep 1; (open http://localhost:3000 || xdg-open http://localhost:3000) >/dev/null 2>&1) &
node server.js
