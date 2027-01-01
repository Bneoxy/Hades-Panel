#!/bin/bash
# Based on Nyr/openvpn-install, Copyright (c) 2013 Nyr, MIT. See LICENSE.txt.
set -euo pipefail
cd "$(dirname "$0")"
base=$PWD
[[ $EUID == 0 && -f /etc/debian_version && -c /dev/net/tun && -d /run/systemd/system ]] || { echo "Requires root, Debian/Ubuntu, TUN and systemd"; exit 1; }
[[ ! -e /var/lib/hades && ! -e /opt/hades && ! -e /usr/local/bin/hades && ! -e /etc/openvpn/server/easy-rsa ]] || { echo "Existing installation detected"; exit 1; }
if compgen -G '/etc/openvpn/server/*.conf' >/dev/null; then echo 'Use a fresh VPS'; exit 1; fi
source "$base/runtime.sh"
echo 'Default panel login is admin / admin. Restrict panel traffic to trusted IPs before installation.'
choose_endpoint
panel_ip=$(detect_ipv4) || { echo 'Public IP unavailable'; exit 1; }
read -rp 'Panel HTTPS port [8787]: ' web_port
web_port=${web_port:-8787}
[[ $web_port =~ ^[1-9][0-9]{3,4}$ && $web_port -ge 1024 && $web_port -le 65535 ]]
read -rp 'VPN port [1194]: ' port
port=${port:-1194}
[[ $port =~ ^[1-9][0-9]{0,4}$ && $port -le 65535 && $port != "$web_port" ]]
apt-get update
apt-get install -y --no-install-recommends openvpn curl openssl ca-certificates iptables python3 iproute2
[[ -z $(ss -Hln"${proto:0:1}" "sport = :$port") && -z $(ss -Hlnt "sport = :$web_port") ]] || { echo 'Port busy'; exit 1; }
[[ -z $(ip -4 route show match 10.8.0.0/24 | grep -v '^default') && -z $(ip -4 route show root 10.8.0.0/24) ]] || { echo "Subnet conflict"; exit 1; }
stage=$(mktemp -d /opt/.hades-XXXXXXXX)
trap 'rm -rf -- "$stage"' EXIT
prepare_node "$stage"
archive=$stage/easyrsa.tgz
curl -fsSL https://github.com/OpenVPN/easy-rsa/releases/download/v3.2.7/EasyRSA-3.2.7.tgz -o "$archive"
echo "308743bc9fe871b902d47dbe98d749daff3a05b27531684f02625ce7208d4598  $archive" | sha256sum -c -
install -d -m 700 /etc/openvpn/server/easy-rsa /var/lib/hades
tar xzf "$archive" -C /etc/openvpn/server/easy-rsa --strip-components 1 --no-same-owner
cd /etc/openvpn/server/easy-rsa
source "$base/pki.sh"
cd ..
cat >client-common.txt <<EOF
client
dev tun
proto $proto
remote $host $port
resolv-retry infinite
nobind
persist-key
persist-tun
remote-cert-tls server
auth SHA512
ignore-unknown-option block-outside-dns
verb 3
EOF
useradd --system --no-create-home --shell /usr/sbin/nologin hadesweb
install -d -m 755 /opt/hades
if [[ $node_binary == /usr/bin/node ]]; then
  ln -s /usr/bin/node /opt/hades/node
else
  install -m 755 "$node_binary" /opt/hades/node
fi
install -m 755 "$base"/{firewall,hook,check-web} /opt/hades/
install -m 644 "$base"/{panel.mjs,subscriptions.mjs,subscription-edge.mjs,certificates.mjs,relay-auth.mjs,relay-manager.py,instances.mjs,index.html,vpn.jpg,settings.mjs,runtime.sh} /opt/hades/
install -m 755 "$base/hades" /usr/local/bin/hades
/opt/hades/node /opt/hades/settings.mjs init "$panel_ip" "$web_port"
echo 'net.ipv4.ip_forward=1' >/etc/sysctl.d/90-hades.conf
sysctl -p /etc/sysctl.d/90-hades.conf
cat >/etc/systemd/system/hades.service <<'EOF'
[Unit]
Wants=network-online.target
After=network-online.target
[Service]
WorkingDirectory=/opt/hades
RuntimeDirectory=hades
RuntimeDirectoryPreserve=yes
ExecStart=/opt/hades/node panel.mjs
Restart=always
RestartSec=3
[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now hades
/opt/hades/check-web
systemctl is-active hades openvpn-server@hades8
echo 'Hades Panel installed successfully.'
/usr/local/bin/hades access
echo 'Management menu: sudo hades    Panel settings: sudo hades panel'
