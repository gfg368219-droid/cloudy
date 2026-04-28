# Cloudy - Agent Skills Repository

## Overview
A curated library of agent skills and configuration instructions for the Replit AI ecosystem. This repository contains Markdown-based skill definitions used by AI agents to handle specialized tasks.

## Project Structure
- `.local/skills/` — Core agent skills (database, deployment, canvas, delegation, etc.)
- `.local/secondary_skills/` — Specialized task skills (ad-creative, SEO auditing, legal contracts, etc.)
- `index.html` — Landing page served on port 5000

## Running the App
The project serves a static HTML landing page using Python's built-in HTTP server.

**Workflow:** "Start application"
**Command:** `python3 -m http.server 5000 --bind 0.0.0.0`
**Port:** 5000

## Deployment
Configured as a static site deployment with `publicDir: "."`.
