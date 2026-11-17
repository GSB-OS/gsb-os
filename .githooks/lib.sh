# Shared by the hooks. Finds gitleaks or stops the commit/push: a secret
# scanner that silently skips itself is worse than none.
root=$(git rev-parse --show-toplevel)
config="$root/.gitleaks.toml"

# In a linked worktree, the copy in the main checkout works too.
main_root=$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")

if [ -x "$root/.tools/gitleaks/gitleaks" ]; then
  gitleaks="$root/.tools/gitleaks/gitleaks"
elif [ -x "$main_root/.tools/gitleaks/gitleaks" ]; then
  gitleaks="$main_root/.tools/gitleaks/gitleaks"
elif command -v gitleaks >/dev/null 2>&1; then
  gitleaks=gitleaks
else
  echo "gitleaks is not installed, so this was blocked. Run: .githooks/install-gitleaks.sh" >&2
  exit 1
fi
