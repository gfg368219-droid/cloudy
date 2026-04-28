const express = require('express');
const { Client, GatewayIntentBits } = require('discord.js');
const cors = require('cors');
const crypto = require('crypto');
const path = require('path');

const app = express();
app.use(express.json());
app.use(cors());
app.use(express.static(path.join(__dirname)));

const GUILD_ID = process.env.DISCORD_GUILD_ID;
const SUPPORT_INVITE = process.env.DISCORD_SUPPORT_INVITE || 'https://discord.gg/fPYhUMvjAR';
const BOT_TOKEN = process.env.DISCORD_BOT_TOKEN;

const pendingCodes = new Map();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.DirectMessages,
  ],
  partials: ['CHANNEL']
});

client.once('clientReady', () => {
  console.log(`[Cloudy Bot] Connecté en tant que ${client.user.tag}`);
});

client.login(BOT_TOKEN).catch(err => {
  console.error('[Cloudy Bot] Erreur de connexion:', err.message);
});

app.post('/api/discord/send-code', async (req, res) => {
  const { discordId } = req.body;
  if (!discordId || !/^\d{17,20}$/.test(discordId))
    return res.json({ ok: false, error: 'ID Discord invalide.' });

  try {
    let user;
    try { user = await client.users.fetch(discordId); }
    catch { return res.json({ ok: false, error: 'Utilisateur Discord introuvable.' }); }

    let isMember = false;
    try {
      const guild = await client.guilds.fetch(GUILD_ID);
      await guild.members.fetch(discordId);
      isMember = true;
    } catch { isMember = false; }

    if (!isMember) {
      return res.json({
        ok: false, notMember: true, invite: SUPPORT_INVITE,
        error: 'Tu dois rejoindre le serveur support Cloudy.',
        username: user.username,
        avatar: user.displayAvatarURL({ size: 64 })
      });
    }

    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = Date.now() + 5 * 60 * 1000;
    pendingCodes.set(discordId, {
      code, expiresAt,
      username: user.username,
      avatar: user.displayAvatarURL({ size: 64 }),
      globalName: user.globalName || user.username
    });

    try {
      const dm = await user.createDM();
      await dm.send(
        `☁️ **Cloudy — Code de vérification**\n\n` +
        `Ton code : **\`${code}\`**\n\n` +
        `Expire dans **5 minutes**. Ne le partage pas.`
      );
    } catch {
      return res.json({ ok: false, error: 'Impossible d\'envoyer un MP. Active les MPs depuis les membres du serveur.' });
    }

    return res.json({
      ok: true,
      username: user.username,
      globalName: user.globalName || user.username,
      avatar: user.displayAvatarURL({ size: 64 })
    });
  } catch (err) {
    console.error('[send-code]', err);
    return res.json({ ok: false, error: 'Erreur serveur.' });
  }
});

app.post('/api/discord/verify-code', async (req, res) => {
  const { discordId, code } = req.body;
  if (!discordId || !code) return res.json({ ok: false, error: 'Données manquantes.' });

  const entry = pendingCodes.get(discordId);
  if (!entry) return res.json({ ok: false, error: 'Aucun code envoyé. Recommence.' });
  if (Date.now() > entry.expiresAt) {
    pendingCodes.delete(discordId);
    return res.json({ ok: false, error: 'Code expiré. Recommence.' });
  }
  if (entry.code !== code.trim())
    return res.json({ ok: false, error: 'Code incorrect.' });

  pendingCodes.delete(discordId);
  const sessionToken = crypto.randomBytes(32).toString('hex');
  return res.json({
    ok: true, sessionToken,
    user: { discordId, username: entry.username, globalName: entry.globalName, avatar: entry.avatar }
  });
});

app.get('/api/health', (_, res) => res.json({ ok: true }));

// Serve index.html for all other routes
app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

const PORT = 5000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`[Cloudy] Serveur démarré sur le port ${PORT}`);
});
