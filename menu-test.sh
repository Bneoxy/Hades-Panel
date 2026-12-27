#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
sed -e 's|^config=.*|config="$fixture/client"|' -e 's|^keyfile=.*|keyfile="$fixture/admin"|' hades >"$work/menu"
export fixture=$work SUDO_USER=deploy SSH_CONNECTION='10.1.1.2 51600 10.1.1.3 2222'
printf 'proto tcp\nremote vpn.example.org 1194\n' >"$work/client"
echo secret-fixture >"$work/admin"
systemctl(){ echo active; }
export -f systemctl
out=$(bash "$work/menu" <<< $'7\n6\n0\n0')
[[ $(grep -c 'http://127.0.0.1:8787/' <<< "$out") == 4 ]]
grep -q 'vpn.example.org:1194 (TCP)' <<< "$out"
grep -q '2222 -L 127.0.0.1:8787:127.0.0.1:8787 deploy@vpn.example.org' <<< "$out"
[[ $out != *secret-fixture* ]]
unset SSH_CONNECTION
out=$(bash "$work/menu" panel <<< $'1\n0')
[[ $out != *secret-fixture* && $out == *'-p 22 '* ]]
systemctl(){ echo inactive; return 3; }
out=$(bash "$work/menu" access)
[[ $out == *'not active'* ]]
echo 'Menu refresh, SSH port, key privacy and service state passed'
