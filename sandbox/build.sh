#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
docker build -t yangcloud-sandbox:latest -f sandbox/Dockerfile sandbox
docker run --rm yangcloud-sandbox:latest node --version
echo "Sandbox image ready: yangcloud-sandbox:latest"
