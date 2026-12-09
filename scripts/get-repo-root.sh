#!/usr/bin/env bash
# Outputs the repository root. Uses git when available, else the package root.
git rev-parse --show-toplevel 2>/dev/null || (cd "$(dirname "$0")/.." && pwd)
