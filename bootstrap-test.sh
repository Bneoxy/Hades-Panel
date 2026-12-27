#!/usr/bin/env bash
# Offline fixture tests. No root access, network, or system configuration.
set -euo pipefail
cd "$(dirname "$0")"
for f in bootstrap.sh runtime.sh install.sh pki.sh firewall hades; do bash -n "$f"; done
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
source <(sed '/^main </,$d' bootstrap.sh)
source runtime.sh
mkdir -p "$work/project" "$work/node-v24.1.0-linux-x64/bin"
cp install.sh runtime.sh pki.sh panel.mjs instances.mjs index.html hook firewall hades "$work/project/"
tar -czf "$work/main" -C "$work" project
printf 'fixture' >"$work/node-v24.1.0-linux-x64/bin/node"
file=node-v24.1.0-linux-x64.tar.gz
tar -czf "$work/$file" -C "$work" "${file%.tar.gz}"
(cd "$work"; sha256sum "$file" >SHASUMS256.txt)
curl() {
  local url
  while [[ $1 != -o ]]; do url=$1; shift; done
  cp "$work/${url##*/}" "$2"
}
fetch_project
cmp install.sh "$work/source/install.sh"
node_download x64 "$work"
cmp "$work/node" "$work/node-v24.1.0-linux-x64/bin/node"
printf bad >>"$work/$file"
if (set -e; node_download x64 "$work") >/dev/null 2>&1; then
  echo 'Invalid archive accepted' >&2
  exit 1
fi
echo 'Bootstrap extraction, runtime selection and checksum rejection passed'
