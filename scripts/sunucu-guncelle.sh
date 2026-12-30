#!/bin/sh
# Sunucudaki web sürümünü yayımlanmış son APK ile aynı sürüme getirir.
set -eu

# Everything is in a function so that git may replace this file while it runs
main() {
  cd "$(dirname "$0")/.."

  git fetch --quiet --tags origin
  tag=$(git tag --list 'v[0-9]*' --sort=-v:refname | head -n 1)
  if [ -z "$tag" ]; then
    echo "Yayımlanmış sürüm bulunamadı." >&2
    exit 1
  fi
  git merge --quiet --ff-only "$tag"

  # Written only after a successful start, so a failed build is tried again
  marker="$(git rev-parse --git-dir)/murekkep-kurulu-surum"
  version=$(git describe --tags --match 'v[0-9]*')
  if [ "$(cat "$marker" 2>/dev/null || true)" = "$version" ]; then
    exit 0
  fi

  echo "$(date '+%F %T') $version kuruluyor"
  VITE_APP_VERSION="${version#v}" docker compose up -d --build
  echo "$version" > "$marker"
  echo "$(date '+%F %T') $version hazır"
}

main "$@"; exit
