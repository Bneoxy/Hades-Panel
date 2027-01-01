#!/bin/bash
# One-time Iran gateway setup. No Hades/OpenVPN installation required.
set -euo pipefail
umask 077
[[ $EUID = 0 ]] || { echo 'Run as root on the Iran gateway'; exit 1; }
usage(){ echo 'Usage: bash relay-install.sh HOST --all [--issue | --cert FILE --key FILE]'; echo '       bash relay-install.sh HOST --tunnel NAME [--tunnel NAME ...] [--issue | --cert FILE --key FILE]'; echo '       bash relay-install.sh HOST --prefix PREFIX [--issue | --cert FILE --key FILE]'; exit 1; }
[[ $# -ge 2 ]] || usage
host=$1; shift
all=false; issue=false; cert=''; key=''; names=(); prefixes=()
while (($#)); do
 case "$1" in
  --all) all=true; shift;;
  --tunnel) [[ $# -ge 2 ]] || usage; names+=("$2"); shift 2;;
  --prefix) [[ $# -ge 2 ]] || usage; prefixes+=("$2"); shift 2;;
  --issue) issue=true; shift;;
  --cert) [[ $# -ge 2 ]] || usage; cert=$2; shift 2;;
  --key) [[ $# -ge 2 ]] || usage; key=$2; shift 2;;
  *) usage;;
 esac
done
[[ $all == true || ${#names[@]} -gt 0 || ${#prefixes[@]} -gt 0 ]] || usage
command -v backpack >/dev/null || { echo 'Install BackPack on this gateway first'; exit 1; }
python3 -c 'import tomllib' || { echo 'Python 3.11+ required'; exit 1; }
for cmd in nginx openssl curl ss systemctl; do
 command -v "$cmd" >/dev/null || { echo "Missing $cmd. Install nginx, curl, openssl and iproute2 first."; exit 1; }
done
python3 - "$host" "${names[@]}" "${prefixes[@]}" <<'PY'
import re,sys,ipaddress
h=sys.argv[1]
try: assert str(ipaddress.IPv4Address(h)) == h
except ValueError:
 assert re.fullmatch(r'(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?', h)
assert all(re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_-]{0,62}', n) for n in sys.argv[2:])
PY
if [[ $issue == true ]]; then
 [[ -z $cert && -z $key ]] || usage
 # Explicit --issue grants permission to agree to the ACME subscriber terms.
 command -v certbot >/dev/null || { echo 'Install certbot first'; exit 1; }
 [[ $host =~ [a-z] ]] || { echo 'Use a DNS hostname with --issue, or supply an existing trusted IP certificate'; exit 1; }
 certbot certonly --standalone --non-interactive --agree-tos --register-unsafely-without-email --keep-until-expiring --cert-name "hades-relay-$host" -d "$host"
 cert="/etc/letsencrypt/live/hades-relay-$host/fullchain.pem"
 key="/etc/letsencrypt/live/hades-relay-$host/privkey.pem"
fi
cert=${cert:-/etc/letsencrypt/live/$host/fullchain.pem}
key=${key:-/etc/letsencrypt/live/$host/privkey.pem}
[[ -f $cert && -f $key ]] || { echo 'A browser-trusted certificate is required for the gateway hostname. Use --issue or --cert and --key.'; exit 1; }
[[ $cert =~ ^/[a-zA-Z0-9_./-]+$ && $key =~ ^/[a-zA-Z0-9_./-]+$ ]] || usage
if [[ $host =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; then match=(-verify_ip "$host"); else match=(-verify_hostname "$host"); fi
openssl verify -purpose sslserver "${match[@]}" -untrusted "$cert" "$cert"
[[ $(openssl x509 -in "$cert" -pubkey -noout) == "$(openssl pkey -in "$key" -pubout)" ]] || { echo 'Certificate and key mismatch'; exit 1; }
install -d -m 700 /etc/hades-relay /var/lib/hades-relay /opt/hades-relay
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
base=$(dirname "${BASH_SOURCE[0]}")
if [[ -f $base/relay-manager.py ]]; then cp "$base/relay-manager.py" "$tmp"; else
 curl -fsSL https://raw.githubusercontent.com/Bneoxy/Hades-Panel/main/relay-manager.py -o "$tmp"
fi
python3 -c 'import ast,sys; ast.parse(open(sys.argv[1]).read())' "$tmp"
install -m 644 "$tmp" /opt/hades-relay/relay-manager.py
# Do not replace a live gateway hostname: existing customer links must remain stable.
python3 - "$host" "$cert" "$key" "$all" "${names[@]}" -- "${prefixes[@]}" <<'PY'
import json,sys,os
from pathlib import Path
p=Path('/etc/hades-relay/config.json')
host,cert,key,all_,*args=sys.argv[1:]
separator=args.index("--")
names,prefixes=args[:separator],args[separator+1:]
if p.exists() and json.loads(p.read_text())['host']!=host:
 raise SystemExit('Existing gateway hostname differs. Preserve existing customer links.')
temp=p.with_suffix('.new')
temp.write_text(json.dumps(dict(host=host,cert=cert,key=key,all=all_=='true',tunnels=names,prefixes=prefixes)))
os.chmod(temp,0o600);os.replace(temp,p)
PY
test -e /etc/hades-relay/routes.conf || touch /etc/hades-relay/routes.conf
cat > /etc/hades-relay/nginx.conf <<'EOF'
user www-data;
worker_processes 1;
pid /run/hades-relay-nginx.pid;
error_log /var/log/hades-relay-nginx.log warn;
events { worker_connections 512; }
http {
    access_log off;
    server_tokens off;
    include /etc/hades-relay/routes.conf;
}
EOF
nginx -t -c /etc/hades-relay/nginx.conf
cat > /etc/systemd/system/hades-relay-proxy.service <<'EOF'
[Unit]
Description=Hades subscription-only HTTPS gateway
After=network-online.target
Wants=network-online.target
[Service]
Type=simple
ExecStart=/usr/sbin/nginx -c /etc/hades-relay/nginx.conf -g "daemon off;"
ExecReload=/usr/sbin/nginx -c /etc/hades-relay/nginx.conf -s reload
Restart=on-failure
RestartSec=3
[Install]
WantedBy=multi-user.target
EOF
cat > /etc/systemd/system/hades-relay-sync.service <<'EOF'
[Unit]
Description=Discover and verify Hades BackPack subscription routes
After=network-online.target hades-relay-proxy.service
Wants=network-online.target hades-relay-proxy.service
[Service]
Type=oneshot
ExecStart=/usr/bin/python3 /opt/hades-relay/relay-manager.py sync
TimeoutStartSec=10min
UMask=0077
EOF
cat > /etc/systemd/system/hades-relay-sync.timer <<'EOF'
[Unit]
Description=Refresh Hades automatic subscription tunnels
[Timer]
OnBootSec=15s
OnUnitInactiveSec=20s
Unit=hades-relay-sync.service
[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable --now hades-relay-proxy.service hades-relay-sync.timer
systemctl start --no-block hades-relay-sync.service
echo 'Automatic relay installed. TCP 28000-28999 must be reachable by customers (host and provider firewall).'
echo 'The manager adds loopback-only BackPack mappings on TCP 30000-30999; those ports must not be public.'
echo 'Selected tunnels may reconnect once. Status: journalctl -u hades-relay-sync.service -n 40 --no-pager'
