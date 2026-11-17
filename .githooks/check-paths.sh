#!/usr/bin/env bash
# Blocks file names that must never be committed, whatever the file holds.
# gitleaks skips binary and empty files and some file types (PDFs among
# them), so its path rules alone can't stop a PDF of the survival guide or an
# empty .env.local. This applies the same path rules from .gitleaks.toml to
# the names alone. Reads file paths on stdin, one per line.
set -euo pipefail

config="$(git rev-parse --show-toplevel)/.gitleaks.toml"
blocked_patterns=$(sed -n "s/^path = '''\(.*\)'''$/\1/p" "$config")
allowed_patterns=$(sed -n "s/^paths = \['''\(.*\)'''\]$/\1/p" "$config")

blocked=$(grep -E -f <(printf '%s\n' "$blocked_patterns") || true)
if [ -n "$blocked" ] && [ -n "$allowed_patterns" ]; then
  blocked=$(printf '%s\n' "$blocked" | grep -v -E -f <(printf '%s\n' "$allowed_patterns") || true)
fi

if [ -n "$blocked" ]; then
  echo "These files must never be committed (see the path rules in .gitleaks.toml):" >&2
  printf '%s\n' "$blocked" | sort -u | sed 's/^/  /' >&2
  exit 1
fi
