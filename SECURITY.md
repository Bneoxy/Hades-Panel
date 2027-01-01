# Security boundaries

This alpha listens on all IPv4 interfaces over HTTPS. Restrict network access during staging. Verify the self-signed certificate fingerprint independently before login. Reissue via the menu before the 365-day expiry. The default login is public knowledge. Limit the panel port to trusted IPs before installation and change the default password via sudo hades panel. Custom passwords use salted scrypt. Administrator sessions expire after eight hours or on restart. The previous admin key is ignored in production. Customer keys remain bearer credentials. The local demo uses loopback HTTP only.

The web child runs as hadesweb. The privileged parent validates roles and executes fixed operations. OpenVPN hooks run as nobody and share a Unix socket with that identity. Isolate that account from unrelated processes. The installer pins Easy-RSA 3.2.7 by SHA-256. Protect all CA and database files. The backup checksum is separate and does not provide authenticated encryption.

Review firewall interactions, IPv6 leakage, delayed disconnects, hook identity, rate limits, key lifecycle and crash recovery before real use. Hosts without a usable IPv6 route do not tunnel IPv6. On dual-stack hosts Hades enables IPv6 forwarding and may set WAN accept_ra to 2. Review host forwarding policy. Unknown status means monitoring is unavailable. Existing clients may exceed limits during failures. No billing accuracy guarantee.

Subscription links are download credentials. Their tokens and optional external files are stored in the protected SQLite database. Do not send them through public channels. External .ovpn files are limited to a supported directive subset and 64 KiB. Only use trusted files. Hades never runs uploaded profiles. Local limits gate downloads, but external servers control actual access and accounting. Public default admin credentials expose every link. Set a unique password before allowing customer access.


The optional tunneled subscription listener binds IPv4 loopback only. Admin API calls
are rejected there; subscription tokens are still bearer credentials, and every
profile download remains subject to account and inbound checks. The tunnel must pass
HTTPS through to this listener. Configure a matching trusted certificate and verify
public access; the public entry port and its forwarding need explicit operator setup.
Do not forward the admin panel port as a substitute.

Automatic recovery verifies the active CA and CRL. It never rotates the CA or
overwrites an existing certificate/key pair. Absent identities can be issued only
when no record or partial files exist; revoked or inconsistent identities require
manual recovery. Back up the entire PKI and database together.

The automatic relay is an explicit gateway-side opt-in for selected BackPack
tunnel names or prefixes. Treat the gateway as trusted: it terminates browser
TLS and handles subscription bearer credentials. It authenticates the backend
through the existing BackPack secret (domain-separated HMAC, nonce, short time
window, proof bound to TLS fingerprint), then verifies pinned backend TLS.
Keep unique random BackPack tokens, root-only relay state and config backups.
Do not expose the loopback forwarding range or Kharej relay listener. The
public proxy must not be used for administrator routes or control messages.
Existing manual subscriptions take priority. A lost or expired lease blocks new
automatic links; the local health check does not attest to public DNS, ISP or
provider firewall reachability. Live gateway security and failure-mode testing
remain necessary before production.
