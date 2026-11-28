# StreamFX NuanceLabs AI add-on

Created by **@imjonesauthor**.

## What it adds
- A compact browser control page at `http://localhost:3000/nuance/`.
- Reading modes: read all comments, manually approve selected comments, or conversational AI replies.
- Persona selection: Sam, Sonia or Mira.
- Saved settings and expressiveness / queue controls.
- A separate OBS browser-source mode: `http://localhost:3000/nuance/?overlay=1`.
- TikTok chat forwarding through the existing StreamFX Socket.IO server.
- Server-side NuanceLabs session-token creation. The API key is never sent to the browser.

## Install
1. Extract this ZIP into the root of your StreamFX folder (the folder containing `server.js` and `index.html`).
2. Open Git Bash in that folder.
3. Run:
   ```bash
   node install-nuance-addon.js
   ```
4. Restart StreamFX:
   ```bash
   npm start
   ```
5. Open `http://localhost:3000/nuance/`.
6. Paste your NuanceLabs API key, choose a reading mode and avatar, then save.
7. Connect StreamFX to your TikTok LIVE as usual, then start the AI session.

## OBS
Add a Browser Source:
- URL: `http://localhost:3000/nuance/?overlay=1`
- Width / height: choose the size you want (e.g. 1080 × 1920 for vertical live).
- The page background is transparent outside the avatar video. The persona video itself may have its own background depending on the NuanceLabs deployment/persona.
- Click **START AVATAR** using OBS's Interact feature. The live SDK may request microphone permission; the add-on mutes the input after connecting.

Only run one Nuance session at a time to avoid unnecessary session usage. The control page and OBS overlay page each create their own session if both are started.

## Important notes
- NuanceLabs API keys are stored locally in `bound_users/nuance_settings.json`. The installer adds this file to `.gitignore`; do not remove that ignore rule or commit the file.
- The Nuance JavaScript SDK is loaded from `esm.sh` in the browser, so the PC needs internet access.
- NuanceLabs account access, API credits, regional availability and service capacity are controlled by NuanceLabs.
- Persona selection is fixed when a session starts. Save a new persona and restart the session to apply it.
- "Selected comments only" puts comments into a manual approval list. "Read all comments" queues every comment up to the configured queue limit. "Conversational replies" asks the persona to respond to each queued viewer comment.
- The page listens for TikTok's `chat` event. The exact fields supplied by the connector can vary by connector version; the add-on accepts `comment` or `text` and `uniqueId` or `nickname`.
- The existing StreamFX dashboard and alert events are left in place; the installer only adds a dashboard button, static route, Nuance API endpoints and a TikTok chat listener.

## Uninstall
1. Remove the `nuance-addon` folder.
2. Remove the marked `STREAMFX_NUANCE_ADDON` static route, the block between `STREAMFX_NUANCE_ADDON_BEGIN` and `STREAMFX_NUANCE_ADDON_END`, and the marked TikTok chat listener from `server.js`.
3. Remove the `OPEN NUANCE AI` button marked `STREAMFX_NUANCE_ADDON_LINK` from `index.html`.
4. Keep or delete `bound_users/nuance_settings.json` as desired. It contains the local API key.
5. Remove `/bound_users/nuance_settings.json` from `.gitignore` only if you deleted the settings file and no longer need the protection.
