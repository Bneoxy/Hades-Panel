# 0.11.3-alpha · integration pending

The source and local Git repository are initialized. Account CRUD, random access keys, expiry, connected-hour and decimal GB caps, renewals, top-ups, daily usage, search, activity log and separate customer views are present. Independent TCP and UDP instance generation, systemd lifecycle, hooks, counters, certificate issue/revocation, disconnection and backup are implemented for staging.

Passed in Windows with Node 26: in-memory account and quota tests, two-slot aggregation, duplicate disconnect, config generation, cross-account permission checks, renewal and simulated DOM rendering. Git Bash syntax checks passed. No Linux subsystem available. No live HTTP browser session, installation, network, throughput, certificate, reboot or backup restore tests completed.

Partial implementation across phases 1–12. Native Node modules and plain browser JavaScript remain in use. No TypeScript/React migration. Open work includes session reconciliation, unique device certificates, reusable plans, live connection-limit testing and speed caps, first-use activation, 2FA, password sessions, automated trusted TLS, full audit coverage, historical charts, automated restore/update/rollback, migrations for existing installs and multi-server controls. Phases 13–16 remain open. Published on GitHub. Added a one-line interactive bootstrap and isolated Node 24 fallback. Live VPS testing is still pending.


Offline bootstrap fixtures passed for source extraction, Node archive selection, extraction and rejection of modified data.


Automatic endpoint discovery uses local routing, bounded HTTPS fallback and a manual override. Offline tests cover all three paths.


Direct IP HTTPS with a self-signed certificate, username and password login, configurable port and username, and a web upgrade are implemented. Offline login, IP certificate, named-pipe TLS handshake and menu tests passed. Real Linux upgrade, firewall and browser sign-in are unverified.

Default admin / admin login works without a private code. Custom passwords and usernames remain configurable from the CLI.

Moved listener management to the admin Inbounds tab. Connection badges appear in Customers. Simulated OpenVPN status and DOM checks cover entry, exit, stopped listeners and role visibility. Live VPS testing is pending.

Portable customer migration is separate from full-system restoration. Subscription, cryptographic round-trip and resource meter tests passed offline. Real VPS migration and browser testing are pending.

Dashboard, client management and client key login are on separate routes. Domain fallback, transfer of client overrides, remote-line preservation and simulated view transitions passed locally. No live DNS, browser or OpenVPN connectivity check.

Inbound domain migration and per-client admission tests passed with simulated peers. Real Linux session and upgrade tests remain pending.

Verified per-client selection and v2 portable migration in two simulated databases with different slots. Live VPS restore and generated certificates still require staging.

Simulated client edit and removal, endpoint reassignment, rollback, single-file web export and both backup formats covered locally. Systemd and firewall changes need live verification.

Managed profiles use Nyr protocol spelling and comment filtering. Synthetic TCP and UDP tests compare the entire file before and after a domain override.

Profile downloads use the client name with unsafe filename characters replaced. Simulated panel and subscription downloads preserve profile contents.

Customer login removed in deployed builds. DNS push configuration and migration, branding and responsive actions added. Live Linux and browser verification pending.

Added AdGuard and VPS DNS presets with resolver fallback tests. Live resolver reachability remains unverified.

Same-host SSH and panel filtering added with a mocked firewall test. Live VPS routing and host policy remain unverified.

Add and Edit inbound share a responsive grid with aligned controls and a separate action row.

Domain certificate setup, renewal hook and admin-only source IP history implemented. Live ACME issuance, renewal and Linux integration remain pending.

Single-entry domain menu with noninteractive Certbot and local HTTPS verification. Mocked menu tested. Public issuance still requires a VPS.

IP admission locks and seven-day activity summaries tested in memory. Live OpenVPN disconnect and browser verification remain pending.

Nyr alignment checked with generated configurations, migration tests and mocked firewall commands. Live OpenVPN, reboot, IPv6 routing and VPS upgrade remain unverified.

Local performance-test.mjs simulates 200 sessions with in-memory SQLite. It measures status ingestion and client list generation only. Live hook timing, network latency and disconnect behavior remain unverified.

TCP defaults, tcp-nodelay generation and compatibility with earlier managed configurations tested locally. Live TCP latency and throughput unverified.

Reverted the TCP_NODELAY push, matched the firewall interface to route lookup and added read-only diagnostics. Client internet access requires live verification.

VPS DNS migration and malformed resolver tests added. Backhaul routing and live VPS resolution unverified.

Listener binding and performance options checked via generated configurations, in-memory edits and backup restore. No live throughput or latency measurement, Linux upgrade or browser verification.

Client plans accept whole days from save time. Live browser and VPS verification pending.

Web Inbounds supports Nyr over TCP or UDP. Stored as tuning=nyr so actual
transport and port remain unique across modes. Uses Hades PKI, customer
hooks, per-slot IP pools and scoped firewall rules. One concurrent connection
per certificate per Nyr listener. Live Linux and Backhaul verification pending.

Nyr TCP Fix localhost checks the IPv4 listener and loopback connection, backs up the selected managed configuration before repair, and persists wildcard binding after verification. Live systemd test pending.

New TCP, UDP and Nyr listeners default to all IPv4 interfaces. Existing and explicit route bindings are preserved. Live VPS testing pending.

Bootstrap caches Windows x64 OpenVPN Community and OpenVPN for Android locally. HTTPS downloads are public. Refresh with sudo bash cache-clients.sh from the repository. HTTPS and file format checks only, no independent signature verification. Live downloads pending.


Added optional loopback subscription HTTPS listener and automatic host selection
from configured VPN endpoints. The remote port mapping remains operator-managed.
DNS drift recognition and missing certificate/bundle recovery passed offline tests
using a real temporary OpenSSL CA and CRL. Privilege/role checks and TLS host/trust
validation passed offline. Live Easy-RSA recovery, complete HTTPS listener with
BackPack forwarding, reboot, upgrade and end-to-end OpenVPN tests remain pending.

Automatic gateway provisioning is implemented for opted-in BackPack TCP reverse
tunnels. Local tests cover port allocation, TOML preservation, HMAC domain
separation, fingerprint binding, replay rejection, lease expiry and generated
nginx route restrictions. Full nginx/systemd/BackPack hot reload, ACME,
external client access and multi-host failure recovery require live Linux tests.
Existing DNS conflict and certificate recovery features remain in place.
