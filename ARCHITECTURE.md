# Components

panel.mjs owns SQLite, authorization, synchronous certificate operations, privileged actions and management polling. The web child binds 127.0.0.1:8787 and passes requests through Node IPC. index.html contains the admin and customer views. instances.mjs generates per-slot OpenVPN server files, drop-ins and service operations. firewall applies tagged listener and interface rules. hook reports admission and disconnect events over /run/hades/events. Each instance has its own management socket.

The manager polls status every three seconds. Counters aggregate per customer. Concurrent session time is additive. The admission hook reserves a connection per client, slot and peer before replying. Management snapshots reconcile the reservations. Missing pending sessions have a 12-second grace period. Same-slot rapid reconnects, late events, counter resets and blocking privileged operations require further reconciliation.
