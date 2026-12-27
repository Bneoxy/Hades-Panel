# SQLite schema v1

Production /var/lib/hades/db. Demo demo-data/db. WAL enabled. users stores the certificate common name as id, hashed portal secret, display name, limits and current counters. sessions stores per-user per-slot peer and cumulative counter snapshots. usage keeps daily UTC deltas independent of manual reset. instances stores protocol, port, slot and enabled state. audit keeps a subset of administrator mutations. Usage and audit records persist after account deletion. Plan retention before production.

The additive links table contains customer ID, a unique random download token, and an optional custom profile. Deletion removes the link. Portable import creates new IDs and retains tokens.

The tunnel_hosts table stores the default under * and overrides by customer ID. Portable backups include per-customer overrides. Configure the destination-wide default separately.
