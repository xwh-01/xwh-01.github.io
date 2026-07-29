#!/bin/bash
set -e
cd "$(dirname "$0")"
export PORT="${PORT:-4178}"
node scripts/validate-workbench.mjs
node server.js &
SERVER_PID=$!
trap 'kill $SERVER_PID 2>/dev/null || true' EXIT
sleep 1
open "http://127.0.0.1:${PORT}/" 2>/dev/null || true
wait $SERVER_PID
