const express = require('express');
const { Client, GatewayIntentBits } = require('discord.js');
const cors = require('cors');
const crypto = require('crypto');
const path = require('path');
const { Pool } = require('pg');

const app = express();
app.use(express.json());
app.use(cors());
app.use(express.static(path.join(__dirname)));

const GUILD_ID = process.env.DISCORD_GUILD_ID;
const SUPPORT_INVITE = process.env.DISCORD_SUPPORT_INVITE || 'https://discord.gg/fPYhUMvjAR';
const BOT_TOKEN = process.env.DISCORD_BOT_TOKEN;
const SITE_URL = process.env.SITE || 'https://cloudy.app';

// ======================== DATABASE ========================
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes('railway') || process.env.DATABASE_URL?.includes('neon') || process.env.DATABASE_URL?.includes('supabase')
    ? { rejectUnauthorized: false }
    : false
});

async function initDB() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS likes (
        project_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        PRIMARY KEY (project_id, user_id)
      );
      CREATE TABLE IF NOT EXISTS comments (
        id SERIAL PRIMARY KEY,
        project_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        username TEXT NOT NULL,
        avatar TEXT,
        content TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS organizations (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        owner_id TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS org_members (
        org_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        username TEXT NOT NULL,
        role TEXT DEFAULT 'member',
        PRIMARY KEY (org_id, user_id)
      );
      CREATE TABLE IF NOT EXISTS org_projects (
        org_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        PRIMARY KEY (org_id, project_id)
      );
    `);
    console.log('[Cloudy DB] Tables initialisées');
  } catch (err) {
    console.error('[Cloudy DB] Erreur init:', err.message);
  }
}
initDB();

// ======================== DISCORD BOT ========================
const pendingCodes = new Map();
const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.DirectMessages],
  partials: ['CHANNEL']
});
client.once('clientReady', () => console.log(`[Cloudy Bot] ${client.user.tag}`));
client.login(BOT_TOKEN).catch(err => console.error('[Cloudy Bot]', err.message));

// ======================== CONFIG API ========================
app.get('/api/config', (_, res) => {
  res.json({ ok: true, siteUrl: SITE_URL });
});

// ======================== AUTH ========================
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
    pendingCodes.set(discordId, {
      code, expiresAt: Date.now() + 5 * 60 * 1000,
      username: user.username, avatar: user.displayAvatarURL({ size: 64 }),
      globalName: user.globalName || user.username
    });

    try {
      const dm = await user.createDM();
      await dm.send(`☁️ **Cloudy — Code de vérification**\n\nTon code : **\`${code}\`**\n\nExpire dans **5 minutes**. Ne le partage pas.`);
    } catch {
      return res.json({ ok: false, error: 'Impossible d\'envoyer un MP. Active les MPs depuis les membres du serveur.' });
    }
    return res.json({ ok: true, username: user.username, globalName: user.globalName || user.username, avatar: user.displayAvatarURL({ size: 64 }) });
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
  if (Date.now() > entry.expiresAt) { pendingCodes.delete(discordId); return res.json({ ok: false, error: 'Code expiré. Recommence.' }); }
  if (entry.code !== code.trim()) return res.json({ ok: false, error: 'Code incorrect.' });
  pendingCodes.delete(discordId);
  return res.json({
    ok: true, sessionToken: crypto.randomBytes(32).toString('hex'),
    user: { discordId, username: entry.username, globalName: entry.globalName, avatar: entry.avatar }
  });
});

// ======================== GITHUB PROXY ========================
app.get('/api/github/tree', async (req, res) => {
  const { owner, repo } = req.query;
  if (!owner || !repo) return res.json({ ok: false, error: 'owner/repo requis' });
  try {
    const headers = { 'Accept': 'application/vnd.github.v3+json', 'User-Agent': 'Cloudy-App' };
    if (process.env.GITHUB_TOKEN) headers['Authorization'] = `token ${process.env.GITHUB_TOKEN}`;

    const infoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, { headers });
    const info = await infoRes.json();
    if (info.message) return res.json({ ok: false, error: info.message });
    const branch = info.default_branch || 'main';

    const treeRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`, { headers });
    const treeData = await treeRes.json();
    if (treeData.message) return res.json({ ok: false, error: treeData.message });

    const files = (treeData.tree || []).filter(item => item.type === 'blob' && item.size < 300000);
    res.json({ ok: true, files, branch, repoName: info.name, description: info.description });
  } catch (e) {
    res.json({ ok: false, error: e.message });
  }
});

app.get('/api/github/file', async (req, res) => {
  const { owner, repo, path: filePath } = req.query;
  if (!owner || !repo || !filePath) return res.json({ ok: false, error: 'params requis' });
  try {
    const headers = { 'Accept': 'application/vnd.github.v3+json', 'User-Agent': 'Cloudy-App' };
    if (process.env.GITHUB_TOKEN) headers['Authorization'] = `token ${process.env.GITHUB_TOKEN}`;
    const r = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${filePath}`, { headers });
    const data = await r.json();
    if (data.message) return res.json({ ok: false, error: data.message });
    res.json({ ok: true, content: data.content, encoding: data.encoding });
  } catch (e) {
    res.json({ ok: false, error: e.message });
  }
});

// ======================== LIKES ========================
app.get('/api/likes/:projectId', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT count(*) as count FROM likes WHERE project_id=$1', [req.params.projectId]);
    const myId = req.headers['x-user-id'];
    let liked = false;
    if (myId) {
      const r = await pool.query('SELECT 1 FROM likes WHERE project_id=$1 AND user_id=$2', [req.params.projectId, myId]);
      liked = r.rowCount > 0;
    }
    res.json({ ok: true, count: parseInt(rows[0].count), liked });
  } catch (e) { res.json({ ok: true, count: 0, liked: false }); }
});

app.post('/api/likes/:projectId', async (req, res) => {
  const { userId } = req.body;
  if (!userId) return res.json({ ok: false, error: 'Non authentifié' });
  try {
    const existing = await pool.query('SELECT 1 FROM likes WHERE project_id=$1 AND user_id=$2', [req.params.projectId, userId]);
    if (existing.rowCount > 0) {
      await pool.query('DELETE FROM likes WHERE project_id=$1 AND user_id=$2', [req.params.projectId, userId]);
    } else {
      await pool.query('INSERT INTO likes(project_id, user_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [req.params.projectId, userId]);
    }
    const { rows } = await pool.query('SELECT count(*) as count FROM likes WHERE project_id=$1', [req.params.projectId]);
    res.json({ ok: true, liked: existing.rowCount === 0, count: parseInt(rows[0].count) });
  } catch (e) { res.json({ ok: false, error: e.message }); }
});

// ======================== COMMENTS ========================
app.get('/api/comments/:projectId', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM comments WHERE project_id=$1 ORDER BY created_at DESC LIMIT 50',
      [req.params.projectId]
    );
    res.json({ ok: true, comments: rows });
  } catch (e) { res.json({ ok: true, comments: [] }); }
});

app.post('/api/comments/:projectId', async (req, res) => {
  const { userId, username, avatar, content } = req.body;
  if (!userId || !content?.trim()) return res.json({ ok: false, error: 'Données manquantes' });
  try {
    const { rows } = await pool.query(
      'INSERT INTO comments(project_id, user_id, username, avatar, content) VALUES($1,$2,$3,$4,$5) RETURNING *',
      [req.params.projectId, userId, username, avatar || '', content.trim().slice(0, 500)]
    );
    res.json({ ok: true, comment: rows[0] });
  } catch (e) { res.json({ ok: false, error: e.message }); }
});

app.delete('/api/comments/:id', async (req, res) => {
  const { userId } = req.body;
  try {
    const { rows } = await pool.query('SELECT user_id FROM comments WHERE id=$1', [req.params.id]);
    if (!rows.length || rows[0].user_id !== userId) return res.json({ ok: false, error: 'Non autorisé' });
    await pool.query('DELETE FROM comments WHERE id=$1', [req.params.id]);
    res.json({ ok: true });
  } catch (e) { res.json({ ok: false, error: e.message }); }
});

// ======================== ORGANIZATIONS ========================
app.get('/api/orgs', async (req, res) => {
  const userId = req.headers['x-user-id'];
  if (!userId) return res.json({ ok: false, error: 'Non authentifié' });
  try {
    const { rows } = await pool.query(
      `SELECT o.* FROM organizations o
       LEFT JOIN org_members m ON m.org_id = o.id
       WHERE o.owner_id=$1 OR m.user_id=$1
       ORDER BY o.created_at DESC`,
      [userId]
    );
    res.json({ ok: true, orgs: rows });
  } catch (e) { res.json({ ok: true, orgs: [] }); }
});

app.post('/api/orgs', async (req, res) => {
  const { userId, name, description } = req.body;
  if (!userId || !name) return res.json({ ok: false, error: 'Données manquantes' });
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2);
  try {
    const { rows } = await pool.query(
      'INSERT INTO organizations(id, name, description, owner_id) VALUES($1,$2,$3,$4) RETURNING *',
      [id, name.trim(), description?.trim() || '', userId]
    );
    res.json({ ok: true, org: rows[0] });
  } catch (e) { res.json({ ok: false, error: e.message }); }
});

app.delete('/api/orgs/:id', async (req, res) => {
  const { userId } = req.body;
  try {
    const { rows } = await pool.query('SELECT owner_id FROM organizations WHERE id=$1', [req.params.id]);
    if (!rows.length || rows[0].owner_id !== userId) return res.json({ ok: false, error: 'Non autorisé' });
    await pool.query('DELETE FROM org_members WHERE org_id=$1', [req.params.id]);
    await pool.query('DELETE FROM org_projects WHERE org_id=$1', [req.params.id]);
    await pool.query('DELETE FROM organizations WHERE id=$1', [req.params.id]);
    res.json({ ok: true });
  } catch (e) { res.json({ ok: false, error: e.message }); }
});

app.get('/api/orgs/:id/projects', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT project_id FROM org_projects WHERE org_id=$1', [req.params.id]);
    res.json({ ok: true, projectIds: rows.map(r => r.project_id) });
  } catch (e) { res.json({ ok: true, projectIds: [] }); }
});

app.post('/api/orgs/:id/projects', async (req, res) => {
  const { projectId } = req.body;
  if (!projectId) return res.json({ ok: false });
  try {
    await pool.query('INSERT INTO org_projects(org_id, project_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [req.params.id, projectId]);
    res.json({ ok: true });
  } catch (e) { res.json({ ok: false }); }
});

app.delete('/api/orgs/:id/projects/:projectId', async (req, res) => {
  try {
    await pool.query('DELETE FROM org_projects WHERE org_id=$1 AND project_id=$2', [req.params.id, req.params.projectId]);
    res.json({ ok: true });
  } catch (e) { res.json({ ok: false }); }
});

app.get('/api/health', (_, res) => res.json({ ok: true }));

app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

const PORT = 5000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`[Cloudy] Serveur démarré sur le port ${PORT}`);
});
