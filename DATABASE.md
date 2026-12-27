# SQLite schema v1

Production /var/lib/hades/db. Demo demo-data/db. WAL enabled. users stores the certificate common name as id, hashed portal secret, display name, limits and current counters. sessions stores per-user per-slot peer and cumulative counter snapshots. usage keeps daily UTC deltas independent of manual reset. instances stores protocol, port, slot and enabled state. audit keeps a subset of administrator mutations. Usage and audit records persist after account deletion. Plan retention before production.

The additive links table contains customer ID, a unique random download token, and an optional custom profile. Deletion removes the link. Portable import creates new IDs and retains tokens.

inbound_domains maps a listener slot to its hostname. The legacy tunnel_hosts table is retained for rollback only. users.maxConnections is included in portable backups. Each usage snapshot is keyed by customer, slot and peer address.

users.inboundKeys stores JSON protocol:port assignments. Null retains legacy all-inbounds access. Portable backups resolve the selection to explicit endpoints, independent of server slot numbers.
