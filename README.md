# Hades Panel · 0.11.3-alpha

Single-host OpenVPN customer manager. Adapted from [Nyr/openvpn-install](https://github.com/Nyr/openvpn-install) under the MIT license. This release is for development and disposable staging only.


**Need customer subscriptions accessible without first connecting to OpenVPN?** See the [Automatic subscription tunnel setup guide](SUBSCRIPTION_TUNNEL.md).

## Install on a fresh test VPS

Run this in an interactive SSH terminal on Debian or Ubuntu with Bash, curl, tar, systemd and TUN. Use root or a user with sudo access.

```bash
curl -fsSL https://raw.githubusercontent.com/Bneoxy/Hades-Panel/main/bootstrap.sh | bash
```

Hades detects your VPS IPv4 and suggests TCP 8787 for the panel. On a previous loopback-only installation, the same command offers a web upgrade. Take a snapshot first. It restarts Hades and interrupts VPN connections. See INSTALLATION.md and SECURITY.md before use.

## Panel access

Visit the printed https://PUBLIC-IP:PORT/ directly. Allow the chosen TCP port in host and provider firewalls, preferably only from trusted IPs. Compare the self-signed certificate SHA-256 fingerprint with sudo hades access before entering credentials. Stop on mismatch. Default login is admin / admin. Anyone who can reach the panel can use these credentials until you change them. Restrict the port to trusted IPs before installation or upgrade. Custom credentials are preserved. Customers open their private subscription link without logging in.

Use sudo hades panel to change username (1), reset password (2), change HTTPS port (3), refresh access details (4), or re-detect IP and renew certificate (5). Saving settings restarts Hades and may interrupt VPN sessions. Change firewall rules separately.

## Run locally

Extract the ZIP. Open a terminal in the folder containing package.json. Install Node.js 24+ if needed. No npm dependencies are required.

```sh
node test.mjs
node smoke.mjs
node panel.mjs --demo
```

Open http://127.0.0.1:8787 and paste the admin key printed in your terminal. Keep the terminal open. Create a customer, copy the subscription link and open it in a private window to check the customer view. Ctrl+C stops the preview. Local data stays in demo-data/. The demo never creates certificates or touches networking. Unknown status and empty traffic are expected.

## What you can try

Create a capped subscription with an expiry, add TCP 1194 next to UDP 1194, edit the allowance, suspend and enable the customer, renew, reset and inspect the activity log. Customers can see their usage on their subscription page. Download requires real OpenVPN provisioning.

Read INSTALLATION.md and SECURITY.md before any Linux trial. See DEVELOPMENT_STATUS.md for gaps.

## Inbounds

Use Inbounds to add TCP or UDP listeners, start or stop them, and remove secondary listeners. In Clients, choose one or more Allowed inbounds when creating or editing a client. Use the download selector in that client row for an enabled assigned profile. Older accounts keep access to all inbounds until assigned. Reassign clients before deleting their inbound. Customer connection badges refresh every five seconds. Unknown means the listener has no recent monitoring data.

## Customer subscriptions

Change the factory administrator password before you share any links. Anyone with administrator access can retrieve customer profiles. Use a stable HTTPS domain and port with trusted TLS before sending links. The initial IP certificate is self-signed. Use sudo hades ssl for trusted domain HTTPS. If using a reverse proxy, preserve the Authorization header, verify the upstream certificate and disable caching.

1. Open the panel at the public address you intend to keep. Under Customers choose Subscription link, then Copy link. The URL uses the configured HTTPS domain and port, or the current HTTPS host by default and a private fragment.
2. The recipient opens the page in a browser and downloads the latest enabled profile. No panel account is needed. A custom file replaces managed choices on that subscription page only. Choose Use Hades profiles to revert.
3. To move, use Clients > Backup & restore to export one unencrypted .hades file without prompts. Import on a new installation, verify the managed profiles and replace any custom files. Matching links or customer keys are skipped. The new server generates fresh managed certificates and uses its own endpoint. Repoint the original domain to the destination and preserve its HTTPS port. Test an existing URL before retiring the old server. An IP-only URL cannot follow an address change.
4. Customers download and re-import updated files manually. Previously downloaded files are independent of the link. Rotate link invalidates the URL only. Revoke old certificates on the original VPN as needed.

The portable backup includes plan limits, usage counters, disabled status, login hashes, link tokens, listener protocols, ports, running states, tunneled domains and assignments. It excludes custom uploads, private keys, administrator settings and daily history. It is separate from the full terminal backup. Store this file privately because it includes live subscription tokens. Older encrypted files still require their original password on import. Imported accounts use managed profiles until replaced. Retry interrupted imports using the same backup.

## Subscription access through your tunnel

Use a distinct TCP port per Hades server on your shared public entry server. Only the
customer subscription page, profile download API, public installers and health
endpoint are served on this listener; admin login stays on the existing panel port.
Subscription bearer tokens, users, quota counters and inbound assignments are unchanged.

On the Hades VPS:

```bash
sudo hades subscription status
sudo hades subscription enable 8788 auto
```

Auto detects a single enabled inbound's configured tunnel domain/IP, or the original
profile endpoint if different from the panel address. If ambiguous, give an explicit
hostname or IPv4 instead of `auto`. The selection is saved; repeat the command if it
changes. A fourth argument after the host selects a different local port.

HTTPS is mandatory. The chosen address must have a trusted certificate matching its
hostname or IP. Hades uses the panel certificate if it matches and verifies against
the VPS trust store, or reads `fullchain.pem` and `privkey.pem` under
`/etc/letsencrypt/live/hades-subscription-HOST/`. Provision a valid certificate there
before enabling (e.g. ACME DNS validation for a DNS hostname). Do not share links
with browser certificate warnings. A bare IPv4 requires a trusted IP certificate.
For external certificate renewal signal Hades with `sudo systemctl kill --kill-who=main --signal=HUP hades`
(or restart Hades if the listener was unavailable on startup).

On the entry server, add TCP `8788=127.0.0.1:8788` to the **existing** tunnel for this
Hades VPS, preserving its VPN ports. Hades detects the endpoint and serves the local
subscription listener, but cannot administer the remote server without authorization;
it does not modify BackPack, Backhaul or FRP configs. Use another unique public port
for each additional VPS. If using a hostname, its DNS must point to the entry server.
Confirm `https://HOST:8788/health` returns `{"ok":true,"subscription":true}` from a customer's
network without VPN. Recopy customer links in the panel: only their origin changes;
the token stays the same. Previously shared direct links still work if reachable.
Disable with `sudo hades subscription disable`. Enabling/disabling restarts Hades.

## Automatic managed-file recovery

On startup and inbound changes, Hades reconciles a valid manually changed DNS list
with the database if the remaining OpenVPN configuration is recognized. Nyr Repair
uses the same check. Unknown custom directives, port changes outside Hades and
unrecognized config files are not overwritten automatically.

At authenticated profile download, Hades verifies the active CA, certificate identity,
key, current CRL and TLS-crypt material. A missing download bundle is reconstructed
from existing valid files. A customer with no PKI record or key material can receive
a new certificate under the existing CA. No account/link/usage changes are made.
Missing or mismatched CA/server keys, revoked or incomplete recorded identities
require administrator recovery from backup; Hades never silently rebuilds the CA or
reissues revoked identities. If a replacement client certificate is generated,
download and re-import that customer's profile. Logs and audit identify recovery results.

## Dashboard, clients and tunneled domains

Use /dashboard for server health and /clients for customer administration. Share the private subscription URL for each client.

Open Inbounds and choose Add inbound or Edit. Enter a bare hostname such as vpn.example.com or IPv4 address under Tunneled domain or IP. Clear it to use the original VPN address. Each listener uses its own hostname for future managed downloads by every client. Custom uploads are unchanged. Subscription routing is configured separately as described below. Configure DNS and VPN tunneling separately. The previous global default migrates to existing inbounds once. Previous per-customer overrides no longer apply.

In Clients, choose Add or Edit to set Max simultaneous connections. New clients and older accounts without a limit start at 1. Set 0 for unlimited, subject to server capacity. All active TCP and UDP sessions for that client count together. Lowering a limit blocks new sessions until the count drops below it. Use Disconnect to end existing sessions immediately. These settings apply to managed VPN connections only.

Import restores inbounds before generating managed profiles. Matching protocol and port pairs reuse the destination listener and apply the archived enabled state. Uncheck Restore tunneled domains to use the destination VPN address instead. Other destination listeners remain unchanged. Review ports and firewall rules, especially before restoring to an occupied host. The operation is incremental. Resolve conflicts and retry if interrupted. Older client-only archives use the current server inbounds.

In Clients, use Edit or Remove in the Actions column. Under Inbounds, Edit can change the protocol, port and tunneled domain for Primary or any other listener. Allow the new port in your provider firewall first. Port and protocol changes restart the affected running listener. Clients should download updated managed profiles from the same subscription links and import them again.

Choose DNS in Add or Edit inbound. Default VPS DNS is selected for new listeners. Choose Cloudflare, Google, Quad9, OpenDNS, Gcore, AdGuard DNS or one or two comma-separated IPv4 addresses. Changes restart the affected running listener. OpenVPN pushes DNS on connection, so existing profiles can reconnect. Client DNS support depends on the device. Backups preserve each DNS choice.

Default VPS DNS reads up to two upstream IPv4 resolvers at save time, with systemd-resolved fallback. Fresh installations fall back to Cloudflare if detection fails. Explicit VPS DNS selection reports a missing resolver. Upgrades keep saved DNS choices. Check private resolvers are reachable by clients. Saving again refreshes the addresses. Backups restore this choice using the destination VPS.

While connected, use ssh USER@10.8.0.1 for Primary or 10.SLOT.0.1 for another inbound. All VPN clients can reach normal host filtering for TCP 22 and the configured HTTPS panel port. Restrict access with your host firewall and change default credentials before sharing profiles. Use the original panel hostname for TLS.

## Domain and SSL

Point a DNS-only A record at the VPS. Remove incorrect AAAA records. Keep TCP 80 reachable and free for standalone validation. Allow the chosen panel port. Run sudo hades ssl and enter your hostname once. Submitting accepts the Let's Encrypt subscriber agreement. New Certbot accounts use no contact email. Press Enter without a hostname to cancel. Hades keeps the panel port and enables certbot.timer. Renewal reloads the HTTPS certificate via a deploy hook. Test renewal with sudo certbot renew --cert-name hades-panel.example.org --dry-run using your hostname. Option 5 in sudo hades panel restores self-signed IP access. Switching domains leaves old Certbot certificates managed separately. Recopy subscription links after changes to the host or port.

## Connection addresses

Clients > IPs shows current OpenVPN source addresses and up to 100 recent IP and inbound pairs per client, with the most recent connection time. Relays and NAT can hide individual devices. Hades hides entries after seven days and prunes hourly or on startup. Client removal clears that history. Portable backups exclude it. Full server snapshots include the database. Inform users of collection and retention. External replacement profiles cannot report activity here.

## Optional IP lock

Clients > IPs lets an administrator choose a current or recent source IPv4, type one, or unlock. The lock applies to every managed inbound for that account. Existing sessions from other addresses are targeted for disconnect. Clients can still open their private subscription page. A changed public IP can lock out a legitimate client. NAT and relay users may share an IP. Portable backups include configured locks but exclude historical IPs.

Activity log > VPN connection log shows the most recent connection and IP rejection for each client, source and endpoint over seven days, up to 100 rows. This does not track websites or search queries.

## OpenVPN settings

Hades uses Nyr-style TCP or UDP, verb 3, UDP exit notifications, local IPv4 binding and source NAT from the default route. Without an IPv4 source it falls back to wildcard binding and masquerading. When a global IPv6 source route exists, Hades enables IPv6 forwarding, IPv6 source NAT and one routed tunnel prefix per inbound. Hades retains its named interfaces, management socket, access hooks, host filtering and duplicate-cn for connection limits. OpenVPN pool persistence is incompatible with duplicate-cn. Client certificates retain stable internal IDs. Test both address families on staging before deployment.

TCP is the default for new installs and listeners. Existing inbound protocols remain unchanged. Run sudo hades diagnose for read-only forwarding, routing, pushed DNS and NAT checks.

## Inbound performance and Backhaul

In Inbounds > Edit, Listen on defaults to the VPS route address for new listeners. All interfaces allows local Backhaul forwarding and also accepts connections on other addresses. Review the firewall. The first upgrade preserves existing managed files without a local directive as All interfaces. The outbound NAT address is independent. Portable backups include both options.

Performance defaults to Standard. TCP Low latency enables tcp-nodelay on the server and pushes it to compatible clients. UDP Fast I/O enables fast-io. UDP Smaller TCP segments applies mssfix 1360 on the server for TCP transfers inside a UDP tunnel. Try one mode at a time and compare ping under load, throughput and loss on the same connection. Changing modes restarts the running inbound. Switch back to Standard if results worsen. No client file changes are required when the protocol and endpoint stay the same.

## Automatic subscription relay through BackPack (0.11.3-alpha)

For a complete step-by-step installation, Cloudflare DNS setup, and troubleshooting, see [SUBSCRIPTION_TUNNEL.md](SUBSCRIPTION_TUNNEL.md).

Set this up **once on the Iran gateway**, not on each Kharej VPS. The gateway must
have BackPack, Python 3.11+, nginx, curl, iproute2 and OpenSSL. Use a DNS-only
hostname resolving publicly to the gateway and a browser-trusted HTTPS certificate.
The following example discovers existing and future tunnel names starting with
`server-xdi`. Substitute your gateway hostname, not a Kharej panel hostname.

```bash
# Iran gateway, as root (nginx and certbot must already be installed)
bash <(curl -fsSL https://raw.githubusercontent.com/Bneoxy/Hades-Panel/main/relay-install.sh) gateway.example.org --prefix server-xdi --issue
```

`--issue` accepts the ACME subscriber agreement and requests a standalone
Let's Encrypt certificate (TCP 80 must be free and reachable, DNS must be correct).
If you already have a trusted certificate, omit `--issue` and use
`--cert /absolute/fullchain.pem --key /absolute/privkey.pem`. By default the
installer looks in /etc/letsencrypt/live/HOST/. An IPv4 literal requires an
existing trusted IP-address certificate. No self-signed public fallback is used.
The same shared gateway hostname works for every Kharej; Hades does not need
individual public certificates or direct SSH access to the gateway.

On each Kharej VPS, upgrade Hades using the normal bootstrap command at the top
of this README. No per-server subscription command, token copy or forwarding
port input is required. Once an authenticated relay is verified, Hades generates
new subscription links using the gateway's HTTPS address and an assigned port.

- `--prefix server-xdi` matches existing and future tunnels by name; repeat it
  or use `--tunnel NAME` for an exact name. Use `--all` only if all BackPack
  reverse TCP tunnels on the gateway are intended for this discovery.
- Enable the public **TCP 28000–28999** range in the Iran gateway's provider and
  host firewall. The manager selects unused ports and retains assignments in
  /var/lib/hades-relay/allocations.json. Do not expose TCP 30000–30999, which
  are loopback-only BackPack mappings. Kharej TCP 18787 is loopback-only and
  reserved for this listener. Existing VPN ports and admin panel addresses
  are unchanged. Adding a mapping can reconnect that selected tunnel once.
- A separate nginx service serves subscription pages, authenticated profile
  downloads and cached client installers; admin endpoints are blocked.
  The gateway verifies the backend via a challenge using the existing
  BackPack secret, then pins its TLS certificate. It never needs a Hades
  administrator password. TLS certificates and token material are not printed.
- Automatic link creation waits for a verified lease if a BackPack client
  is configured. A previously configured manual subscription endpoint takes
  precedence; disable only that manual setting with `sudo hades subscription disable`
  to use automatic mode. Copy new links from the panel; old tokens are preserved
  but previously shared direct URLs do not change automatically.
- Gateway status: `journalctl -u hades-relay-sync.service -n 40 --no-pager`.
  Kharej status: `sudo hades subscription status`. Before sharing, open the
  generated link and verify a profile download on a client without the VPN.
  Local health verification cannot prove reachability from customer ISPs.
- The manager only changes recognized TCP-only reverse BackPack configurations
  with no PROXY header. It validates the modified file before replacing it and
  keeps root-only backups. Keep the allocation database and the TLS state in
  your gateway backups. If you stop the automation, disable the timer and proxy
  services; remove only the added loopback mappings after reviewing the backups.
- Renew the gateway's trusted certificate using your normal ACME renewal
  workflow; the manager detects certificate changes. Keep the gateway hostname
  stable. Testing on a disposable Linux gateway is recommended before production.
