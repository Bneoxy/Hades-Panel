#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
app=/opt/hades
home=/var/lib/hades
[[ $EUID == 0 && -x $app/node && -f $home/db && -f /usr/local/bin/hades ]] || { echo 'Existing Hades installation required'; exit 1; }
existing=no
if [[ -f $home/web.json ]]; then
  existing=yes
  echo 'Updating HTTPS panel files. Credentials and port will be preserved.'
else
  source ./runtime.sh
  ip=$(detect_ipv4) || { echo 'Public IP detection failed'; exit 1; }
  echo "Enabling direct HTTPS access for $ip."
  read -rp 'Panel TCP port [8787]: ' port
  port=${port:-8787}
fi
echo 'The private code requirement will be removed. Without a custom password, anyone who can reach the panel can try admin / admin. Restrict access before proceeding.'
echo 'This restarts Hades and interrupts VPN sessions.'
read -rp 'Upgrade existing installation [y/N]? ' answer
case ${answer,,} in yes|y) ;; *) exit 0;; esac
backup=$(mktemp -d "$home/previous.XXXXXXXX")
if [[ -f $app/vpn.jpg ]]; then cp "$app/vpn.jpg" "$backup/"; fi
if [[ -f $app/subscriptions.mjs ]]; then cp "$app/subscriptions.mjs" "$backup/"; fi
for module in certificates.mjs subscription-edge.mjs relay-auth.mjs relay-manager.py; do
  if [[ -f $app/$module ]]; then cp "$app/$module" "$backup/"; fi
done
cp "$app"/{firewall,hook,panel.mjs,instances.mjs,index.html} /usr/local/bin/hades "$backup/"
"$app/node" --check panel.mjs
"$app/node" --check settings.mjs
if [[ $existing == yes ]]; then
  cp "$app"/{settings.mjs,runtime.sh,check-web} "$backup/"
else
  "$app/node" settings.mjs init "$ip" "$port"
fi
restore() {
  trap - ERR
  echo 'Restoring previous panel files' >&2
  if [[ -f $backup/vpn.jpg ]]; then install -m 644 "$backup/vpn.jpg" "$app/"; fi
  if [[ -f $backup/subscriptions.mjs ]]; then install -m 644 "$backup/subscriptions.mjs" "$app/"; fi
  for module in certificates.mjs subscription-edge.mjs relay-auth.mjs relay-manager.py; do
    if [[ -f $backup/$module ]]; then install -m 644 "$backup/$module" "$app/"; else rm -f "$app/$module"; fi
  done
  install -m 644 "$backup"/{panel.mjs,instances.mjs,index.html} "$app/"
  install -m 755 "$backup/firewall" "$backup/hook" "$app/"
  install -m 755 "$backup/hades" /usr/local/bin/hades
  if [[ $existing == yes ]]; then
    cp "$backup"/{settings.mjs,runtime.sh,check-web} "$app/"
  else
    mv "$home/web.json" "$backup/web.json"
  fi
  for f in "$backup"/hades*.conf; do
    if [[ -f $f ]]; then cp -p "$f" /etc/openvpn/server/; fi
  done
  systemctl restart hades
  exit 1
}
for f in /etc/openvpn/server/hades*.conf; do
  if [[ -f $f ]]; then cp -p "$f" "$backup/"; fi
done
# Check the listeners that were running before the upgrade.
mapfile -t active_units < <(systemctl list-units 'openvpn-server@hades*.service' --state=active --no-legend --plain --no-pager | awk '$1 ~ /^openvpn-server@hades[0-9]+\.service$/ {print $1}')
check_listeners(){
  local unit
  for unit in "${active_units[@]}"; do
    systemctl is-active --quiet "$unit" || { echo "Failed to restart $unit" >&2; return 1; }
  done
}
trap restore ERR
install -m 644 settings.mjs runtime.sh index.html vpn.jpg instances.mjs subscriptions.mjs subscription-edge.mjs certificates.mjs relay-auth.mjs relay-manager.py panel.mjs "$app/"
install -m 755 firewall hook check-web "$app/"
install -m 755 hades /usr/local/bin/hades
systemctl restart hades
"$app/check-web"
check_listeners
trap - ERR
/usr/local/bin/hades access
echo 'Panel settings: sudo hades panel'
