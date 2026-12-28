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
grep -q "Add domain to panel" <<< "$out"
# Drive the real menu with a single domain entry and no live ACME calls.
(
  settings(){ if [[ $1 == validate-domain ]]; then echo "$2"; else echo "Panel URL https://panel.example.org:8787/"; fi; }
  ss(){ :; }
  fake_certbot(){ echo "certbot $*"; }
  fake_install(){ :; }
  apply_config(){ echo "apply $*"; }
  source <(sed -n '/^domain_menu() (/,/^)/p' hades | sed -e 's|! -x /usr/bin/certbot|! -x /bin/bash|' -e 's|/usr/bin/certbot certonly|fake_certbot certonly|' -e 's/^  install /  fake_install /')
  out=$(domain_menu <<< 'panel.example.org')
  grep -q 'certbot certonly --non-interactive .* -d panel.example.org' <<< "$out"
  grep -q 'apply domain panel.example.org' <<< "$out"
  grep -q 'https://panel.example.org:8787/' <<< "$out"
  echo 'Single-entry domain setup passed'
)

ssh(){ echo "mock $4"; echo "${5#*echo }" | cut -d' ' -f1 | base64 -d | bash -n; }
export -f ssh
out=$(testport=8787 bash "$work/menu" <<< $'9\n\n9\n-bad\n9\nvpn.example.org\n0')
grep -q '9 Nyr' <<< "$out"
grep -q 'Invalid host' <<< "$out"
[[ $(grep -c '^mock root@vpn.example.org' <<< "$out") == 1 ]]
echo 'Nyr menu passed'
