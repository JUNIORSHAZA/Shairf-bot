const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion
} = require("@whiskeysockets/baileys");
const pino = require("pino");
const fs = require("fs");
const path = require("path");

const SESSION_DIR = process.env.SESSION_DIR || "./auth_info";
const PHONE_NUMBER = (process.env.WHATSAPP_NUMBER || "").replace(/\D/g, "");
const PREFIX = process.env.COMMAND_PREFIX || "!";
const WARN_LIMIT = Number(process.env.WARN_LIMIT || 3);
const DATA_DIR = process.env.DATA_DIR || "./data";
const SETTINGS_FILE = path.join(DATA_DIR, "groups.json");

fs.mkdirSync(SESSION_DIR, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

let groupSettings = {};
try {
  groupSettings = JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8"));
} catch {}
function saveSettings() {
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(groupSettings, null, 2));
}
function settingsFor(groupId) {
  if (!groupSettings[groupId]) {
    groupSettings[groupId] = { antiLink: true, allowedDomains: [], warnings: {} };
    saveSettings();
  }
  return groupSettings[groupId];
}
function getText(message) {
  const m = message.message || {};
  return m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.documentMessage?.caption ||
    m.buttonsResponseMessage?.selectedButtonId ||
    m.listResponseMessage?.singleSelectReply?.selectedRowId || "";
}
function containsLink(text) {
  return /(?:https?:\/\/|www\.|wa\.me\/|chat\.whatsapp\.com\/|whatsapp\.com\/channel\/|t\.me\/|bit\.ly\/|tinyurl\.com\/)[^\s]+/i.test(text);
}
function domainFrom(text) {
  const match = text.match(/(?:https?:\/\/)?(?:www\.)?([a-z0-9.-]+\.[a-z]{2,})(?:\/[^\s]*)?/i);
  return match ? match[1].toLowerCase() : "";
}
function isAllowed(text, allowedDomains) {
  const domain = domainFrom(text);
  return !!domain && allowedDomains.some(d => domain === d || domain.endsWith("." + d));
}
const logger = pino({ level: process.env.LOG_LEVEL || "info" });

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState(SESSION_DIR);
  let version;
  try {
    ({ version } = await fetchLatestBaileysVersion());
  } catch {
    logger.warn("Could not fetch latest WhatsApp Web version; using library default.");
  }

  const sock = makeWASocket({
    auth: state,
    ...(version ? { version } : {}),
    logger: pino({ level: "silent" }),
    printQRInTerminal: false,
    browser: ["SHARIF ANTI-LINK BOT", "Chrome", "120.0.0"],
    markOnlineOnConnect: false,
    syncFullHistory: false
  });

  let pairingCodeRequested = false;

  if (!sock.authState.creds.registered && !PHONE_NUMBER) {
    logger.warn("Set WHATSAPP_NUMBER in Render Environment to request a pairing code.");
  }

  // Request the code only after the socket starts connecting. Avoid fixed-delay
  // requests that can happen before the WhatsApp handshake is ready.
  sock.ev.on("connection.update", async ({ connection, lastDisconnect }) => {
    if (
      connection === "connecting" &&
      !sock.authState.creds.registered &&
      PHONE_NUMBER &&
      !pairingCodeRequested
    ) {
      pairingCodeRequested = true;
      try {
        const rawCode = await sock.requestPairingCode(PHONE_NUMBER);
        const code = String(rawCode || "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
        const formattedCode = code.length > 4
          ? `${code.slice(0, 4)}-${code.slice(4)}`
          : code;
        logger.info(`PAIRING CODE: ${formattedCode}`);
        logger.info("On WhatsApp: Linked devices > Link a device > Link with phone number instead, then enter the code.");
        logger.info("Enter the code promptly. Never share it with anyone.");
      } catch (e) {
        pairingCodeRequested = false;
        logger.error({ err: e?.message || e }, "Pairing code request failed. Verify WHATSAPP_NUMBER and wait before retrying.");
      }
    }

    if (connection === "open") logger.info("WhatsApp connected successfully.");
    if (connection === "close") {
      const status = lastDisconnect?.error?.output?.statusCode;
      const shouldReconnect = status !== DisconnectReason.loggedOut;
      logger.warn(`Connection closed. Status: ${status || "unknown"}. Reconnect: ${shouldReconnect}`);
      if (shouldReconnect) setTimeout(startBot, 5000);
      else logger.error("Logged out. Clear saved auth session and pair again.");
    }
  });

  sock.ev.on("creds.update", async () => {
    try {
      await saveCreds();
    } catch (e) {
      logger.error({ err: e?.message || e }, "Could not save WhatsApp credentials.");
    }
  });

  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;
    for (const msg of messages) {
      try {
        if (!msg.message || msg.key.fromMe || !msg.key.remoteJid?.endsWith("@g.us")) continue;
        const groupId = msg.key.remoteJid;
        const sender = msg.key.participant || msg.key.remoteJid;
        const text = getText(msg).trim();
        if (!text) continue;

        const meta = await sock.groupMetadata(groupId);
        const participant = meta.participants.find(p => p.id === sender);
        const senderIsAdmin = participant?.admin === "admin" || participant?.admin === "superadmin";
        const botJid = sock.user?.id;
        const botParticipant = meta.participants.find(p => p.id === botJid || p.id === botJid?.split(":")[0] + "@s.whatsapp.net");
        const botIsAdmin = botParticipant?.admin === "admin" || botParticipant?.admin === "superadmin";
        const cfg = settingsFor(groupId);

        if (text.startsWith(PREFIX)) {
          const [command, ...args] = text.slice(PREFIX.length).trim().split(/\s+/);
          const cmd = (command || "").toLowerCase();
          if (!senderIsAdmin) {
            if (["antilink", "allowlink", "warnings"].includes(cmd)) {
              await sock.sendMessage(groupId, { text: "Only group admins can use moderation commands." }, { quoted: msg });
            }
            continue;
          }
          if (cmd === "antilink") {
            const value = (args[0] || "").toLowerCase();
            if (value === "on") cfg.antiLink = true;
            else if (value === "off") cfg.antiLink = false;
            else {
              await sock.sendMessage(groupId, { text: `Anti-link is ${cfg.antiLink ? "ON" : "OFF"}. Use ${PREFIX}antilink on/off` }, { quoted: msg });
              continue;
            }
            saveSettings();
            await sock.sendMessage(groupId, { text: `Anti-link ${value.toUpperCase()} for this group.` }, { quoted: msg });
          } else if (cmd === "allowlink") {
            const domain = (args[0] || "").toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0];
            if (!domain || !domain.includes(".")) {
              await sock.sendMessage(groupId, { text: `Usage: ${PREFIX}allowlink example.com` }, { quoted: msg });
              continue;
            }
            if (!cfg.allowedDomains.includes(domain)) cfg.allowedDomains.push(domain);
            saveSettings();
            await sock.sendMessage(groupId, { text: `Allowed domain added: ${domain}` }, { quoted: msg });
          } else if (cmd === "unallowlink") {
            const domain = (args[0] || "").toLowerCase().replace(/^www\./, "");
            cfg.allowedDomains = cfg.allowedDomains.filter(d => d !== domain);
            saveSettings();
            await sock.sendMessage(groupId, { text: `Allowed domain removed: ${domain}` }, { quoted: msg });
          } else if (cmd === "warnings") {
            const target = args[0] ? args[0].replace(/[^\d]/g, "") + "@s.whatsapp.net" : sender;
            const count = cfg.warnings[target] || 0;
            await sock.sendMessage(groupId, { text: `Warnings: ${count}/${WARN_LIMIT}` }, { quoted: msg });
          } else if (cmd === "help") {
            await sock.sendMessage(groupId, { text:
              `SHARIF ANTI-LINK BOT\\n${PREFIX}antilink on/off\\n${PREFIX}allowlink domain.com\\n${PREFIX}unallowlink domain.com\\n${PREFIX}warnings [number]\\n${PREFIX}help`
            }, { quoted: msg });
          }
          continue;
        }

        if (!cfg.antiLink || senderIsAdmin || !containsLink(text) || isAllowed(text, cfg.allowedDomains)) continue;
        if (!botIsAdmin) {
          logger.warn(`Detected link in ${groupId}, but bot is not a group admin and cannot delete it.`);
          continue;
        }

        await sock.sendMessage(groupId, { delete: msg.key });
        cfg.warnings[sender] = (cfg.warnings[sender] || 0) + 1;
        saveSettings();
        const count = cfg.warnings[sender];
        await sock.sendMessage(groupId, {
          text: `@${sender.split("@")[0]} links are not allowed here. Warning ${count}/${WARN_LIMIT}.`,
          mentions: [sender]
        });

        if (count >= WARN_LIMIT) {
          try {
            await sock.groupParticipantsUpdate(groupId, [sender], "remove");
            delete cfg.warnings[sender];
            saveSettings();
            await sock.sendMessage(groupId, { text: `Member removed after ${WARN_LIMIT} anti-link warnings.` });
          } catch (e) {
            logger.error({ err: e }, "Could not remove repeat offender.");
          }
        }
      } catch (e) {
        logger.error({ err: e }, "Message moderation error");
      }
    }
  });
}

startBot().catch(err => {
  logger.error({ err }, "Fatal startup error");
  process.exit(1);
});
