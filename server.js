const fs = require('fs');
const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http, { cors: { origin: "*" } });
const { WebcastPushConnection } = require('tiktok-live-connector');
const path = require('path');
const { exec } = require('child_process');

app.use(express.static(__dirname));
app.use("/nuance", express.static(path.join(__dirname, "nuance-addon")));
app.use("/tts", express.static(path.join(__dirname, "tts")));
app.use(express.static('public'));
app.use(express.json());

// Directories
const boundUsersDir = path.join(__dirname, 'bound_users');
const giftDir = path.join(__dirname, 'gifts');
const soundsDir = path.join(__dirname, 'sounds');
const giftSoundsDir = path.join(__dirname, 'gift_sounds');
const overlaysDir = path.join(__dirname, 'overlays');

[boundUsersDir, giftDir, soundsDir, giftSoundsDir, overlaysDir].forEach(dir => {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

// Paths
const userBindingsPath = path.join(boundUsersDir, 'bindings.json');
const giftBindingsPath = path.join(boundUsersDir, 'gift_bindings.json');
const userImagesPath = path.join(boundUsersDir, 'user_images.json');
const giftImagesPath = path.join(boundUsersDir, 'gift_images.json');
const defaultSettingsPath = path.join(boundUsersDir, 'default_settings.json');
const nuanceSettingsPath = path.join(boundUsersDir, 'nuance_settings.json');
const ttsSettingsPath = path.join(boundUsersDir, 'tts_settings.json');
const giftsTxtPath = path.join(giftDir, 'gifts.txt');
const joinedUsersPath = path.join(boundUsersDir, 'users.txt');

// Load JSON safely
const loadJSON = (filePath) => {
    try {
        return fs.existsSync(filePath)
            ? JSON.parse(fs.readFileSync(filePath, 'utf8'))
            : {};
    } catch (e) {
        console.error("Could not load JSON:", filePath, e.message);
        return {};
    }
};

let userBindings = loadJSON(userBindingsPath);
let giftBindings = loadJSON(giftBindingsPath);
let userImages = loadJSON(userImagesPath);
let giftImages = loadJSON(giftImagesPath);
let defaultSettings = loadJSON(defaultSettingsPath);
let nuanceSettings = loadJSON(nuanceSettingsPath);

// Native TTS settings
function normaliseTTSSettings(data) {
    const source = data && typeof data === "object" ? data : {};
    const users = source.users && typeof source.users === "object"
        ? source.users
        : {};

    const cleanUsers = {};

    for (const [name, value] of Object.entries(users)) {
        const key = String(name).toLowerCase().trim().slice(0, 80);
        if (!key || !value || typeof value !== "object") continue;

        cleanUsers[key] = {
            enabled: value.enabled !== false,
            voice: typeof value.voice === "string"
                ? value.voice.slice(0, 200)
                : ""
        };
    }

    return {
        enabled: source.enabled === true,
        defaultVoice: typeof source.defaultVoice === "string"
            ? source.defaultVoice.slice(0, 200)
            : "",
        rate: Math.max(0.5, Math.min(2, Number(source.rate) || 1)),
        pitch: Math.max(0, Math.min(2, Number(source.pitch) || 1)),
        volume: Math.max(0, Math.min(1,
            source.volume === undefined ? 1 : Number(source.volume))),
        users: cleanUsers
    };
}

let ttsSettings = normaliseTTSSettings(loadJSON(ttsSettingsPath));

// Windows OneCore TTS bridge - @imjonesauthor
let windowsTTSModule = null;
let windowsTTSLoadError = null;
let ttsQueue = Promise.resolve();

async function getWindowsTTS() {
    if (windowsTTSModule) return windowsTTSModule;
    if (windowsTTSLoadError) throw windowsTTSLoadError;

    try {
        // Dynamic import allows this CommonJS server.js to load the ESM package.
        windowsTTSModule = await import('@echogarden/windows-media-tts');
        if (typeof windowsTTSModule.getVoiceList !== 'function' ||
            typeof windowsTTSModule.synthesize !== 'function') {
            throw new Error('Windows Media TTS package did not expose its expected API.');
        }
        return windowsTTSModule;
    } catch (error) {
        windowsTTSLoadError = error;
        throw error;
    }
}

async function getWindowsVoiceList() {
    const tts = await getWindowsTTS();
    return tts.getVoiceList().map(voice => ({
        name: voice.displayName || voice.name || voice.description || voice.id,
        language: voice.language || '',
        description: voice.description || '',
        id: voice.id || ''
    })).filter(voice => voice.name);
}

function resolveTTSVoice(requestedVoice, voices) {
    if (!requestedVoice) return undefined;
    const wanted = String(requestedVoice).toLowerCase();
    const match = voices.find(voice =>
        voice.name.toLowerCase() === wanted ||
        voice.description.toLowerCase() === wanted ||
        voice.id.toLowerCase() === wanted
    );
    return match ? match.name : requestedVoice;
}

function queueWindowsSpeech({ text, voice, rate, pitch, volume, targetSocketId, username }) {
    const cleanText = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 250);
    if (!cleanText) return Promise.resolve();

    // Keep the queue bounded so a fast chat cannot build an unlimited backlog.
    if (ttsQueueLength >= 12) {
        console.warn('[StreamFX TTS] Speech queue full; dropping newest item.');
        return Promise.resolve();
    }

    ttsQueueLength += 1;
    ttsQueue = ttsQueue.then(async () => {
        try {
            const tts = await getWindowsTTS();
            const voices = await getWindowsVoiceList();
            const selectedVoice = resolveTTSVoice(voice, voices);
            const result = tts.synthesize(cleanText, {
                ...(selectedVoice ? { voiceName: selectedVoice } : {}),
                speakingRate: Math.max(0.5, Math.min(2, Number(rate) || 1)),
                audioPitch: Math.max(0, Math.min(2, Number(pitch) || 1)),
                enableSsml: false
            });

            if (!result || !result.audioData) {
                throw new Error('Windows speech engine returned no audio data.');
            }

            const payload = {
                audio: Buffer.from(result.audioData).toString('base64'),
                volume: Math.max(0, Math.min(1, Number(volume ?? 1))),
                username: String(username || '').slice(0, 80)
            };

            if (targetSocketId) {
                io.to(targetSocketId).emit('tts_audio', payload);
            } else {
                io.emit('tts_audio', payload);
            }
        } catch (error) {
            console.error('[StreamFX TTS] Synthesis failed:', error.message);
            const payload = { message: error.message || 'Windows TTS synthesis failed.' };
            if (targetSocketId) {
                io.to(targetSocketId).emit('tts_error', payload);
            } else {
                io.emit('tts_error', payload);
            }
        } finally {
            ttsQueueLength = Math.max(0, ttsQueueLength - 1);
        }
    }).catch(error => {
        console.error('[StreamFX TTS] Queue error:', error.message);
        ttsQueueLength = Math.max(0, ttsQueueLength - 1);
    });

    return ttsQueue;
}
let ttsQueueLength = 0;

function speakTikTokComment(username, comment) {
    if (!ttsSettings.enabled) return;

    const key = String(username || '').toLowerCase();
    const userSettings = ttsSettings.users[key];

    if (userSettings && userSettings.enabled === false) return;

    const selectedVoice = userSettings && userSettings.voice
        ? userSettings.voice
        : ttsSettings.defaultVoice;

    queueWindowsSpeech({
        text: comment,
        voice: selectedVoice,
        rate: ttsSettings.rate,
        pitch: ttsSettings.pitch,
        volume: ttsSettings.volume,
        username
    });
}


// User list helper
const addAndSortUser = (username) => {
    if (!username) return;

    const cleanUser = username.trim();
    let users = [];

    if (fs.existsSync(joinedUsersPath)) {
        users = fs.readFileSync(joinedUsersPath, 'utf8')
            .split('\n')
            .map(u => u.trim())
            .filter(Boolean);
    }

    if (!users.map(u => u.toLowerCase()).includes(cleanUser.toLowerCase())) {
        users.push(cleanUser);
        users.sort((a, b) => a.localeCompare(b, undefined, {
            sensitivity: 'accent'
        }));
        fs.writeFileSync(joinedUsersPath, users.join('\n') + '\n');
    }
};

// Gift list helper
const addAndSortGift = (giftName) => {
    if (!giftName) return;

    const cleanGift = giftName.trim();
    let gifts = [];

    if (fs.existsSync(giftsTxtPath)) {
        gifts = fs.readFileSync(giftsTxtPath, 'utf8')
            .split('\n')
            .map(g => g.trim())
            .filter(Boolean);
    }

    if (!gifts.map(g => g.toLowerCase()).includes(cleanGift.toLowerCase())) {
        gifts.push(cleanGift);
        gifts.sort((a, b) => a.localeCompare(b, undefined, {
            sensitivity: 'accent'
        }));
        fs.writeFileSync(giftsTxtPath, gifts.join('\n') + '\n');
    }
};

let tiktokConnection = null;

// Socket connections
io.on('connection', (socket) => {
    socket.on('SYNC_USER_BINDINGS', (data) => {
        if (!data || typeof data !== 'object') return;
        userBindings = data;
        fs.writeFileSync(userBindingsPath, JSON.stringify(data, null, 2));
    });

    socket.on('SYNC_GIFT_BINDINGS', (data) => {
        if (!data || typeof data !== 'object') return;
        giftBindings = data;
        fs.writeFileSync(giftBindingsPath, JSON.stringify(data, null, 2));
    });

    socket.on('SYNC_USER_IMAGES', (data) => {
        if (!data || typeof data !== 'object') return;
        userImages = data;
        fs.writeFileSync(userImagesPath, JSON.stringify(data, null, 2));
    });

    socket.on('SYNC_GIFT_IMAGES', (data) => {
        if (!data || typeof data !== 'object') return;
        giftImages = data;
        fs.writeFileSync(giftImagesPath, JSON.stringify(data, null, 2));
    });

    socket.on('SYNC_DEFAULT_SETTINGS', (data) => {
        if (!data || typeof data !== 'object') return;
        defaultSettings = data;
        fs.writeFileSync(defaultSettingsPath, JSON.stringify(data, null, 2));
    });

    socket.on('nuance_approve_comment', (data) => {
        if (!data || typeof data.comment !== 'string') return;

        io.emit('nuance_approved_comment', {
            username: String(data.username || 'viewer').slice(0, 80),
            comment: data.comment.trim().slice(0, 500)
        });
    });

    socket.on('trigger_alert', (data) => {
        io.emit('trigger_alert', data);
    });

    socket.on('tts_preview', (data) => {
        if (!data || typeof data.text !== 'string') return;
        const requestedVoice = typeof data.voice === 'string' ? data.voice : '';
        queueWindowsSpeech({
            text: data.text,
            voice: requestedVoice || ttsSettings.defaultVoice,
            rate: ttsSettings.rate,
            pitch: ttsSettings.pitch,
            volume: ttsSettings.volume,
            targetSocketId: socket.id,
            username: 'Preview'
        });
    });

    socket.on('CONNECT_TIKTOK', async (username) => {
        if (tiktokConnection) {
            try {
                tiktokConnection.removeAllListeners();
                await tiktokConnection.disconnect();
            } catch (e) {
                console.log("Cleanup error:", e);
            }
        }

        try {
            tiktokConnection = new WebcastPushConnection(username);
            await tiktokConnection.connect();

            io.emit('status_update', 'Connected to @' + username);

            // TikTok comments: NuanceLabs and native TTS
            tiktokConnection.on('chat', (d) => {
                const comment = String(d.comment || d.text || '').trim();
                if (!comment) return;

                const chatData = {
                    username: String(d.uniqueId || d.nickname || 'viewer').slice(0, 80),
                    comment: comment.slice(0, 500)
                };

                io.emit('tiktok_chat', chatData);

                io.emit('tts_chat', {
                    username: chatData.username,
                    comment: comment.slice(0, 250)
                });

                // Speak comments using the selected Windows OneCore voice.
                speakTikTokComment(chatData.username, comment.slice(0, 250));
            });

            // Gifts
            tiktokConnection.on('gift', (d) => {
                const giftName = d.giftName;
                const user = d.uniqueId;
                const avatar = d.profilePictureUrl || '';

                addAndSortGift(giftName);

                const soundFile = giftBindings[giftName];
                const imageUrl = giftImages[giftName] || avatar || '';

                io.emit('gift', {
                    giftName,
                    username: user,
                    avatar
                });

                io.emit('trigger_alert', {
                    username: user,
                    text: `Sent ${giftName}!`,
                    imageUrl,
                    soundUrl: soundFile
                        ? (soundFile.startsWith('http') || soundFile.startsWith('./')
                            ? soundFile
                            : `./gift_sounds/${soundFile}`)
                        : null
                });
            });

            // Follows
            tiktokConnection.on('follow', (d) => {
                const user = d.uniqueId;
                const avatar = d.profilePictureUrl || '';
                const soundFile = defaultSettings.defaultFollowSound || '';

                let imageUrl = defaultSettings.defaultImageUrl;

                if (!imageUrl || imageUrl === 'USE_AVATAR') {
                    imageUrl = avatar;
                }

                io.emit('follow', { username: user, avatar });

                io.emit('trigger_alert', {
                    username: user,
                    text: 'Followed the stream!',
                    imageUrl,
                    soundUrl: soundFile
                        ? (soundFile.startsWith('http') || soundFile.startsWith('./')
                            ? soundFile
                            : `./sounds/${soundFile}`)
                        : null
                });
            });

            // New members
            tiktokConnection.on('member', (d) => {
                const user = d.uniqueId;
                const avatar = d.profilePictureUrl || '';

                addAndSortUser(user);
                io.emit('member_join', { username: user, avatar });

                const lowerUser = user.toLowerCase();
                const soundFile = userBindings[lowerUser] ||
                    defaultSettings.defaultSound || '';

                let imageUrl = userImages[lowerUser];

                if (!imageUrl) {
                    imageUrl = defaultSettings.defaultImageUrl;
                    if (!imageUrl || imageUrl === 'USE_AVATAR') {
                        imageUrl = avatar;
                    }
                }

                if (soundFile || imageUrl) {
                    io.emit('trigger_alert', {
                        username: user,
                        text: 'Joined the stream!',
                        imageUrl,
                        soundUrl: soundFile
                            ? (soundFile.startsWith('http') || soundFile.startsWith('./')
                                ? soundFile
                                : `./sounds/${soundFile}`)
                            : null
                    });
                }
            });

        } catch (err) {
            console.error("TikTok connection error:", err);
            io.emit('status_update', 'Connection Failed');
            tiktokConnection = null;
        }
    });

    socket.on('DISCONNECT_TIKTOK', async () => {
        if (tiktokConnection) {
            try {
                tiktokConnection.removeAllListeners();
                await tiktokConnection.disconnect();
            } catch (e) {
                console.log("Disconnect error:", e);
            }

            tiktokConnection = null;
            io.emit('status_update', 'Disconnected');
        }
    });
});

// GitHub Auto-Sync API
app.post('/git-sync', (req, res) => {
    const timestamp = new Date().toISOString()
        .replace('T', ' ')
        .substring(0, 19);

    const cmd = `git add . && git commit -m "Auto-sync StreamFX Live (${timestamp})" || true; git push origin main`;

    exec(cmd, { cwd: __dirname }, (error, stdout, stderr) => {
        if (error && !stdout.includes('nothing to commit')) {
            return res.json({
                success: false,
                message: `Sync failed: ${stderr || error.message}`
            });
        }

        res.json({
            success: true,
            message: 'Successfully synced StreamFX Live folder to GitHub!'
        });
    });
});

// NuanceLabs add-on
const allowedNuancePersonas = new Set(["sam", "sonia", "mira"]);
const allowedCommentModes = new Set(["all", "selected", "interactive"]);

app.get("/api/nuance-settings", (req, res) => {
    res.json({
        configured: Boolean(nuanceSettings.apiKey),
        commentMode: allowedCommentModes.has(nuanceSettings.commentMode)
            ? nuanceSettings.commentMode : "all",
        persona: allowedNuancePersonas.has(nuanceSettings.persona)
            ? nuanceSettings.persona : "sam",
        expressiveness: Number.isFinite(Number(nuanceSettings.expressiveness))
            ? Math.max(0, Math.min(2, Number(nuanceSettings.expressiveness)))
            : 1,
        maxQueue: Number.isFinite(Number(nuanceSettings.maxQueue))
            ? Math.max(1, Math.min(50, Number(nuanceSettings.maxQueue)))
            : 15
    });
});

app.post("/api/nuance-settings", (req, res) => {
    const body = req.body || {};
    const next = { ...nuanceSettings };

    if (typeof body.apiKey === "string" && body.apiKey.trim()) {
        next.apiKey = body.apiKey.trim();
    }

    if (body.clearApiKey === true) next.apiKey = "";
    if (allowedCommentModes.has(body.commentMode)) next.commentMode = body.commentMode;
    if (allowedNuancePersonas.has(body.persona)) next.persona = body.persona;

    if (body.expressiveness !== undefined) {
        const value = Number(body.expressiveness);
        if (Number.isFinite(value)) {
            next.expressiveness = Math.max(0, Math.min(2, value));
        }
    }

    if (body.maxQueue !== undefined) {
        const value = Number(body.maxQueue);
        if (Number.isFinite(value)) {
            next.maxQueue = Math.max(1, Math.min(50, Math.round(value)));
        }
    }

    nuanceSettings = next;
    fs.writeFileSync(nuanceSettingsPath, JSON.stringify(nuanceSettings, null, 2), {
        mode: 0o600
    });

    res.json({
        success: true,
        configured: Boolean(nuanceSettings.apiKey)
    });
});

app.post("/api/nuance-token", async (req, res) => {
    if (!nuanceSettings.apiKey) {
        return res.status(400).json({
            error: "Add your NuanceLabs API key in the Nuance AI settings first."
        });
    }

    const persona = allowedNuancePersonas.has(req.body && req.body.persona)
        ? req.body.persona
        : (allowedNuancePersonas.has(nuanceSettings.persona)
            ? nuanceSettings.persona
            : "sam");

    const expressiveness = Number.isFinite(Number(nuanceSettings.expressiveness))
        ? Math.max(0, Math.min(2, Number(nuanceSettings.expressiveness)))
        : 1;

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
                interface_setup: {
                    video: { input: { camera: false } },
                    runtime_tools: { end_call: false }
                },
                expressiveness,
                end_user_id: "streamfx-local"
            })
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
            return res.status(response.status).json({
                error: data.detail || data.message ||
                    "NuanceLabs rejected the session request.",
                code: data.code || null
            });
        }

        if (!data.token) {
            return res.status(502).json({
                error: "NuanceLabs did not return a session token."
            });
        }

        res.json({ token: data.token, warnings: data.warnings || [] });

    } catch (error) {
        res.status(502).json({
            error: "Could not reach NuanceLabs: " + error.message
        });
    }
});

// Native StreamFX TTS voice discovery and settings API
app.get("/api/tts-voices", async (req, res) => {
    try {
        const voices = await getWindowsVoiceList();
        res.json({ success: true, voices });
    } catch (error) {
        res.status(503).json({
            success: false,
            error: error.message || 'Windows OneCore TTS is unavailable.',
            installCommand: 'npm install @echogarden/window-media-tts'
        });
    }
});

app.get("/api/tts-settings", (req, res) => {
    res.json(ttsSettings);
});

app.post("/api/tts-settings", (req, res) => {
    ttsSettings = normaliseTTSSettings(req.body);

    try {
        fs.writeFileSync(
            ttsSettingsPath,
            JSON.stringify(ttsSettings, null, 2),
            { mode: 0o600 }
        );

        io.emit("tts_settings_updated", ttsSettings);
        res.json({ success: true, settings: ttsSettings });

    } catch (error) {
        console.error("TTS settings save failed:", error);
        res.status(500).json({
            success: false,
            error: "Could not save TTS settings."
        });
    }
});

// Existing APIs
app.get('/get-user-bindings', (req, res) => res.json(userBindings));
app.get('/get-gift-bindings', (req, res) => res.json(giftBindings));
app.get('/get-user-images', (req, res) => res.json(userImages));
app.get('/get-gift-images', (req, res) => res.json(giftImages));
app.get('/get-default-settings', (req, res) => res.json(defaultSettings));

// Recursive GitHub repository traversal
async function fetchGitHubRepoAssets(dirPath = '', extensions) {
    let results = [];

    try {
        const response = await fetch(
            `https://api.github.com/repos/ianjonesauthor/StreamFX/contents/${dirPath}`,
            { headers: { 'User-Agent': 'StreamFX-Live-App' } }
        );

        if (response.ok) {
            const items = await response.json();

            if (Array.isArray(items)) {
                for (const item of items) {
                    if (item.type === 'file' && extensions.test(item.name)) {
                        results.push({
                            name: item.name,
                            path: item.path,
                            download_url: item.download_url
                        });
                    } else if (item.type === 'dir') {
                        const subItems = await fetchGitHubRepoAssets(
                            item.path,
                            extensions
                        );
                        results = results.concat(subItems);
                    }
                }
            }
        }
    } catch (e) {
        console.log(`GitHub API traversal error for ${dirPath}:`, e.message);
    }

    return results;
}

// Recursive local directory traversal
function getLocalRepoAssets(dir, extensions, baseDir = dir) {
    let results = [];

    try {
        if (!fs.existsSync(dir)) return results;

        const list = fs.readdirSync(dir);

        list.forEach(file => {
            const filePath = path.join(dir, file);
            const stat = fs.statSync(filePath);

            if (stat && stat.isDirectory()) {
                results = results.concat(
                    getLocalRepoAssets(filePath, extensions, baseDir)
                );
            } else if (extensions.test(file)) {
                const relativePath = path.relative(baseDir, filePath)
                    .replace(/\\/g, '/');

                if (!relativePath.startsWith('node_modules')) {
                    results.push({ name: file, relativePath });
                }
            }
        });

    } catch (e) {
        console.log("Local directory scan error:", e.message);
    }

    return results;
}

// Overlay and gift images
app.get('/get-overlay-images', async (req, res) => {
    let imageList = [];
    const extRegex = /\.(png|jpg|jpeg|gif|webp)$/i;

    try {
        const ghImages = await fetchGitHubRepoAssets('', extRegex);

        if (ghImages.length > 0) {
            imageList = ghImages.map(img => ({
                label: img.path,
                url: `https://raw.githubusercontent.com/ianjonesauthor/StreamFX/main/${img.path}`
            }));
        }

    } catch (e) {
        console.log("GitHub API image fetch fallback triggered:", e.message);
    }

    if (imageList.length === 0) {
        const localFiles = getLocalRepoAssets(__dirname, extRegex);

        imageList = localFiles.map(f => ({
            label: f.relativePath,
            url: `./${f.relativePath}`
        }));
    }

    imageList.sort((a, b) => a.label.localeCompare(b.label, undefined, {
        sensitivity: 'accent'
    }));

    res.json(imageList);
});

// Audio API helper
async function handleAudioFetch(req, res, targetFolder) {
    let audioList = [];
    const extRegex = /\.(mp3|m4a)$/i;

    try {
        const ghAudio = await fetchGitHubRepoAssets(targetFolder, extRegex);

        if (ghAudio.length > 0) {
            audioList = ghAudio.map(a => ({
                label: a.path,
                url: `https://raw.githubusercontent.com/ianjonesauthor/StreamFX/main/${a.path}`
            }));
        }

    } catch (e) {
        console.log(`GitHub API audio fetch fallback for ${targetFolder}:`, e.message);
    }

    if (audioList.length === 0) {
        const localDir = path.join(__dirname, targetFolder);
        const localFiles = getLocalRepoAssets(
            localDir,
            extRegex,
            path.join(__dirname)
        );

        audioList = localFiles.map(f => ({
            label: f.relativePath,
            url: `./${f.relativePath}`
        }));
    }

    audioList.sort((a, b) => a.label.localeCompare(b.label, undefined, {
        sensitivity: 'accent'
    }));

    res.json(audioList);
}

app.get('/get-sounds', async (req, res) => {
    await handleAudioFetch(req, res, 'sounds');
});

app.get('/get-gift-sounds', async (req, res) => {
    await handleAudioFetch(req, res, 'gift_sounds');
});

app.get('/get-gift-names', (req, res) => {
    fs.readFile(giftsTxtPath, 'utf8', (err, data) => {
        const gifts = data
            ? [...new Set(data.split('\n').map(g => g.trim()).filter(Boolean))]
            : [];

        gifts.sort((a, b) => a.localeCompare(b, undefined, {
            sensitivity: 'accent'
        }));

        res.json(gifts);
    });
});

app.get('/get-user-categories', (req, res) => {
    fs.readFile(joinedUsersPath, 'utf8', (err, data) => {
        const users = data
            ? [...new Set(data.split('\n').map(u => u.trim()).filter(Boolean))]
            : [];

        users.sort((a, b) => a.localeCompare(b, undefined, {
            sensitivity: 'accent'
        }));

        res.json({ joined: users });
    });
});

http.listen(3000, () => {
    console.log('StreamFX Live running on http://localhost:3000');
});