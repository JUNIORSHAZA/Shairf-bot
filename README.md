# SHARIF ANTI-LINK BOT — Render + Pairing Code (Updated)

WhatsApp group moderation bot using Node.js and Baileys. It removes links from non-admin group members, warns them, and removes repeat offenders after the configured warning limit.

## Admin commands
- `!antilink on` / `!antilink off`
- `!allowlink example.com`
- `!unallowlink example.com`
- `!warnings` / `!warnings 256700000000`
- `!help`

Group admins are exempt. The bot must be a group admin to delete messages or remove repeat offenders.

## Deploy/update on Render
1. Upload the project files to your GitHub repository, replacing the old `index.js` and `package.json`.
2. In Render, open your service → Environment and set `WHATSAPP_NUMBER` to the account number being linked, international country code + number, digits only (no plus, spaces or dashes).
3. Confirm the persistent disk is mounted at `/var/data`, with `SESSION_DIR=/var/data/auth_info` and `DATA_DIR=/var/data/data`.
4. Deploy the latest commit, then open Logs.
5. The updated code requests a pairing code on the socket's `connecting` event instead of using a fixed 3-second timer. Look for `PAIRING CODE: XXXX-XXXX`.
6. On the WhatsApp account being linked: Settings/three dots → Linked devices → Link a device → Link with phone number instead → enter the fresh code promptly.

## If pairing still fails
Pairing-code linking is a known area of instability in unofficial Baileys clients; code generation does not guarantee WhatsApp will accept the link. If the fresh code is rejected again, stop repeated attempts for a while to avoid rate limits and send the Render log lines around the connection close (hide the pairing code and phone number). A QR-based link may be a fallback if available in a future bot build.

## Security
Never publish pairing codes, session/auth files, or credentials. Prefer a separate bot number. Baileys is an unofficial WhatsApp Web client and can be restricted or logged out by WhatsApp.
