# Hades Panel · 0.2.0-alpha

Single-host OpenVPN customer manager. Adapted from [Nyr/openvpn-install](https://github.com/Nyr/openvpn-install) under the MIT license. This release is for development and disposable staging only.

## Install on a fresh test VPS

Run this in an interactive SSH terminal on Debian or Ubuntu with Bash, curl, tar, systemd and TUN. Use root or a user with sudo access.

```bash
curl -fsSL https://raw.githubusercontent.com/Bneoxy/Hades-Panel/main/bootstrap.sh | bash
```

Hades detects your VPS IPv4 and suggests TCP 8787 for the panel. On a previous loopback-only installation, the same command offers a web upgrade. Take a snapshot first. It restarts Hades and interrupts VPN connections. See INSTALLATION.md and SECURITY.md before use.

## Panel access

Visit the printed https://PUBLIC-IP:PORT/ directly. Allow the chosen TCP port in host and provider firewalls, preferably only from trusted IPs. Compare the self-signed certificate SHA-256 fingerprint with sudo hades access before entering credentials. Stop on mismatch. Default login is admin / admin. Anyone who can reach the panel can use these credentials until you change them. Restrict the port to trusted IPs before installation or upgrade. Custom credentials are preserved. Customers use a blank username and their customer key.

Use sudo hades panel to change username (1), reset password (2), change HTTPS port (3), refresh access details (4), or re-detect IP and renew certificate (5). Saving settings restarts Hades and may interrupt VPN sessions. Change firewall rules separately.

## Run locally

Extract the ZIP. Open a terminal in the folder containing package.json. Install Node.js 24+ if needed. No npm dependencies are required.

```sh
node test.mjs
node smoke.mjs
node panel.mjs --demo
```

Open http://127.0.0.1:8787 and paste the admin key printed in your terminal. Keep the terminal open. Create a customer, save the one-time key and use it in a private window to check the customer view. Ctrl+C stops the preview. Local data stays in demo-data/. The demo never creates certificates or touches networking. Unknown status and empty traffic are expected.

## What you can try

Create a capped subscription with an expiry, add TCP 1194 next to UDP 1194, edit the allowance, suspend and enable the customer, renew, reset and inspect the activity log. Customers can see their usage and disconnect themselves. Download requires real OpenVPN provisioning.

Read INSTALLATION.md and SECURITY.md before any Linux trial. See DEVELOPMENT_STATUS.md for gaps.

## Inbounds

Use Inbounds to add TCP or UDP listeners, start or stop them, and remove secondary listeners. Select an enabled inbound in Customers before downloading a profile. Customer connection badges refresh every five seconds. Unknown means the listener has no recent monitoring data.
