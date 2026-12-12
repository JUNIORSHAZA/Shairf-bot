# SHARIF ANTI-LINK BOT — Render + Pairing Code

WhatsApp group moderation bot using Node.js and Baileys. It removes links from non-admin group members, warns them, and removes repeat offenders after the configured warning limit.

## Commands (group admins only)
- `!antilink on` — enable anti-link in this group
- `!antilink off` — disable anti-link in this group
- `!allowlink example.com` — allow a website domain (subdomains are allowed)
- `!unallowlink example.com` — remove a domain from the allowlist
- `!warnings` — show your warning count
- `!warnings 256700000000` — show a member's warning count
- `!help` — show commands

Group admins are exempt from link removal. The bot itself must be a group admin to delete messages or remove members.

## Deploy on Render
1. Create a GitHub account and a new repository.
2. Upload the contents of this ZIP to the repository (not the ZIP file itself).
3. In Render, choose **New + → Blueprint** and connect the repository containing `render.yaml`.
4. Render will create a Background Worker. Choose a paid worker plan if required; Render free web services are not a reliable always-on bot host.
5. In the service Environment settings, set `WHATSAPP_NUMBER` to your full international phone number with country code, digits only (no `+`, spaces, or dashes).
6. Deploy. Open **Logs** and look for `PAIRING CODE: XXXX-XXXX`.
7. On your phone, open WhatsApp → Linked devices → Link a device → Link with phone number, then enter the code shown in Render logs.
8. Keep the Render persistent disk mounted at `/var/data`. It stores your login session and group settings. Do not delete it unless you intend to pair again.

## Important
- Never share your pairing code or saved auth files. They give access to your WhatsApp session.
- Use a separate bot number if possible. Pairing your personal account means the bot acts as that account.
- Baileys is an unofficial WhatsApp Web client. WhatsApp may restrict or log out unofficial clients; use responsibly and follow WhatsApp's terms.
- Keep dependencies updated and check Baileys/Render documentation if WhatsApp changes its connection flow.
- The bot only moderates group messages it receives while connected. It is not a WhatsApp Business API bot.
