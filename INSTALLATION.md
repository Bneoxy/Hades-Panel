# Disposable VPS only

Take a VM snapshot. Use a fresh Debian/Ubuntu host with systemd, TUN, IPv4, a single default route, curl and tar and no conflicting firewall manager. No distro has passed staging yet. Avoid shared servers. Use the one-line command in README.md or run sudo bash install.sh in the extracted folder. It modifies forwarding, installs packages and services, creates a CA and adds iptables rules. The primary pool is 10.8.0.0/24. Additional slots use 10.N.0.0/24. Open only chosen VPN ports in your provider firewall.

Access the loopback dashboard with ssh -L 8787:127.0.0.1:8787 user@server and open http://127.0.0.1:8787 locally. Keep the printed key private. Recover it as root from /var/lib/hades/admin. Do not distribute SSH access to customers. Public self-service requires separate HTTPS and security work.

Use sudo hades for the menu. Available commands are status, start, stop, restart, users, ports, logs, backup and version. Stopping Hades stops managed tunnels. Backup disconnects clients and writes a password-encrypted archive with a separate checksum in /root. No automated restore exists. Revert the VM snapshot on failure. The installer refuses an existing installation.


The bootstrap fetches a GitHub source archive without Git and reconnects stdin to the terminal. The installer uses a compatible /usr/bin/node if present. Otherwise on amd64 and arm64 it downloads the latest Node 24 binary from nodejs.org, verifies its published SHA-256 and installs /opt/hades/node. This private runtime requires manual security updates. Other architectures require a preinstalled compatible Node 24+ binary. No external apt repository is added.


Hades checks the default IPv4 route first. If the source is private or unavailable, it queries api.ipify.org and then checkip.amazonaws.com over HTTPS. Failed detection prompts for manual entry. On NAT networks the outgoing IP may differ from the inbound address. Type h at the protocol prompt to override it.


Panel access is shown at startup and in the terminal menu. The SSH command assumes the VPN hostname is also the SSH host. Use your normal SSH address, port and username when different. The panel remains loopback-only. Existing installations can replace just /usr/local/bin/hades with the current hades script, mode 755, without reinstalling.
