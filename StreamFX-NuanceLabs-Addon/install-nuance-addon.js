// StreamFX NuanceLabs add-on installer
// Run from the StreamFX repository root: node install-nuance-addon.js
// Created by @imjonesauthor

const fs = require("fs");
const path = require("path");

const root = process.cwd();
const serverPath = path.join(root, "server.js");
const dashboardPath = path.join(root, "index.html");
const addonSource = path.join(__dirname, "nuance-addon");
const addonTarget = path.join(root, "nuance-addon");

function fail(message) {
    console.error("\nStreamFX Nuance add-on installer: " + message);
    process.exit(1);
}

if (!fs.existsSync(serverPath) || !fs.existsSync(dashboardPath)) {
    fail("Run this installer from the StreamFX repository root (the folder containing server.js and index.html).");
}
if (!fs.resolve && !fs.existsSync(addonSource)) {
    fail("The nuance-addon folder is missing beside this installer. Extract the complete package first.");
}
if (!fs.existsSync(addonSource)) {
    fail("The nuance-addon folder is missing beside this installer. Extract the complete package first.");
}

let server = fs.readFileSync(serverPath, "utf8");
let dashboard = fs.readFileSync(dashboardPath, "utf8");
const newline = server.includes("\r\n") ? "\r\n" : "\n";
const dashboardNewline = dashboard.includes("\r\n") ? "\r\n" : "\n";

const hasServerMarker = server.includes("STREAMFX_NUANCE_ADDON_BEGIN");
const hasDashboardMarker = dashboard.includes("STREAMFX_NUANCE_ADDON_LINK");

if (!hasServerMarker) {
    const staticAnchor = "app.use(express.static(__dirname));";
    const settingsPathAnchor = "const defaultSettingsPath = path.join(boundUsersDir, 'default_settings.json');";
    const settingsLoadAnchor = "let defaultSettings = loadJSON(defaultSettingsPath);";
    const apiAnchor = "// APIs";
    const alertAnchor = "socket.on('trigger_alert',";
    const chatAnchor = "io.emit('status_update', 'Connected to @' + username);";

    for (const [name, anchor] of [
        ["static-file middleware", staticAnchor],
        ["settings path", settingsPathAnchor],
        ["settings loader", settingsLoadAnchor],
        ["API section", apiAnchor],
        ["alert socket handler", alertAnchor],
        ["TikTok connection status event", chatAnchor]
    ]) {
        if (!server.includes(anchor)) fail(`Could not find the ${name} in server.js. No files were changed.`);
    }

    const apiBlock = `// STREAMFX_NUANCE_ADDON_BEGIN
const allowedNuancePersonas = new Set(["sam", "sonia", "mira"]);
const allowedCommentModes = new Set(["all", "selected", "interactive"]);

app.get("/api/nuance-settings", (req, res) => {
    res.json({
        configured: Boolean(nuanceSettings.apiKey),
        commentMode: allowedCommentModes.has(nuanceSettings.commentMode) ? nuanceSettings.commentMode : "all",
        persona: allowedNuancePersonas.has(nuanceSettings.persona) ? nuanceSettings.persona : "sam",
        expressiveness: Number.isFinite(Number(nuanceSettings.expressiveness)) ? Math.max(0, Math.min(2, Number(nuanceSettings.expressiveness))) : 1,
        maxQueue: Number.isFinite(Number(nuanceSettings.maxQueue)) ? Math.max(1, Math.min(50, Number(nuanceSettings.maxQueue))) : 15
    });
});

app.post("/api/nuance-settings", (req, res) => {
    const body = req.body || {};
    const next = { ...nuanceSettings };
    if (typeof body.apiKey === "string" && body.apiKey.trim()) next.apiKey = body.apiKey.trim();
    if (body.clearApiKey === true) next.apiKey = "";
    if (allowedCommentModes.has(body.commentMode)) next.commentMode = body.commentMode;
    if (allowedNuancePersonas.has(body.persona)) next.persona = body.persona;
    if (body.expressiveness !== undefined) {
        const value = Number(body.expressiveness);
        if (Number.isFinite(value)) next.expressiveness = Math.max(0, Math.min(2, value));
    }
    if (body.maxQueue !== undefined) {
        const value = Number(body.maxQueue);
        if (Number.isFinite(value)) next.maxQueue = Math.max(1, Math.min(50, Math.round(value)));
    }
    nuanceSettings = next;
    fs.writeFileSync(nuanceSettingsPath, JSON.stringify(nuanceSettings, null, 2), { mode: 0o600 });
    res.json({ success: true, configured: Boolean(nuanceSettings.apiKey) });
});

app.post("/api/nuance-token", async (req, res) => {
    if (!nuanceSettings.apiKey) return res.status(400).json({ error: "Add your NuanceLabs API key in the Nuance AI settings first." });
    const persona = allowedNuancePersonas.has(req.body && req.body.persona) ? req.body.persona : (allowedNuancePersonas.has(nuanceSettings.persona) ? nuanceSettings.persona : "sam");
    const expressiveness = Number.isFinite(Number(nuanceSettings.expressiveness)) ? Math.max(0, Math.min(2, Number(nuanceSettings.expressiveness))) : 1;
    try {
        const response = await fetch("https://api.nuancelabs.ai/session-tokens", {
            method: "POST",
            headers: {
                "Authorization": "Bearer " + nuanceSettings.apiKey,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                interface: "nuance_live",
                personality: {
                    persona_id: persona,
                    system_prompt: "You are the friendly, quick-witted AI co-host for a TikTok livestream. Speak naturally and clearly, keep replies concise, and never claim to be human. You are reading viewer comments supplied by StreamFX."
                },
                interface_setup: { video: { input: { camera: false } }, runtime_tools: { end_call: false } },
                expressiveness,
                end_user_id: "streamfx-local"
            })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) return res.status(response.status).json({ error: data.detail || data.message || "NuanceLabs rejected the session request.", code: data.code || null });
        if (!data.token) return res.status(502).json({ error: "NuanceLabs did not return a session token." });
        res.json({ token: data.token, warnings: data.warnings || [] });
    } catch (error) {
        res.status(502).json({ error: "Could not reach NuanceLabs: " + error.message });
    }
});
// STREAMFX_NUANCE_ADDON_END

`;

    // Insert the static route after the existing root static middleware.
    server = server.replace(
        staticAnchor,
        staticAnchor + newline + 'app.use("/nuance", express.static(path.join(__dirname, "nuance-addon"))); // STREAMFX_NUANCE_ADDON'
    );

    // Add the settings path adjacent to the existing settings path.
    server = server.replace(
        settingsPathAnchor,
        settingsPathAnchor + newline + 'const nuanceSettingsPath = path.join(boundUsersDir, "nuance_settings.json");'
    );

    // Load the add-on settings after the existing settings have been loaded.
    server = server.replace(
        settingsLoadAnchor,
        settingsLoadAnchor + newline + 'let nuanceSettings = loadJSON(nuanceSettingsPath);'
    );

    // Insert routes immediately before the existing APIs comment. String matching is
    // deliberately independent of LF/CRLF line endings.
    server = server.replace(apiAnchor, apiBlock + apiAnchor);

    // Relay approved comments to the separate overlay. Insert before the existing
    // trigger-alert handler so we do not depend on its exact indentation/line endings.
    server = server.replace(
        alertAnchor,
        `socket.on('nuance_approve_comment', (data) => {
            if (!data || typeof data.comment !== 'string') return;
            io.emit('nuance_approved_comment', {
                username: String(data.username || 'viewer').slice(0, 80),
                comment: data.comment.trim().slice(0, 500)
            });
        });

        ` + alertAnchor
    );

    // Add the TikTok chat relay directly after the connection status emit.
    server = server.replace(
        chatAnchor,
        chatAnchor + newline + `
            // Forward TikTok chat to the optional NuanceLabs add-on.
            tiktokConnection.on('chat', (d) => {
                const comment = String(d.comment || d.text || '').trim();
                if (!comment) return;
                io.emit('tiktok_chat', {
                    username: String(d.uniqueId || d.nickname || 'viewer').slice(0, 80),
                    comment: comment.slice(0, 500)
                });
            });`
    );
}

if (!hasDashboardMarker) {
    const dashboardAnchor = `<button onclick="document.getElementById('rankModal').style.display='block'" class="btn-gold">VIEW RANK SYSTEM</button>`;
    if (!dashboard.includes(dashboardAnchor)) {
        fail("Could not find the Rank System button in index.html. No files were changed.");
    }
    dashboard = dashboard.replace(
        dashboardAnchor,
        dashboardAnchor + dashboardNewline + '<button onclick="window.open(\'/nuance/\', \'_blank\')" class="btn-blue">OPEN NUANCE AI</button> <!-- STREAMFX_NUANCE_ADDON_LINK -->'
    );
}

// Prepare all changes first. Keep timestamped backups before writing originals.
const backupSuffix = ".before-nuance-" + new Date().toISOString().replace(/[:.]/g, "-");
fs.copyFileSync(serverPath, serverPath + backupSuffix);
fs.copyFileSync(dashboardPath, dashboardPath + backupSuffix);

fs.mkdirSync(addonTarget, { recursive: true });
for (const name of fs.readdirSync(addonSource)) {
    const source = path.join(addonSource, name);
    const target = path.join(addonTarget, name);
    if (fs.statSync(source).isFile()) fs.copyFileSync(source, target);
}

const gitignorePath = path.join(root, ".gitignore");
let gitignore = fs.existsSync(gitignorePath) ? fs.readFileSync(gitignorePath, "utf8") : "";
if (!gitignore.split(/\r?\n/).includes("/bound_users/nuance_settings.json")) {
    gitignore += (gitignore.endsWith("\n") || gitignore.length === 0 ? "" : "\n") + "/bound_users/nuance_settings.json\n";
}
fs.writeFileSync(gitignorePath, gitignore);
fs.writeFileSync(serverPath, server);
fs.writeFileSync(dashboardPath, dashboard);

console.log("\nNuanceLabs add-on files installed into StreamFX.");
console.log("Backups of server.js and index.html were created beside the originals.");
console.log("1. Restart StreamFX.");
console.log("2. Open http://localhost:3000/nuance/");
console.log("3. Configure the NuanceLabs API key in the add-on settings.");
console.log("4. OBS Browser Source: http://localhost:3000/nuance/?overlay=1");
console.log("Note: the NuanceLabs API/session configuration still needs confirmation against the current NuanceLabs account/API documentation.");
console.log("Created by @imjonesauthor");
