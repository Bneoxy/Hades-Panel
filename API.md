# Local API

POST /api with the raw access key in Authorization and JSON containing action. The 2 KB request body limit applies. Inspect the error field. list returns a role-filtered snapshot. profile takes id, proto and port. kick disconnects the selected customer. A customer key always targets its owner.

Administrator actions include save with name, gb, hours, exp (Unix seconds), optional id; renew with id and days; topup with id and gb; toggle, rotate, reset and delete with id; port with proto, port and optional toggle or remove. Zero means unlimited. Save and rotate can return issued exactly once. Never log response bodies.

Production login uses POST /api with Authorization: login and action login, user and password. Include code with factory credentials. Omit next or send an empty string to keep them. GET /setup returns the setup flag. Admin requests then use the returned session in Authorization. Logout revokes the token.
