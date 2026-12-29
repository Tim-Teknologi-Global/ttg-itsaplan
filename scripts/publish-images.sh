#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 1 || -z "$1" ]]; then
  echo "Usage: $0 <image-tag>" >&2
  exit 1
fi

cd "$(dirname "$0")/.."
prefix=ghcr.io/tim-teknologi-global/ttg-itsaplan

: "${GHCR_TOKEN:?Export GHCR_TOKEN before publishing}"
if [[ -z ${GHCR_USERNAME:-} ]]; then
  read -rp 'GitHub username: ' GHCR_USERNAME
fi
printf '%s' "$GHCR_TOKEN" | docker login ghcr.io --username "$GHCR_USERNAME" --password-stdin
unset GHCR_TOKEN

for service in api worker bot web; do
  docker buildx build --push \
    --platform linux/amd64 \
    --file "apps/$service/Dockerfile" \
    --tag "$prefix-$service:$1" .
done
