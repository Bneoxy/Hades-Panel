# Disposable VPS only

Take a VM snapshot. Use a fresh Debian/Ubuntu host with systemd, TUN, IPv4, a single default route, /usr/bin/node 24+ and no conflicting firewall manager. No distro has passed staging yet. Avoid shared servers. Run sudo bash install.sh in the extracted folder. It modifies forwarding, installs packages and services, creates a CA and adds iptables rules. The primary pool is 10.8.0.0/24. Additional slots use 10.N.0.0/24. Open only chosen VPN ports in your provider firewall.

Access the loopback dashboard with ssh -L 8787:127.0.0.1:8787 user@server and open http://127.0.0.1:8787 locally. Keep the printed key private. Recover it as root from /var/lib/hades/admin. Do not distribute SSH access to customers. Public self-service requires separate HTTPS and security work.

Use sudo hades for the menu. Available commands are status, start, stop, restart, users, ports, logs, backup and version. Stopping Hades stops managed tunnels. Backup disconnects clients and writes a password-encrypted archive with a separate checksum in /root. No automated restore exists. Revert the VM snapshot on failure. The installer refuses an existing installation.
