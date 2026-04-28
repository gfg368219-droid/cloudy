const express = require('express');
const { Client, GatewayIntentBits } = require('discord.js');
const cors = require('cors');
const crypto = require('crypto');

const app = express();
app.use(express.json());
app.use(cors());
app.use(express.static('.'));

const GUILD_ID = process.env.DISCORD_GUILD_ID;
const SUPPORT_INVITE = process.env.DISCORD_SUPPORT_INVITE || 'https://discord.gg/fPYhUMvjAR';
const BOT_TOKEN = process.env.DISCORD_BOT_TOKEN;

const pendingCodes = new Map(); // userId -> { code, expiresAt, username, avatar }

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.DirectMessages,
  ],
  partials: ['CHANNEL']
});

client.once('ready', () => {
  console.log(`[Cloudy Bot] Connecté en tant que ${client.user.tag}`);
});

client.login(BOT_TOKEN).catch(err => {
  console.error('[Cloudy Bot] Erreur de connexion:', err.message);
});

// ── Étape 1 : l'utilisateur entre son ID Discord, on vérifie + envoie le code ──
app.post('/api/discord/send-code', async (req, res) => {
  const { discordId } = req.body;
  if (!discordId || !/^\d{17,20}$/.test(discordId)) {
    return res.json({ ok: false, error: 'ID Discord invalide.' });
  }

  try {
    // Récupère l'utilisateur Discord
    let user;
    try {
      user = await client.users.fetch(discordId);
    } catch {
      return res.json({ ok: false, error: 'Utilisateur Discord introuvable. Vérifie ton ID.' });
    }

    // Vérifie si l'utilisateur est membre du serveur support
    let isMember = false;
    try {
      const guild = await client.guilds.fetch(GUILD_ID);
      await guild.members.fetch(discordId);
      isMember = true;
    } catch {
      isMember = false;
    }

    if (!isMember) {
      return res.json({
        ok: false,
        notMember: true,
        invite: SUPPORT_INVITE,
        error: 'Tu dois rejoindre le serveur support Cloudy pour te connecter.',
        username: user.username,
        avatar: user.displayAvatarURL({ size: 64 })
      });
    }

    // Génère un code à 6 chiffres
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = Date.now() + 5 * 60 * 1000; // 5 min

    pendingCodes.set(discordId, {
      code,
      expiresAt,
      username: user.username,
      avatar: user.displayAvatarURL({ size: 64 }),
      globalName: user.globalName || user.username
    });

    // Envoie le code en MP
    try {
      const dm = await user.createDM();
      await dm.send(
        `☁️ **Cloudy — Code de vérification**\n\n` +
        `Ton code de connexion est : **\`${code}\`**\n\n` +
        `Ce code expire dans **5 minutes**.\n` +
        `Si tu n'as pas demandé ce code, ignore ce message.`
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
    return res.json({ ok: false, error: 'Erreur serveur. Réessaie.' });
  }
});

// ── Étape 2 : vérification du code ──
app.post('/api/discord/verify-code', async (req, res) => {
  const { discordId, code } = req.body;
  if (!discordId || !code) return res.json({ ok: false, error: 'Données manquantes.' });

  const entry = pendingCodes.get(discordId);
  if (!entry) return res.json({ ok: false, error: 'Aucun code envoyé pour cet ID. Recommence.' });
  if (Date.now() > entry.expiresAt) {
    pendingCodes.delete(discordId);
    return res.json({ ok: false, error: 'Code expiré. Recommence.' });
  }
  if (entry.code !== code.trim()) {
    return res.json({ ok: false, error: 'Code incorrect.' });
  }

  pendingCodes.delete(discordId);

  // Génère un token de session
  const sessionToken = crypto.randomBytes(32).toString('hex');

  return res.json({
    ok: true,
    sessionToken,
    user: {
      discordId,
      username: entry.username,
      globalName: entry.globalName,
      avatar: entry.avatar
    }
  });
});

// ── Sanity check ──
app.get('/api/health', (_, res) => res.json({ ok: true }));

const PORT = 8080;
app.listen(PORT, 'localhost', () => {
  console.log(`[Cloudy API] Serveur démarré sur le port ${PORT}`);
});
