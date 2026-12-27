# Local API

POST /api with the admin session token or sub: token in Authorization and JSON containing action. The 2 KB request body limit applies. Inspect the error field. list returns a role-filtered snapshot. profile takes id, proto and port. kick disconnects the selected customer. Customer login keys are disabled.

Administrator actions include save with name, gb, hours, exp (Unix seconds), optional id; renew with id and days; topup with id and gb; toggle, rotate, reset and delete with id; port with proto, port and optional toggle or remove. Zero means unlimited. Use link and rotateLink to manage subscription access. Never log response bodies.

Production login uses POST /api with Authorization: login and action login, user and password. GET /health reports listener availability. Admin requests then use the returned session in Authorization. Logout revokes the token.

Subscription fragments become sub: tokens in Authorization. Only list and profile are allowed. Admin link, rotateLink and replaceProfile actions use a customer id. exportSubs and importSub support portable migration. Web exports are unencrypted. Protect subscription tokens. Metrics are returned only to administrators.

The optional dns field is one or two comma-separated IPv4 addresses or vps for automatic detection. Use port with tunnel on creation. Change the endpoint with editInbound=true, slot, previousProto, previousPort, proto, port and tunnel. Edit only the domain with editDomain=true, slot, proto, port and tunnel. Empty tunnel clears the override. Customer save accepts maxConnections from 0 to 65535.

Client save accepts inbounds as a nonempty array of unique protocol:port strings such as tcp:1194. The v2 exportSubs response contains version, inbounds and records. Restore listeners first, then call importSub for each record. Missing assignments in legacy archives use destination listeners.

Admin clientIps accepts id and returns live and recent entries with ip, endpoint and connected (Unix seconds). Subscription tokens cannot request this action. link and rotateLink include origin when a panel domain is set.

Admin lockIp accepts id, ip and previous. Use an empty string for no lock. clientIps returns lockedIp. Admin ipLog returns the last 100 connection and IP rejection summaries.

Port create and edit accept binding (route or all) and tuning (standard, latency for TCP, fast or small for UDP). These are optional in v2 backups.
