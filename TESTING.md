# Validation

Run node test.mjs and node smoke.mjs. Run bash -n separately on install.sh, pki.sh, firewall and hades. The DOM check uses simulated elements. It does not launch a browser.

Before release test fresh install and reboot on every supported OS. Check service logs and socket permissions. Sign in with two different customer accounts. Verify isolation, profile import, UDP and TCP on the same numeric port, simultaneous transfers with known byte counts, expiry while connected, reconnect denial, CRL reload and renewal. Kill and restart services mid-transfer. Measure lost bytes, overshoot, latency and resource usage. Confirm unrelated ports and routes are unchanged. Restore into an isolated VM before trusting any backup.


Run bash bootstrap-test.sh for offline project extraction and runtime checksum tests. This uses synthetic archives and a mock curl, without invoking privileged setup.


Run bash menu-test.sh for the terminal menu fixtures.

Run node web-test.mjs with OpenSSL on PATH. Stage web upgrade, certificate verification, login, reset and port change on a disposable Linux host.

Run node subscription-test.mjs for isolated migration, backup authentication, metrics, token authorization, rotation, replacement and portal rendering. Verify real OpenVPN re-import on staging.


Run node recovery-test.mjs (requires OpenSSL) for DNS drift recognition, endpoint
discovery, subscription authorization, real temporary CA/client signing, certificate
bundle reconstruction, partial/revoked identity rejection, and TLS hostname and
trust checks. No system OpenVPN or persistent PKI changes are performed.
On a disposable two-server setup verify the forwarded HTTPS listener and its
admin-action rejection; then exercise download/re-import through the public port
without VPN. Verify certificate renewal, backup and rollback, and all existing VPN
inbounds remain usable.

## Automatic subscription relay

Run `npm run test:relay` with Python 3.11+, Node 24+ and OpenSSL. Fixtures
exercise loopback mapping preservation, reservations, health response validation,
nginx allowlisting, backend TLS creation and matching HMAC implementations.
On two disposable Linux hosts install matching BackPack versions, create two TCP
reverse tunnels, set up a trusted relay hostname and install upgraded Hades.
Confirm distinct stable public ports, that admin and relay-control routes are
not accessible via either public port, and that profile downloads work on an
external client without a VPN. Stop/restart each tunnel, rotate the relay TLS
certificate, reboot both hosts, verify allocations are retained, and confirm
existing VPN listener ports and customer usage are unchanged. Test a port
collision, expired certificate, wrong token, manual endpoint override and
disallowed tunnel. Live validation is not part of offline tests.
