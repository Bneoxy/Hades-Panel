# Disposable VPS only

Take a VM snapshot. Use a fresh Debian/Ubuntu host with systemd, TUN, IPv4, a single default route, curl and tar and no conflicting firewall manager. No distro has passed staging yet. Avoid shared servers. Use the one-line command in README.md or run sudo bash install.sh in the extracted folder. It modifies forwarding, installs packages and services, creates a CA and adds iptables rules. The primary pool is 10.8.0.0/24. Additional slots use 10.N.0.0/24. Open only chosen VPN ports in your provider firewall.

Visit the printed https://PUBLIC-IP:PORT/ directly. Allow the chosen TCP port in host and provider firewalls, preferably only from trusted IPs. Compare the self-signed certificate SHA-256 fingerprint with sudo hades access before entering credentials. Stop on mismatch. Use admin / admin plus the private setup code printed in the terminal. Leave the new password blank to keep using the private code at every login. Set an optional 8 to 128 character password to retire the code. Customers use a blank username and their customer key.

Use sudo hades panel to change username (1), reset password (2), change HTTPS port (3), show default login code (4), or re-detect IP and renew certificate (5). Saving settings restarts Hades and may interrupt VPN sessions. Password reset completes setup. Change firewall rules separately.

Use sudo hades for the menu. Available commands are status, start, stop, restart, users, ports, logs, backup and version. Stopping Hades stops managed tunnels. Backup disconnects clients and writes a password-encrypted archive with a separate checksum in /root. No automated restore exists. Revert the VM snapshot on failure. The installer refuses an existing installation.


The bootstrap fetches a GitHub source archive without Git and reconnects stdin to the terminal. The installer uses a compatible /usr/bin/node if present. Otherwise on amd64 and arm64 it downloads the latest Node 24 binary from nodejs.org, verifies its published SHA-256 and installs /opt/hades/node. This private runtime requires manual security updates. Other architectures require a preinstalled compatible Node 24+ binary. No external apt repository is added.


Hades checks the default IPv4 route first. If the source is private or unavailable, it queries api.ipify.org and then checkip.amazonaws.com over HTTPS. Failed detection prompts for manual entry. On NAT networks the outgoing IP may differ from the inbound address. Type h at the protocol prompt to override it.


The bootstrap offers upgrade-web.sh for previous installations with /opt/hades/node. It saves the previous web files under /var/lib/hades, keeps the database and VPN certificates, and attempts rollback if the HTTPS startup check fails. The previous admin key does not grant access after upgrade.
