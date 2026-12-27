# Hades Panel · 0.1.0-alpha

Single-host OpenVPN customer manager. Adapted from [Nyr/openvpn-install](https://github.com/Nyr/openvpn-install) under the MIT license. This release is for development and disposable staging only.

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
