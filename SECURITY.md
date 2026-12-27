# Security boundaries

Keep this alpha isolated. Loopback HTTP uses high-entropy access keys. Customer keys are hashed. The administrator key is stored under a root-only directory. A basic failure throttle shares the loopback source. Do not expose the port publicly. Key rotation changes portal access only. Revoke a leaked certificate by deleting the customer. Downloaded profiles contain private keys.

The web child runs as hadesweb. The privileged parent validates roles and executes fixed operations. OpenVPN hooks run as nobody and share a Unix socket with that identity. Isolate that account from unrelated processes. The installer pins Easy-RSA 3.2.7 by SHA-256. Protect all CA and database files. The backup checksum is separate and does not provide authenticated encryption.

Review firewall interactions, IPv6 leakage, delayed disconnects, hook identity, rate limits, key lifecycle and crash recovery before real use. The IPv4 setup does not tunnel IPv6. Unknown status means monitoring is unavailable. Existing clients may exceed limits during failures. No billing accuracy guarantee.
