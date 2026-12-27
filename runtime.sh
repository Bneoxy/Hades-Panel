#!/usr/bin/env bash
# Sourced by install.sh. Use an isolated Node binary when the host lacks Node 24+.
node_works() {
  "$1" -e 'if(parseInt(process.versions.node)<24)process.exit(1); require("node:sqlite")' >/dev/null 2>&1
}

node_download() {
  local arch=$1 dest=$2 base=https://nodejs.org/dist/latest-v24.x
  local hash file
  curl -fsSL --retry 3 --proto '=https' --proto-redir '=https' "$base/SHASUMS256.txt" -o "$dest/sums"
  read -r hash file < <(awk -v suffix="-linux-$arch.tar.gz" 'index($2,suffix) {print $1,$2; exit}' "$dest/sums")
  file=${file#\*}
  [[ $hash =~ ^[0-9a-f]{64}$ && $file =~ ^node-v24\.[0-9]+\.[0-9]+-linux-(x64|arm64)\.tar\.gz$ ]] || return 1
  curl -fsSL --retry 3 --proto '=https' --proto-redir '=https' "$base/$file" -o "$dest/node.tgz"
  printf '%s  %s\n' "$hash" "$dest/node.tgz" | sha256sum -c - || return 1
  tar -xzf "$dest/node.tgz" --strip-components=2 --no-same-owner -C "$dest" "${file%.tar.gz}/bin/node"
}

prepare_node() {
  local arch
  if node_works /usr/bin/node; then
    node_binary=/usr/bin/node
    return
  fi
  case "$(dpkg --print-architecture)" in
    amd64) arch=x64 ;;
    arm64) arch=arm64 ;;
    *) echo 'Install Node.js 24+ at /usr/bin/node for this architecture.' >&2; return 1 ;;
  esac
  echo "Preparing private Node.js 24 runtime ($arch)..."
  node_download "$arch" "$1"
  node_binary=$1/node
  node_works "$node_binary" || { echo 'Node.js runtime check failed.' >&2; return 1; }
}
