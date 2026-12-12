#!/usr/bin/env bash
# Copies the web app into dist/ for the Mac app build.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf dist && mkdir -p dist
cp -r index.html config.js welcome-app.png zips.csv cities.csv ca-postal.csv ca-cities.csv states-10m.json countries-110m.json vendor dist/
