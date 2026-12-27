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

# Read the kernel's chosen IPv4 source without sending traffic.
public_ipv4() {
  local addr=$1 a b c d n
  [[ $addr =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || return 1
  IFS=. read -r a b c d <<< "$addr"
  for n in "$a" "$b" "$c" "$d"; do
    [[ $n == 0 || $n != 0* ]] && (( n <= 255 )) || return 1
  done
  (( a != 0 && a != 10 && a != 127 && a < 224 &&
     !(a == 100 && b >= 64 && b <= 127) &&
     !(a == 169 && b == 254) && !(a == 172 && b >= 16 && b <= 31) &&
     !(a == 192 && (b == 168 || (b == 0 && (c == 0 || c == 2)))) &&
     !(a == 198 && (b == 18 || b == 19 || (b == 51 && c == 100))) &&
     !(a == 203 && b == 0 && c == 113) ))
}

detect_ipv4() {
  local addr url
  addr=$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<NF;i++) if($i=="src"){print $(i+1);exit}}') || addr=
  if public_ipv4 "$addr"; then printf '%s\n' "$addr"; return 0; fi
  for url in https://api.ipify.org https://checkip.amazonaws.com; do
    addr=$(curl -4fsS --noproxy '*' --max-time 4 --max-filesize 64 "$url" 2>/dev/null) || continue
    if public_ipv4 "$addr"; then printf '%s\n' "$addr"; return 0; fi
  done
  return 1
}

manual_host() {
  while read -rp 'Public IPv4 or hostname: ' host; do
    if public_ipv4 "$host" || [[ $host =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]*$ && $host =~ [a-zA-Z] ]]; then return 0; fi
    echo 'Enter a public IPv4 address or DNS hostname.' >&2
  done
  return 1
}

choose_endpoint() {
  if host=$(detect_ipv4); then
    echo "Detected public IPv4: $host"
  else
    echo 'Automatic detection failed.'
    manual_host
  fi
  while read -rp 'Protocol [tcp/udp, Enter = tcp, h = change host]: ' proto; do
    case "${proto,,}" in
      h) manual_host ;;
      udp|tcp|'') proto=${proto:-tcp}; proto=${proto,,}; return 0 ;;
      *) echo 'Choose udp, tcp or h.' ;;
    esac
  done
  return 1
}
