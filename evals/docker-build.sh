#!/usr/bin/env bash
# Usage: docker-build.sh <image> <context>
# Builds with up to 3 attempts (registries fail now and then) and reports the real error as an annotation.
set -uo pipefail
log=$(mktemp)
for attempt in 1 2 3; do
  docker build --provenance=false ${ADAPTER_CONTEXT:+--build-context "$ADAPTER_CONTEXT"} -t "$1" "$2" 2>&1 | tee "$log" && exit 0
  echo "::warning::build attempt $attempt failed: $(grep -iE 'error|ERR!|denied|too many' "$log" | tail -4 | tr '\n' ' ' | cut -c1-900)"
  [ "$attempt" = 3 ] || sleep $((attempt * 30))
done
echo "::error::container build failed 3 times"
exit 1
