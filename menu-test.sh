#!/bin/bash
set -euo pipefail
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
for f in hades install.sh bootstrap.sh check-web upgrade-web.sh; do bash -n "$f"; done
sed -e 's|^config=.*|config="$fixture/client"|' -e '/^if .*EUID/d' -e '/^settings() /d' hades >"$work/menu"
export fixture=$work
printf 'proto tcp\nremote vpn.example.org 1194\n' >"$work/client"
systemctl(){ echo active; }
settings(){ echo "Panel URL       https://192.0.2.1:$testport/"; }
export -f systemctl settings
out=$(testport=8787 bash "$work/menu" <<< $'7\n0\n0')
[[ $(grep -c 'https://192.0.2.1:8787/' <<< "$out") == 3 ]]
grep -q 'vpn.example.org:1194 (TCP)' <<< "$out"
grep -q 'Change username' <<< "$out"
grep -q 'Change password' <<< "$out"
grep -q 'Change HTTPS port' <<< "$out"
out=$(testport=8443 bash "$work/menu" access)
grep -q ':8443/' <<< "$out"
echo 'Panel settings and address display passed'

out=$(testport=8443 bash "$work/menu" ssl <<< 0)
grep -q "Set or change domain" <<< "$out"
