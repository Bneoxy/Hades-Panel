# 0.11.3-alpha

- Add a one-time Iran subscription HTTPS gateway with automatic per-tunnel port allocation, authenticated BackPack discovery and persistent public URLs.
- Hades uses verified automatic links without per-Kharej forwarding configuration; manual overrides and safe DNS/PKI fixes are preserved.
- Add relay authentication, config preservation and routing tests. Live multi-host integration remains pending.

# 0.11.2-alpha

- Optional subscription-only loopback HTTPS listener, endpoint discovery from configured VPN inbounds, separate public forwarding port, and IPv4 endpoint support.
- Reconcile recognized DNS changes before managed listener operations and Nyr repair.
- Recover missing client bundles and absent, unrecorded client certificates under the active CA; reject revoked or inconsistent PKI.
- Keep existing subscription tokens, administrator origin, CA and user accounting intact.

# 0.11.0-alpha

## 0.11.1-alpha

Set expiry in days from save time. Leave blank on edit to preserve the deadline or enter zero to remove it.

Per-inbound listening address, optional TCP and UDP performance modes, and migration for existing Backhaul listeners.

# 0.10.4-alpha

Save resolved DNS addresses when editing inbounds and repair literal vps DNS values on startup.

# 0.10.3-alpha

Restore previous TCP socket defaults and recognize 0.10.2 configs. Select the outbound IPv4 interface by route lookup. Add sudo hades diagnose.

# 0.10.2-alpha

Default new installs and listeners to TCP. Enable tcp-nodelay for managed TCP servers and push it to clients on connection. Existing protocols and downloaded profiles stay unchanged.

# 0.10.1-alpha

Batch OpenVPN accounting per status report, reuse SQLite statements and avoid per-client dashboard queries. Disconnect hooks send final counters without waiting for a reply. New sessions still require approval.

# 0.10.0-alpha

Nyr-style listener settings, conditional IPv6, source NAT, Gcore and default VPS DNS for new inbounds. Preserve existing DNS and multi-inbound policies.

# 0.9.0-alpha

Optional IPv4 lock per client, admin connection and IP rejection log, portable lock settings.

# 0.8.1-alpha

Enter the panel hostname once to request and verify HTTPS automatically.

# 0.8.0-alpha

Domain and SSL menu, HTTPS subscription origins and admin-only per-client connection IPs.

# 0.7.2-alpha

Apply host firewall policy to VPN traffic for SSH and panel HTTPS. Upgrade the firewall helper on existing installs.

# 0.7.1-alpha

AdGuard and VPS upstream DNS options per inbound.

# 0.7.0-alpha

Per-inbound DNS with backup restore, Hades shield and favicon, subscription-only client access and right-aligned client actions.

# 0.6.1-alpha

Edit Primary and additional endpoints while retaining client assignments. Expose client actions beside names and fix removal. Export one unencrypted web backup without prompts. Keep encrypted import compatibility.

# 0.6.0-alpha

Client inbound assignments, access checks, encrypted inbound and client export, destination recreation and endpoint mapping.

# 0.5.0-alpha

Inbound-specific domains, shield branding, subscription artwork and per-client simultaneous connection limits.

# 0.4.0-alpha

Separate dashboard, clients and client-login routes. New Hades VPN artwork. Default and per-client tunneled domains for downloads.

# 0.3.0-alpha

Private subscription pages, replacement profiles, encrypted subscription migration, CPU and RAM monitoring and compact customer actions.

# 0.2.0-alpha

Direct IP HTTPS, terminal settings, first-login enrollment and upgrade from the previous web panel.

# 0.1.0-alpha

Independent Hades installer and dashboard. Added validated Easy-RSA download, protocol-specific instance files, per-slot usage, plan extension, top-ups, UTC history, role-aware UI, terminal tools and in-memory checks.
