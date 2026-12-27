#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
app=/opt/hades
home=/var/lib/hades
[[ $EUID == 0 && -x $app/node && -f $home/db && -f /usr/local/bin/hades ]] || { echo 'Existing Hades installation required'; exit 1; }
[[ ! -e $home/web.json ]] || { echo 'HTTPS already configured. Run sudo hades panel.'; exit 1; }
source ./runtime.sh
ip=$(detect_ipv4) || { echo 'Public IP detection failed'; exit 1; }
echo "Enabling direct HTTPS access for $ip. This restarts Hades and interrupts VPN sessions."
read -rp 'Panel TCP port [8787]: ' port
port=${port:-8787}
read -rp 'Upgrade existing installation [y/N]? ' answer
case ${answer,,} in yes|y) ;; *) exit 0;; esac
backup=$(mktemp -d "$home/previous.XXXXXXXX")
cp "$app"/{panel.mjs,index.html} /usr/local/bin/hades "$backup/"
"$app/node" --check panel.mjs
"$app/node" settings.mjs init "$ip" "$port"
restore() {
  trap - ERR
  echo 'Restoring previous panel files' >&2
  install -m 644 "$backup"/{panel.mjs,index.html} "$app/"
  install -m 755 "$backup/hades" /usr/local/bin/hades
  mv "$home/web.json" "$backup/web.json"
  systemctl restart hades
  exit 1
}
trap restore ERR
install -m 644 settings.mjs runtime.sh index.html panel.mjs "$app/"
install -m 755 check-web "$app/"
install -m 755 hades /usr/local/bin/hades
systemctl restart hades
"$app/check-web"
trap - ERR
/usr/local/bin/hades access
if [[ -t 1 ]]; then "$app/node" "$app/settings.mjs" code; fi
echo 'Panel settings: sudo hades panel'
