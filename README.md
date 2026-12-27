# Hades Panel · 0.1.0-alpha

Single-host OpenVPN customer manager. Adapted from [Nyr/openvpn-install](https://github.com/Nyr/openvpn-install) under the MIT license. This release is for development and disposable staging only.

## Install on a fresh test VPS

Run this in an interactive SSH terminal on Debian or Ubuntu with Bash, curl, tar, systemd and TUN. Use root or a user with sudo access.

```bash
curl -fsSL https://raw.githubusercontent.com/Bneoxy/Hades-Panel/main/bootstrap.sh | bash
```

Hades detects the public IPv4 automatically. Press Enter twice for UDP 1194. Type h at the protocol prompt to replace the detected address with a hostname or another IP. Allow the chosen VPN port in your provider firewall. Save the admin key printed after startup. Run `sudo hades` for the management menu.

The command downloads the current main branch and runs the installer with root privileges. It modifies networking and firewall rules. Take a VM snapshot first. [Review the bootstrap](bootstrap.sh) and [installation details](INSTALLATION.md) before running. Live Linux installation is still unverified.

## Panel access

Run `sudo hades` for the main menu, `sudo hades panel` for panel settings or `sudo hades access` for a printable connection summary. Installation prints the admin key once in an interactive terminal. Later visits show the URL, listener, SSH command and VPN endpoint. Choose 1 inside Panel to reveal the key or 2 to rotate it. Rotation restarts Hades and may interrupt VPN connections.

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
