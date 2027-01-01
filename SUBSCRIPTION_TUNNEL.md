# How to tunnel Hades subscription links with BackPack

**Hades v0.11.3-alpha or newer.** Follow this guide when Hades and OpenVPN run on
Kharej (origin) VPSs and an Iran gateway already exposes their VPN ports using
BackPack. Customers can then open their private subscription page and download
profiles or cached client installers from the gateway without first connecting
to the VPN whose profile they need.

One gateway, one public domain, and one trusted gateway certificate serve
multiple Hades installations. Each eligible tunnel gets its own subscription
port automatically.

## 1. Understand the layout

```text
Customer browser (VPN disconnected)
  |
  | HTTPS: subscriptions.example.com:28000 (example)
  v
Iran gateway — Hades subscription-only Nginx
  |
  | HTTPS through a loopback-only BackPack mapping
  v
Existing BackPack reverse tunnel (e.g. xDiRvs)
  |
  v
Kharej VPS — Hades subscription listener at 127.0.0.1:18787
```

With a second Kharej VPS, the gateway might allocate public port 28001 and
a different loopback mapping. The actual ports are selected automatically;
existing VPN ports, Hades admin panel addresses, account IDs, subscriptions,
and accounting are preserved. Previously shared direct URLs do not change
automatically: copy the new tunneled subscription links from the panel.

The gateway terminates public TLS and is a trusted part of your deployment.
Do not use the customer relay to expose Hades administrator access.
Read [SECURITY.md](SECURITY.md) before deployment.

## 2. Prerequisites

- Root SSH access to the Iran gateway and each Kharej VPS. Keep a working
  management connection and take backups before upgrades.
- Debian or Ubuntu with Python 3.11+ on both sides, and compatible BackPack
  versions. Existing BackPack reverse tunnel(s) should be connected and use
  TCP-only forwarded ports without PROXY protocol. This includes xDiRvs, in
  which TCP services are carried inside the ICMP transport.
- A public DNS hostname that you control, pointing directly to the Iran
  gateway. This guide uses `subscriptions.example.com` and the documentation
  address `203.0.113.10`. **Replace both with your own values.**
- For standalone Let's Encrypt issuance, inbound TCP 80 must be reachable and
  available on the gateway during validation and renewal. The gateway also
  needs outbound access to the CA and GitHub for installation.
- Permit public TCP 28000–28999 at the gateway's provider and host firewalls
  for automatic allocations. You may instead allow each assigned port
  individually, but must update the firewall for every new allocation.
- Keep TCP 30000–30999 on the gateway and TCP 18787 on Kharej private.
  The relay uses them as loopback-only listeners. Do not expose them publicly.

This feature does not create the VPN tunnel itself. First set up each reverse
BackPack tunnel and verify that it carries the desired VPN inbound ports.
If you already have working tunnels, keep them.

## 3. Create a DNS-only hostname

Use a dedicated subscription subdomain rather than changing the domain
already in use by your VPN or admin panel.

### Cloudflare

1. Open the [Cloudflare dashboard](https://dash.cloudflare.com/).
2. Select your domain and go to **DNS → Records → Add record**.
3. Enter the following example values and replace the IP with your Iran
   gateway IP:

   | Field | Value |
   | --- | --- |
   | Type | A |
   | Name | subscriptions |
   | IPv4 address | 203.0.113.10 (replace) |
   | Proxy status | **DNS only (gray cloud)** |
   | TTL | Auto |

4. Save the record. Do not create an AAAA record unless the relay hostname
   is correctly reachable over IPv6; the current relay listens on IPv4.

See [Cloudflare's DNS record guide](https://developers.cloudflare.com/dns/manage-dns-records/how-to/create-dns-records/)
for additional dashboard instructions. Other DNS providers use the same
A-record principle. Do not enable a CDN/proxy for this hostname.

On the **Iran gateway**, check the public DNS response:

```bash
dig @1.1.1.1 subscriptions.example.com A +short
dig @8.8.8.8 subscriptions.example.com A +short
dig @1.1.1.1 subscriptions.example.com AAAA +short
```

The A records must return the actual Iran gateway IPv4, not a CDN address
or another VPS. The AAAA query should be empty for the IPv4-only setup.
If answers are incorrect, fix the record in your DNS dashboard and wait
for cached DNS records to expire. Do not retry certificate issuance until
DNS is correct.

## 4. One-time installation on the Iran gateway

Run these commands as root on the Iran server, **not** the Kharej VPS.

Install the prerequisites (Ubuntu/Debian):

```bash
apt update
apt install -y nginx certbot curl openssl iproute2 dnsutils python3 ca-certificates
python3 -c 'import tomllib'
```

The Python command should exit successfully. On an older distribution,
install a supported Python 3.11+ runtime first.

If this is a fresh Nginx installation and its default service is not used
by any existing website, disable that default service. Hades uses a
separate Nginx service with its own ports and configuration.

```bash
systemctl disable --now nginx.service
```

**Do not disable a production Nginx service.** If the gateway already uses
Nginx for other sites, keep it running. Use an existing browser-trusted
certificate for the subscription hostname or obtain one with an appropriate
ACME challenge method instead of standalone validation.

Check whether TCP 80 is available for standalone issuance:

```bash
ss -lntp 'sport = :80'
```

Pick the tunnel selection before installing. The following example matches
all current and future tunnel names starting with `server-xdi`, including
`server-xdi`, `server-xdi2` and `server-xdi3`.

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/Bneoxy/Hades-Panel/main/relay-install.sh) subscriptions.example.com --prefix server-xdi --issue
```

Substitute your real DNS hostname. The `--issue` flag explicitly accepts
the ACME subscriber agreement and requests a standalone Let's Encrypt
certificate. Adding the first relay mapping may briefly reconnect that
BackPack tunnel.

Other tunnel selection options:

| Selection | Meaning |
| --- | --- |
| `--prefix server-xdi` | Select matching current and future tunnels |
| `--tunnel server-xdi --tunnel server-xdi2` | Select only those exact names |
| `--all` | Opt into all eligible reverse TCP BackPack tunnels; use only if intended |

Repeat `--prefix` or `--tunnel` for additional selections as needed.
Use a prefix for automatic discovery of future servers.

If you already have a valid public certificate and matching private key
for the chosen hostname, omit `--issue`:

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/Bneoxy/Hades-Panel/main/relay-install.sh) subscriptions.example.com --prefix server-xdi --cert /absolute/fullchain.pem --key /absolute/privkey.pem
```

Use real file paths. The relay checks certificate trust and hostname
matching. It does not substitute a self-signed public certificate.

Successful installation prints `Automatic relay installed.` To inspect it:

```bash
systemctl is-active hades-relay-proxy.service hades-relay-sync.timer
journalctl -u hades-relay-sync.service -n 40 --no-pager
```

The discovery timer repeats automatically. No Hades/OpenVPN server or Hades
admin password is required on the gateway.

## 5. Upgrade Hades on each Kharej VPS

Run on **each Kharej server** separately:

```bash
curl -fsSL https://raw.githubusercontent.com/Bneoxy/Hades-Panel/main/bootstrap.sh | bash
```

For an existing installation, accept the upgrade prompt after taking a
backup. This restarts Hades and can interrupt that server's VPN sessions.
Do not run the Iran relay installer on the Kharej VPS.

Change the default administrator password using `sudo hades panel` if
you have not already done so.

After the upgrade, allow approximately one minute for discovery:

```bash
sudo hades subscription status
```

An example of successful output on the first server:

```text
Automatic subscription URL: https://subscriptions.example.com:28000/
BackPack relay verified recently. Test from a customer network.
```

The second server may receive port 28001, but the exact assignments depend
on port availability. The relay verifies the backend via the existing
BackPack shared secret and pins its TLS certificate. You do not need to
copy tokens or manually edit the BackPack forwarding list.

If you previously configured a manual Hades subscription endpoint, that
setting takes precedence. To switch that installation to automatic mode:

```bash
sudo hades subscription disable
sudo hades subscription status
```

The disable command removes the manual endpoint setting, not the automatic
gateway service. It can restart Hades. Wait for discovery again.

## 6. Share and verify a subscription

In the Hades administrator panel, open **Customers → Subscription link**,
copy the customer's full link (including the private fragment) and send
it privately to that customer. The link should now use the gateway hostname
and assigned port rather than the Kharej admin address.

For a real acceptance test, disconnect OpenVPN on a customer machine.
Open the copied link in a private browser window, check that HTTPS is
trusted, and download an enabled profile. Verify the downloaded profile
connects as expected. Test cached client installers separately if needed.

A token-free test from a customer network:

```bash
curl -fsS --max-time 15 https://subscriptions.example.com:28000/health
```

Replace the hostname and port with the actual reported values. Expected
response: `{"ok":true,"subscription":true}`. On Windows use `curl.exe`
instead of `curl`.

A recent verified lease means the gateway reached the Hades backend and
verified its HTTPS health locally. It does **not** prove that the assigned
public port or hostname is reachable from every customer's network.
Do not use `-k` or ignore browser certificate warnings.

Keep the full private subscription links, profile files and credentials
out of screenshots, logs and public GitHub issues.

## 7. Adding another server

1. Install Hades and establish the new BackPack reverse TCP tunnel.
2. Name the gateway tunnel with your selected prefix (for example
   `server-xdi3`).
3. Ensure the Kharej Hades version supports automatic relay and wait for the
   gateway discovery timer.
4. Run `sudo hades subscription status` on the new Kharej.
5. Check external HTTPS access and share its customer's new link.

No extra public domain, trusted public certificate or per-server subscription
port configuration is needed when all servers use the same gateway.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Installer says `Missing nginx` | Install the prerequisite packages in step 4 on the Iran gateway. |
| Certbot `unauthorized`, HTTP 404 or 500 | Check the CA error's IP against your real Iran gateway IPv4. Correct the DNS-only A record, remove incorrect AAAA records and check inbound TCP 80. Do not keep retrying while DNS is wrong. |
| TCP 80 already in use | Identify the listener. Stop only an unused default Nginx instance, or use a valid certificate obtained independently. |
| `Automatic relay waiting for an authenticated Iran relay` | Wait for discovery, inspect gateway logs, check the selected tunnel name, matching BackPack versions, TCP-only forwarding, unique matching tokens, and Kharej TCP 18787. |
| Status is verified but page times out | Check public DNS, host/provider firewall and customer-network reachability of the assigned TCP port. Public CDN proxy must be disabled. |
| `subscription relay not ready` in gateway log | Verify the named BackPack service is active, neither allocation range conflicts with other mappings, and the matching Kharej Hades relay listener is up. |
| Link still has the Kharej admin address | Check the automatic relay status and whether a previous manual subscription override is enabled. Copy the full new link from the panel. |
| Profile download fails despite page loading | Check the user's enabled inbounds, limits and Hades logs; missing client certificates are repaired only when safe under the existing CA. Do not reset the PKI. |

**Iran gateway diagnostics:**

```bash
journalctl -u hades-relay-sync.service -n 60 --no-pager
systemctl status hades-relay-proxy.service --no-pager
nginx -t -c /etc/hades-relay/nginx.conf
ss -lntp | grep -E ':(28[0-9]{3}|30[0-9]{3})\b'
```

Public ports should be Nginx listeners; the internal BackPack mappings
should appear on IPv4 loopback only. The sync service is a periodic
oneshot, so it need not remain continuously active between timer runs.
To request an immediate discovery pass:

```bash
systemctl start --no-block hades-relay-sync.service
```

**Kharej diagnostics:**

```bash
sudo hades version
sudo hades subscription status
ss -lntp 'sport = :18787'
journalctl -u hades.service -n 60 --no-pager
```

The relay listener should bind `127.0.0.1:18787`, not a public interface.

## Maintenance and safety

- Back up `/etc/hades-relay/` and `/var/lib/hades-relay/` on the gateway,
  especially `allocations.json` and the pinned TLS state. Protect these
  root-only files and the saved BackPack configurations. Stable allocations
  keep previously shared tunneled links valid.
- Certbot schedules renewal for issued certificates. Keep validation
  working; review renewal status and expiry on the gateway. The sync
  service detects certificate changes. Test renewal on staging.
- Do not rotate BackPack tokens or change the gateway hostname casually;
  they identify routes and can change or invalidate links.
- To pause the relay without removing existing configuration:

  ```bash
  systemctl disable --now hades-relay-sync.timer
  systemctl stop hades-relay-sync.service
  systemctl disable --now hades-relay-proxy.service
  ```

  Subscription relay URLs will stop working. This does not uninstall
  BackPack, remove customer accounts, change OpenVPN profiles or delete
  the automatically added loopback mappings. Review the root-only backups
  before removing any relay mappings manually.

See [README.md](README.md), [SECURITY.md](SECURITY.md), and
[TESTING.md](TESTING.md) for additional deployment notes and staging tests.
