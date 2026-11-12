#!/usr/bin/env bash
# Downloads a pinned gitleaks into .tools/ (gitignored and vercelignored) and
# points git at the hooks in .githooks/. Safe to run again.
set -euo pipefail

VERSION=8.30.1
root=$(git rev-parse --show-toplevel)
dest="$root/.tools/gitleaks"

case "$(uname -s)_$(uname -m)" in
  Linux_x86_64)  asset=linux_x64;   sha=551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb ;;
  Linux_aarch64) asset=linux_arm64; sha=e4a487ee7ccd7d3a7f7ec08657610aa3606637dab924210b3aee62570fb4b080 ;;
  Darwin_x86_64) asset=darwin_x64;  sha=dfe101a4db2255fc85120ac7f3d25e4342c3c20cf749f2c20a18081af1952709 ;;
  Darwin_arm64)  asset=darwin_arm64; sha=b40ab0ae55c505963e365f271a8d3846efbc170aa17f2607f13df610a9aeb6a5 ;;
  *) echo "No pinned gitleaks build for $(uname -s) $(uname -m); install gitleaks $VERSION yourself." >&2; exit 1 ;;
esac

if [ "$("$dest/gitleaks" version 2>/dev/null)" != "$VERSION" ]; then
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  tarball="gitleaks_${VERSION}_${asset}.tar.gz"
  curl -fsSL -o "$tmp/$tarball" "https://github.com/gitleaks/gitleaks/releases/download/v$VERSION/$tarball"
  echo "$sha  $tmp/$tarball" | sha256sum -c --quiet -
  mkdir -p "$dest"
  tar -xzf "$tmp/$tarball" -C "$dest" gitleaks
fi

git -C "$root" config core.hooksPath .githooks
echo "gitleaks $("$dest/gitleaks" version) installed; hooks enabled from .githooks/"
