# Cloudy — Documentation

## Description
Plateforme de hosting de projets (style Replit) avec authentification Discord, éditeur de code, déploiement simulé, profil, et page de découverte.

## Stack
- **Frontend** : HTML/CSS/JS vanilla (index.html) — SPA complète
- **Backend** : Express.js + discord.js v14 (server.js)
- **Stockage** : localStorage (côté client)
- **Auth** : Discord ID + code 6 chiffres via bot DM

## Architecture
- Un seul serveur Express sur le port 5000 sert à la fois :
  - Les fichiers statiques (`express.static(.)`)
  - Les routes API (`/api/discord/send-code`, `/api/discord/verify-code`, `/api/health`)
- Plus besoin de serveur Python séparé

## Workflows
- **Start application** : `node server.js` (port 5000, le seul workflow actif)

## Variables d'environnement / Secrets
- `DISCORD_BOT_TOKEN` — token du bot Manager#9009
- `DISCORD_GUILD_ID` — ID du serveur support (1498598089878016111)
- `DISCORD_SUPPORT_INVITE` — lien d'invitation (https://discord.gg/fPYhUMvjAR)

## Fonctionnalités
### Authentification Discord
1. Utilisateur entre son Discord ID (17-20 chiffres)
2. Bot vérifie l'appartenance au serveur support
3. Si pas membre → affiche bouton "Rejoindre le serveur"
4. Si membre → envoie un code 6 chiffres en MP Discord (expire 5 min)
5. L'utilisateur saisit le code → connexion + session

### Dashboard
- Grille de projets de l'utilisateur (owner)
- Recherche live
- Badges : public/privé, en ligne, owner, premium

### Page projet (onglets)
- **Aperçu** — stats, description, tags, URL de déploiement
- **Variables** — variables d'environnement (CRUD complet, valeurs masquées)
- **Logs** — historique d'activité du projet (créé, modifié, déployé...)
- **Paramètres** — slug/URL, visibilité, fonctionnalités premium, zone danger (suppression)

### Éditeur de code
- Arborescence avec dossiers et fichiers
- Onglets multi-fichiers
- Sauvegarde manuelle (Ctrl+S) et bouton
- Support indentation Tab
- Barre de statut (langue, lignes, état sauvegarde)
- Création/renommage/suppression de fichiers et dossiers

### GitHub Clone
- Saisie URL GitHub + nom/description/visibilité
- Simulation de clonage → projet ajouté au dashboard

### Profil
- Avatar Discord affiché
- Lien de profil personnalisé (validé et corrigé avec discordId comme clé)

### Découvrir
- Tous les projets publics, filtrable par recherche

### Déploiement
- Animation de déploiement en étapes
- Génère une URL `*.cloudy.app` simulée
- URL stockée dans le projet + log ajouté

## Icônes
Toutes les icônes sont des SVG inline (aucun emoji OS). Système d'icônes custom via SVG strings.

## Corrections apportées
- **Routing API** : Express sur port 5000, plus Python http.server. Les fetch `/api/...` fonctionnent correctement.
- **Lien profil** : Utilise `currentUser.discordId` comme clé dans users (plus `username`).
- **GitHub clone** : Feedback visuel + navigation après clonage.
- **Icônes** : Remplacées par SVG custom partout.
