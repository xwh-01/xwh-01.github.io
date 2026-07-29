#!/bin/bash
set -e
cd "$(dirname "$0")"
node scripts/scan-local.mjs "$@"
echo
echo "Scan complete. Open onboarding/scan-report.md with your local AI agent."
