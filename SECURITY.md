# Security boundaries

This alpha listens on all IPv4 interfaces over HTTPS. Restrict network access during staging. Verify the self-signed certificate fingerprint independently before login. Reissue via the menu before the 365-day expiry. The default login is public knowledge. Limit the panel port to trusted IPs before installation and change the default password via sudo hades panel. Custom passwords use salted scrypt. Administrator sessions expire after eight hours or on restart. The previous admin key is ignored in production. Customer keys remain bearer credentials. The local demo uses loopback HTTP only.

The web child runs as hadesweb. The privileged parent validates roles and executes fixed operations. OpenVPN hooks run as nobody and share a Unix socket with that identity. Isolate that account from unrelated processes. The installer pins Easy-RSA 3.2.7 by SHA-256. Protect all CA and database files. The backup checksum is separate and does not provide authenticated encryption.

Review firewall interactions, IPv6 leakage, delayed disconnects, hook identity, rate limits, key lifecycle and crash recovery before real use. The IPv4 setup does not tunnel IPv6. Unknown status means monitoring is unavailable. Existing clients may exceed limits during failures. No billing accuracy guarantee.
