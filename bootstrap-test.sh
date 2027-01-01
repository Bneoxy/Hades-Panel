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
cp install.sh runtime.sh settings.mjs check-web upgrade-web.sh pki.sh panel.mjs subscriptions.mjs subscription-edge.mjs certificates.mjs relay-auth.mjs relay-manager.py instances.mjs index.html vpn.jpg hook firewall hades "$work/project/"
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

(
  for value in 10.1.2.3 127.0.0.1 100.64.1.2 192.168.1.3 172.16.0.1 169.254.1.2 999.1.1.1 08.1.1.1 'bad input'; do
    if public_ipv4 "$value"; then exit 1; fi
  done
  ip(){ echo '1.1.1.1 via 10.0.0.1 dev eth0 src 9.9.9.9 uid 0'; }
  curl(){ return 1; }
  choose_endpoint <<< ''
  [[ $host == 9.9.9.9 && $proto == tcp ]]
  choose_endpoint <<< $'h\nvpn.example.org\nTCP'
  [[ $host == vpn.example.org && $proto == tcp ]]
  ip(){ echo '1.1.1.1 dev eth0 src 10.0.0.1'; }
  curl(){ if [[ $* == *ipify* ]]; then echo invalid; else echo 8.8.8.8; fi; }
  [[ $(detect_ipv4) == 8.8.8.8 ]]
  ip(){ return 1; }
  curl(){ return 1; }
  choose_endpoint <<< $'vpn.example.org\nudp'
  [[ $host == vpn.example.org && $proto == udp ]]
  echo 'IPv4 detection, NAT fallback and manual override passed'
)

# Exercise firewall upgrade from a blanket DROP with mocked commands.
(
  ip(){ echo '1.1.1.1 dev eth0 src 192.0.2.5'; }
  panel_port(){ echo 9443; }
  iptables(){
    echo "$*" >>"$work/rules"
    case "$*" in
      *"-C INPUT -i hades8 -j DROP"*) return 0;;
      *" -C "*|*" -S "*) return 1;;
    esac
    return 0
  }
  source <(sed 's|/opt/hades/node -p|panel_port|' firewall) up 8 tcp 1194
  grep -Fq -- '-A HADES_LOCAL_8 -s 10.8.0.0/24 -p tcp -m multiport --dports 22,9443 -j RETURN' "$work/rules"
  grep -Fq -- '-A HADES_LOCAL_8 -j DROP' "$work/rules"
  grep -Fq -- '-I INPUT -i hades8 -j HADES_LOCAL_8' "$work/rules"
  grep -Fq -- '-D INPUT -i hades8 -j DROP' "$work/rules"
  echo 'SSH and configured panel port host filtering passed'
  ip(){ if [[ $1 == -6 ]]; then echo '2606:4700:4700::1111 dev eth1 src 2001:db8::1'; else echo '1.1.1.1 dev eth0 src 192.0.2.5'; fi; }
  sysctl(){ echo 1; }
  ip6tables(){ iptables "$@"; }
  source <(sed 's|/opt/hades/node -p|panel_port|' firewall) up 8 udp 1194 192.0.2.5 2001:db8::1 fddd:1194:1194:1194::/64
  grep -Fq -- '-o eth0 -j SNAT --to-source 192.0.2.5' "$work/rules"
  grep -Fq -- '-o eth1 -j SNAT --to-source 2001:db8::1' "$work/rules"
  echo 'Dual-stack firewall generation passed'
)
