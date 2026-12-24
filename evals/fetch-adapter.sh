#!/usr/bin/env bash
# Usage: fetch-adapter.sh <dir>
# Downloads the Lambda adapter once from the public registry (no AWS login), so that the many CI
# container builds do not each ask a registry that rate-limits shared machines (HTTP 429).
set -uo pipefail
SHA=f4c9748d551878ddd4e612457bb23b869e0a47a53d14e66ed6cab1fd1f797699 # aws-lambda-adapter 0.9.1, linux/amd64
R=https://public.ecr.aws/v2/awsguru/aws-lambda-adapter
MT=application/vnd.docker.distribution.manifest
OK() { echo "$SHA  $1/lambda-adapter" | sha256sum -c --status 2>/dev/null; }
mkdir -p "$1"
OK "$1" && { echo "adapter already here"; exit 0; }
fetch() (
  set -e
  tmp=$(mktemp -d)
  token=$(curl -fsS "https://public.ecr.aws/token/?scope=repository:awsguru/aws-lambda-adapter:pull" | jq -r .token)
  get() { curl -fsSL -H "Authorization: Bearer $token" -H "Accept: $MT.list.v2+json,$MT.v2+json" "$R/$1"; }
  digest=$(get manifests/0.9.1 | jq -r '.manifests[] | select(.platform.architecture=="amd64").digest')
  for layer in $(get "manifests/$digest" | jq -r '.layers[].digest'); do
    get "blobs/$layer" | tar xz -C "$tmp"
  done
  install -m 755 "$tmp/lambda-adapter" "$1/lambda-adapter"
)
for wait in 20 40 60 90 120 0; do
  fetch "$1" && OK "$1" && { echo "adapter downloaded and verified"; exit 0; }
  echo "public registry refused, waiting ${wait}s"; sleep "$wait"
done
rm -f "$1/lambda-adapter"
echo "::warning::could not download the Lambda adapter; container builds will try themselves"
