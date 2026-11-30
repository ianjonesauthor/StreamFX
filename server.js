
const fs = require('fs');
const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http, {
    cors: { origin: "*" }
});
const path = require('path');
const { exec } = require('child_process');

// =====================================================
// STREAMFX LIVE - @imjonesauthor
// =====================================================

// Load local environment settings
const envFilePath = path.join(__dirname, '.env');

if (fs.existsSync(envFilePath)) {
    const envLines = fs.readFileSync(envFilePath, 'utf8').split(/\r?\n/);

    for (const line of envLines) {
        const trimmed = line.trim();

        if (!trimmed || trimmed.startsWith('#')) continue;

        const separator = trimmed.indexOf('=');
        if (separator === -1) continue;

        const key = trimmed.slice(0, separator).trim();
        let value = trimmed.slice(separator + 1).trim();

        if (
            (value.startsWith('"') && value.endsWith('"')) ||
            (value.startsWith("'") && value.endsWith("'"))
        ) {
            value = value.slice(1, -1);
        }

        if (key && process.env[key] === undefined) {
            process.env[key] = value;
        }
    }
}

// =====================================================
// STATIC FILES AND MIDDLEWARE
// =====================================================

app.use(express.json({ limit: '2mb' }));

app.use(express.static(__dirname));

// Standalone add-on files. No NuanceLabs connection.
app.use("/nuance", express.static(path.join(__dirname, "nuance-addon")));
app.use("/tts", express.static(path.join(__dirname, "tts")));
app.use(express.static(path.join(__dirname, "public")));

// =====================================================
// DIRECTORIES
// =====================================================

const boundUsersDir = path.join(__dirname, 'bound_users');
const giftDir = path.join(__dirname, 'gifts');
const soundsDir = path.join(__dirname, 'sounds');
const giftSoundsDir = path.join(__dirname, 'gift_sounds');
const overlaysDir = path.join(__dirname, 'overlays');

[
    boundUsersDir,
    giftDir,
    soundsDir,
    giftSoundsDir,
    overlaysDir
].forEach(dir => {
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
});

// =====================================================
// FILE PATHS
// =====================================================

const userBindingsPath = path.join(boundUsersDir, 'bindings.json');
const giftBindingsPath = path.join(boundUsersDir, 'gift_bindings.json');
const userImagesPath = path.join(boundUsersDir, 'user_images.json');
const giftImagesPath = path.join(boundUsersDir, 'gift_images.json');
const defaultSettingsPath = path.join(boundUsersDir, 'default_settings.json');
const ttsSettingsPath = path.join(boundUsersDir, 'tts_settings.json');
const giftsTxtPath = path.join(giftDir, 'gifts.txt');
const joinedUsersPath = path.join(boundUsersDir, 'users.txt');

// Launcher browser-command tracking
const browserCommandFlagPath = path.join(
    __dirname,
    '.streamfx-browser-command-sent'
);

// =====================================================
// LOAD JSON SAFELY
// =====================================================

const loadJSON = (filePath) => {
    try {
        return fs.existsSync(filePath)
            ? JSON.parse(fs.readFileSync(filePath, 'utf8'))
            : {};
    } catch (error) {
        console.error(
            '[StreamFX] Could not load JSON:',
            filePath,
            error.message
        );

        return {};
    }
};

let userBindings = loadJSON(userBindingsPath);
let giftBindings = loadJSON(giftBindingsPath);
let userImages = loadJSON(userImagesPath);
let giftImages = loadJSON(giftImagesPath);
let defaultSettings = loadJSON(defaultSettingsPath);

// =====================================================
// NATIVE WINDOWS TTS SETTINGS
// =====================================================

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

        volume: Math.max(
            0,
            Math.min(
                1,
                source.volume === undefined ? 1 : Number(source.volume)
            )
        ),

        users: cleanUsers
    };
}

let ttsSettings = normaliseTTSSettings(
    loadJSON(ttsSettingsPath)
);

// =====================================================
// WINDOWS ONECORE TTS BRIDGE
// =====================================================

let windowsTTSModule = null;
let windowsTTSLoadError = null;

let ttsQueue = Promise.resolve();
let ttsQueueLength = 0;

async function getWindowsTTS() {
    if (windowsTTSModule) return windowsTTSModule;

    if (windowsTTSLoadError) {
        throw windowsTTSLoadError;
    }

    try {
        windowsTTSModule = await import('@echogarden/windows-media-tts');

        if (
            typeof windowsTTSModule.getVoiceList !== 'function' ||
            typeof windowsTTSModule.synthesize !== 'function'
        ) {
            throw new Error(
                'Windows Media TTS package did not expose its expected API.'
            );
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

function queueWindowsSpeech({
    text,
    voice,
    rate,
    pitch,
    volume,
    targetSocketId,
    username
}) {
    const cleanText = String(text || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 250);

    if (!cleanText) return Promise.resolve();

    if (ttsQueueLength >= 12) {
        console.warn(
            '[StreamFX TTS] Speech queue full; dropping newest item.'
        );

        return Promise.resolve();
    }

    ttsQueueLength += 1;

    ttsQueue = ttsQueue.then(async () => {
        try {
            const tts = await getWindowsTTS();
            const voices = await getWindowsVoiceList();

            const selectedVoice = resolveTTSVoice(voice, voices);

            const result = await tts.synthesize(cleanText, {
                ...(selectedVoice ? { voiceName: selectedVoice } : {}),

                speakingRate: Math.max(
                    0.5,
                    Math.min(2, Number(rate) || 1)
                ),

                audioPitch: Math.max(
                    0,
                    Math.min(2, Number(pitch) || 1)
                ),

                enableSsml: false
            });

            if (!result || !result.audioData) {
                throw new Error(
                    'Windows speech engine returned no audio data.'
                );
            }

            const payload = {
                audio: Buffer.from(result.audioData).toString('base64'),

                volume: Math.max(
                    0,
                    Math.min(1, Number(volume ?? 1))
                ),

                username: String(username || '').slice(0, 80)
            };

            if (targetSocketId) {
                io.to(targetSocketId).emit('tts_audio', payload);
            } else {
                io.emit('tts_audio', payload);
            }

        } catch (error) {
            console.error(
                '[StreamFX TTS] Synthesis failed:',
                error.message
            );

            const payload = {
                message: error.message ||
                    'Windows TTS synthesis failed.'
            };

            if (targetSocketId) {
                io.to(targetSocketId).emit('tts_error', payload);
            } else {
                io.emit('tts_error', payload);
            }

        } finally {
            ttsQueueLength = Math.max(0, ttsQueueLength - 1);
        }

    }).catch(error => {
        console.error(
            '[StreamFX TTS] Queue error:',
            error.message
        );

        ttsQueueLength = Math.max(0, ttsQueueLength - 1);
    });

    return ttsQueue;
}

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

// =====================================================
// USER LIST HELPER
// =====================================================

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

    if (
        !users.map(u => u.toLowerCase())
            .includes(cleanUser.toLowerCase())
    ) {
        users.push(cleanUser);

        users.sort((a, b) => a.localeCompare(b, undefined, {
            sensitivity: 'accent'
        }));

        fs.writeFileSync(
            joinedUsersPath,
            users.join('\n') + '\n'
        );
    }
};

// =====================================================
// GIFT LIST HELPER
// =====================================================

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

    if (
        !gifts.map(g => g.toLowerCase())
            .includes(cleanGift.toLowerCase())
    ) {
        gifts.push(cleanGift);

        gifts.sort((a, b) => a.localeCompare(b, undefined, {
            sensitivity: 'accent'
        }));

        fs.writeFileSync(
            giftsTxtPath,
            gifts.join('\n') + '\n'
        );
    }
};

// =====================================================
// LIVE VIEWER LIKE TRACKING
// =====================================================

// Like totals are held in memory for the current LIVE session.
// They reset when a new TikTok connection starts or disconnects.

let viewerLikeCounts = new Map();
let viewerProfiles = new Map();
let latestViewerCount = 0;
let latestTopViewers = [];

function resetViewerRanking() {
    viewerLikeCounts = new Map();
    viewerProfiles = new Map();
    latestViewerCount = 0;
    latestTopViewers = [];

    io.emit('tiktok_viewers', {
        viewerCount: 0,
        topViewers: []
    });
}

function getViewerUsername(entry) {
    const user = entry?.user || entry?.viewer || entry || {};

    return String(
        user.uniqueId ||
        user.username ||
        user.nickname ||
        user.displayName ||
        user.name ||
        entry?.uniqueId ||
        ''
    ).replace(/^@/, '').trim().slice(0, 80);
}

function getViewerAvatar(entry) {
    const user = entry?.user || entry?.viewer || entry || {};

    return String(
        user.profilePictureUrl ||
        user.avatarUrl ||
        user.avatar ||
        user.avatarThumb ||
        entry?.profilePictureUrl ||
        ''
    );
}

function getViewerLikes(entry) {
    const user = entry?.user || entry?.viewer || entry || {};

    const value =
        user.likes ??
        user.likeCount ??
        user.totalLikeCount ??
        user.totalLikes ??
        entry?.likes ??
        entry?.likeCount ??
        0;

    const parsed = Number(value);

    return Number.isFinite(parsed) && parsed > 0
        ? parsed
        : 0;
}

function rememberViewer(username, avatar) {
    const cleanUsername = String(username || '').trim();

    if (!cleanUsername) return;

    const key = cleanUsername.toLowerCase();
    const previous = viewerProfiles.get(key) || {};

    viewerProfiles.set(key, {
        username: cleanUsername,
        avatar: avatar || previous.avatar || ''
    });
}

function buildViewerRanking() {
    const combined = new Map();

    // Start with TikTok's current top viewer list.
    latestTopViewers.forEach((entry, index) => {
        const username = getViewerUsername(entry);

        if (!username) return;

        const key = username.toLowerCase();
        const avatar = getViewerAvatar(entry);
        const suppliedLikes = getViewerLikes(entry);
        const trackedLikes = viewerLikeCounts.get(key) || 0;

        rememberViewer(username, avatar);

        combined.set(key, {
            username,
            uniqueId: username,
            avatar: avatar || viewerProfiles.get(key)?.avatar || '',
            likes: Math.max(suppliedLikes, trackedLikes),
            likeCount: Math.max(suppliedLikes, trackedLikes),
            rank: index + 1
        });
    });

    // Include viewers who have liked but are not in TikTok's
    // current topViewers array.
    for (const [key, likes] of viewerLikeCounts.entries()) {
        const profile = viewerProfiles.get(key);

        if (!profile || !profile.username) continue;

        const existing = combined.get(key);

        if (existing) {
            existing.likes = Math.max(existing.likes, likes);
            existing.likeCount = existing.likes;
        } else {
            combined.set(key, {
                username: profile.username,
                uniqueId: profile.username,
                avatar: profile.avatar || '',
                likes,
                likeCount: likes,
                rank: combined.size + 1
            });
        }
    }

    const result = [...combined.values()];

    // Put the highest like totals first.
    // Original TikTok order is retained for equal totals.
    result.sort((a, b) => {
        if (b.likes !== a.likes) return b.likes - a.likes;
        return a.rank - b.rank;
    });

    result.forEach((viewer, index) => {
        viewer.rank = index + 1;
    });

    return result;
}

function broadcastViewerRanking() {
    io.emit('tiktok_viewers', {
        viewerCount: latestViewerCount,
        topViewers: buildViewerRanking()
    });
}

// =====================================================
// TIKTOK DIRECT LIVE CONNECTOR
// =====================================================

let tiktokFiber = null;
let tiktokActiveUsername = null;
let tikLiveLoadPromise = null;

let TikLiveConnection = null;
let TikLiveEffect = null;
let TikLiveStream = null;
let TikLiveFiber = null;

async function loadTikLiveConnector() {
    if (TikLiveConnection) return;

    if (!tikLiveLoadPromise) {
        tikLiveLoadPromise = (async () => {
            const [connector, effectModule] = await Promise.all([
                import('tiklive/core'),
                import('effect')
            ]);

            if (
                typeof connector.LiveConnection?.events !== 'function'
            ) {
                throw new Error(
                    'TikLive connection API is unavailable.'
                );
            }

            if (
                !effectModule.Effect ||
                !effectModule.Stream ||
                !effectModule.Fiber
            ) {
                throw new Error(
                    'TikLive Effect dependencies are unavailable.'
                );
            }

            TikLiveConnection = connector.LiveConnection;
            TikLiveEffect = effectModule.Effect;
            TikLiveStream = effectModule.Stream;
            TikLiveFiber = effectModule.Fiber;

        })().catch(error => {
            tikLiveLoadPromise = null;
            throw error;
        });
    }

    await tikLiveLoadPromise;
}

// =====================================================
// TIKTOK USER DETAILS
// =====================================================

function getTikLiveUserDetails(event) {
    const user = event?.user || {};

    return {
        username: String(
            user.uniqueId ||
            user.nickname ||
            'viewer'
        ).slice(0, 80),

        avatar: String(
            user.profilePictureUrl ||
            user.avatar ||
            ''
        )
    };
}

// =====================================================
// SOCKET CONNECTIONS
// =====================================================

io.on('connection', (socket) => {

    console.log('[Socket] Dashboard connected:', socket.id);

    // Send the current ranking to a newly connected dashboard.
    socket.emit('tiktok_viewers', {
        viewerCount: latestViewerCount,
        topViewers: buildViewerRanking()
    });

    socket.on('disconnect', () => {
        console.log('[Socket] Dashboard disconnected:', socket.id);
    });

    // USER BINDINGS
    socket.on('SYNC_USER_BINDINGS', (data) => {
        if (!data || typeof data !== 'object') return;

        userBindings = data;

        fs.writeFileSync(
            userBindingsPath,
            JSON.stringify(data, null, 2)
        );
    });

    // GIFT BINDINGS
    socket.on('SYNC_GIFT_BINDINGS', (data) => {
        if (!data || typeof data !== 'object') return;

        giftBindings = data;

        fs.writeFileSync(
            giftBindingsPath,
            JSON.stringify(data, null, 2)
        );
    });

    // USER IMAGES
    socket.on('SYNC_USER_IMAGES', (data) => {
        if (!data || typeof data !== 'object') return;

        userImages = data;

        fs.writeFileSync(
            userImagesPath,
            JSON.stringify(data, null, 2)
        );
    });

    // GIFT IMAGES
    socket.on('SYNC_GIFT_IMAGES', (data) => {
        if (!data || typeof data !== 'object') return;

        giftImages = data;

        fs.writeFileSync(
            giftImagesPath,
            JSON.stringify(data, null, 2)
        );
    });

    // DEFAULT SETTINGS
    socket.on('SYNC_DEFAULT_SETTINGS', (data) => {
        if (!data || typeof data !== 'object') return;

        defaultSettings = data;

        fs.writeFileSync(
            defaultSettingsPath,
            JSON.stringify(data, null, 2)
        );
    });

    // ALERTS
    socket.on('trigger_alert', (data) => {
        io.emit('trigger_alert', data);
    });

    // TTS PREVIEW
    socket.on('tts_preview', (data) => {
        if (!data || typeof data.text !== 'string') return;

        const requestedVoice = typeof data.voice === 'string'
            ? data.voice
            : '';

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

    // =================================================
    // CONNECT TO TIKTOK LIVE
    // =================================================

    socket.on('CONNECT_TIKTOK', async (username) => {

        // Stop any previous connection.
        if (tiktokFiber && TikLiveEffect && TikLiveFiber) {
            const previousFiber = tiktokFiber;

            tiktokFiber = null;
            tiktokActiveUsername = null;

            try {
                await TikLiveEffect.runPromise(
                    TikLiveFiber.interrupt(previousFiber)
                );

            } catch (error) {
                console.log(
                    '[TikTok] Previous connection stopped.'
                );
            }
        }

        resetViewerRanking();

        try {
            if (!username || typeof username !== 'string') {
                throw new Error('Enter a valid TikTok username.');
            }

            const cleanUsername = username.trim().replace(/^@/, '');

            if (!cleanUsername) {
                throw new Error('Enter a valid TikTok username.');
            }

            await loadTikLiveConnector();

            tiktokActiveUsername = cleanUsername;

            io.emit(
                'status_update',
                'Connecting to @' + cleanUsername
            );

            console.log(
                '[TikTok] Starting direct connection to @' + cleanUsername
            );

            let hasReportedConnected = false;

            function handleTikLiveEvent(d) {
                if (!d || !d.type) return;

                if (!hasReportedConnected) {
                    hasReportedConnected = true;

                    io.emit(
                        'status_update',
                        'Connected to @' + cleanUsername
                    );

                    console.log(
                        '[TikTok] Receiving LIVE events from @' + cleanUsername
                    );
                }

                const user = getTikLiveUserDetails(d);
                const eventUsername = user.username;
                const avatar = user.avatar;

                // CHAT COMMENTS
                if (d.type === 'chat') {
                    const comment = String(
                        d.comment ||
                        d.message ||
                        d.text ||
                        ''
                    ).trim();

                    if (!comment) return;

                    const chatData = {
                        username: eventUsername,
                        comment: comment.slice(0, 500),
                        avatar
                    };

                    console.log(
                        `[TikTok Chat] @${eventUsername}: ${comment}`
                    );

                    io.emit('tiktok_chat', chatData);

                    io.emit('tts_chat', {
                        username: eventUsername,
                        comment: comment.slice(0, 250)
                    });

                    speakTikTokComment(
                        eventUsername,
                        comment.slice(0, 250)
                    );

                    return;
                }

                // GIFTS
                if (d.type === 'gift') {
                    if (d.streaking === true) return;

                    const giftName = String(
                        d.giftName ||
                        (d.giftId ? `Gift ${d.giftId}` : 'Gift')
                    );

                    addAndSortGift(giftName);

                    const soundFile = giftBindings[giftName];

                    const imageUrl = giftImages[giftName] || avatar || '';

                    io.emit('gift', {
                        giftName,
                        username: eventUsername,
                        avatar
                    });

                    io.emit('trigger_alert', {
                        username: eventUsername,
                        text: `Sent ${giftName}!`,
                        imageUrl,

                        soundUrl: soundFile
                            ? (
                                soundFile.startsWith('http') ||
                                soundFile.startsWith('./')
                                    ? soundFile
                                    : `./gift_sounds/${soundFile}`
                            )
                            : null
                    });

                    return;
                }

                // FOLLOWS
                if (d.type === 'follow') {
                    const soundFile =
                        defaultSettings.defaultFollowSound || '';

                    let imageUrl = defaultSettings.defaultImageUrl;

                    if (!imageUrl || imageUrl === 'USE_AVATAR') {
                        imageUrl = avatar;
                    }

                    io.emit('follow', {
                        username: eventUsername,
                        avatar
                    });

                    io.emit('trigger_alert', {
                        username: eventUsername,
                        text: 'Followed the stream!',
                        imageUrl,

                        soundUrl: soundFile
                            ? (
                                soundFile.startsWith('http') ||
                                soundFile.startsWith('./')
                                    ? soundFile
                                    : `./sounds/${soundFile}`
                            )
                            : null
                    });

                    return;
                }

                // NEW MEMBERS
                if (d.type === 'join' || d.type === 'member') {
                    addAndSortUser(eventUsername);

                    io.emit('member_join', {
                        username: eventUsername,
                        avatar
                    });

                    const lowerUser = eventUsername.toLowerCase();

                    const soundFile =
                        userBindings[lowerUser] ||
                        defaultSettings.defaultSound ||
                        '';

                    let imageUrl = userImages[lowerUser];

                    if (!imageUrl) {
                        imageUrl = defaultSettings.defaultImageUrl;

                        if (!imageUrl || imageUrl === 'USE_AVATAR') {
                            imageUrl = avatar;
                        }
                    }

                    // FIX: Always broadcast the member alert,
                    // even when no custom sound or image is configured.
                    io.emit('trigger_alert', {
                        username: eventUsername,
                        text: 'Joined the stream!',
                        imageUrl: imageUrl || avatar || '',

                        soundUrl: soundFile
                            ? (
                                soundFile.startsWith('http') ||
                                soundFile.startsWith('./')
                                    ? soundFile
                                    : `./sounds/${soundFile}`
                            )
                            : null
                    });

                    return;
                }

                // LIKES
                if (d.type === 'like') {
                    const cleanName = eventUsername.trim();

                    if (cleanName && cleanName.toLowerCase() !== 'viewer') {
                        const key = cleanName.toLowerCase();

                        const eventLikes = Math.max(
                            1,
                            Math.floor(Number(d.likeCount) || 1)
                        );

                        const previousLikes =
                            viewerLikeCounts.get(key) || 0;

                        const updatedLikes = previousLikes + eventLikes;

                        viewerLikeCounts.set(key, updatedLikes);

                        rememberViewer(cleanName, avatar);

                        io.emit('tiktok_like', {
                            username: cleanName,
                            likeCount: eventLikes,
                            totalLikeCount: Number(
                                d.totalLikeCount || d.totalLikes || 0
                            ),
                            viewerLikes: updatedLikes
                        });

                        // Update the ranking immediately.
                        broadcastViewerRanking();
                    }

                    return;
                }

                // VIEWER COUNT AND RANKING
                if (d.type === 'viewers') {
                    latestViewerCount = Math.max(
                        0,
                        Number(d.viewerCount) || 0
                    );

                    latestTopViewers = Array.isArray(d.topViewers)
                        ? d.topViewers
                        : [];

                    // Remember names and avatars supplied by TikTok.
                    latestTopViewers.forEach(entry => {
                        const name = getViewerUsername(entry);

                        if (name) {
                            rememberViewer(
                                name,
                                getViewerAvatar(entry)
                            );

                            const key = name.toLowerCase();
                            const suppliedLikes = getViewerLikes(entry);

                            if (suppliedLikes > 0) {
                                viewerLikeCounts.set(
                                    key,
                                    Math.max(
                                        viewerLikeCounts.get(key) || 0,
                                        suppliedLikes
                                    )
                                );
                            }
                        }
                    });

                    broadcastViewerRanking();

                    return;
                }

                // CHAT DELETION
                if (d.type === 'chatDelete') {
                    io.emit('tiktok_chat_delete', {
                        msgIds: d.msgIds || [],
                        userIds: d.userIds || []
                    });

                    return;
                }

                // STREAM ENDED
                if (d.type === 'streamEnd') {
                    io.emit(
                        'status_update',
                        'TikTok LIVE has ended.'
                    );

                    console.log(
                        '[TikTok] LIVE ended for @' + cleanUsername
                    );
                }
            }

            // CREATE EVENT STREAM
            const program = TikLiveConnection.events(
                cleanUsername,
                { reconnect: true }
            ).pipe(
                TikLiveStream.runForEach(event =>
                    TikLiveEffect.sync(() => {
                        if (tiktokActiveUsername !== cleanUsername) return;

                        handleTikLiveEvent(event);
                    })
                ),

                TikLiveEffect.provide(
                    TikLiveConnection.layer()
                ),

                // EFFECT ERROR HANDLING
                TikLiveEffect.catch(error =>
                    TikLiveEffect.sync(() => {
                        if (tiktokActiveUsername !== cleanUsername) return;

                        const errorMessage =
                            error?.message ||
                            error?._tag ||
                            'Unknown TikTok connection error';

                        console.error(
                            '[TikTok] Connection error:',
                            error
                        );

                        io.emit(
                            'status_update',
                            'Connection Failed: ' + errorMessage
                        );

                        console.log(
                            '[TikTok] Connection stopped for @' + cleanUsername
                        );

                        tiktokFiber = null;
                    })
                )
            );

            // START CONNECTION
            tiktokFiber = TikLiveEffect.runFork(program);

            console.log(
                '[TikTok] Connection process started for @' + cleanUsername
            );

        } catch (error) {
            console.error('[TikTok] Setup error:', error);

            tiktokFiber = null;
            tiktokActiveUsername = null;

            io.emit(
                'status_update',
                'Connection Failed: ' +
                (error.message || 'Unknown error')
            );
        }
    });

    // =================================================
    // DISCONNECT TIKTOK
    // =================================================

    socket.on('DISCONNECT_TIKTOK', async () => {
        const activeFiber = tiktokFiber;

        tiktokFiber = null;
        tiktokActiveUsername = null;

        if (activeFiber && TikLiveEffect && TikLiveFiber) {
            try {
                await TikLiveEffect.runPromise(
                    TikLiveFiber.interrupt(activeFiber)
                );

            } catch (error) {
                console.log(
                    '[TikTok] Disconnect:',
                    error.message
                );
            }
        }

        resetViewerRanking();

        io.emit('status_update', 'Disconnected');

        console.log('[TikTok] Disconnected.');
    });
});

// =====================================================
// GITHUB AUTO-SYNC API
// =====================================================

app.post('/git-sync', (req, res) => {
    const timestamp = new Date().toISOString()
        .replace('T', ' ')
        .substring(0, 19);

    const cmd =
        `git add . && git commit -m "Auto-sync StreamFX Live (${timestamp})" || true; git push origin main`;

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

// =====================================================
// NATIVE STREAMFX TTS VOICE DISCOVERY AND SETTINGS API
// =====================================================

app.get("/api/tts-voices", async (req, res) => {
    try {
        const voices = await getWindowsVoiceList();

        res.json({
            success: true,
            voices
        });

    } catch (error) {
        res.status(503).json({
            success: false,

            error: error.message ||
                'Windows OneCore TTS is unavailable.',

            installCommand:
                'npm install @echogarden/windows-media-tts'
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

        res.json({
            success: true,
            settings: ttsSettings
        });

    } catch (error) {
        console.error(
            "[StreamFX] TTS settings save failed:",
            error
        );

        res.status(500).json({
            success: false,
            error: "Could not save TTS settings."
        });
    }
});

// =====================================================
// LAUNCHER STATUS API
// =====================================================

// Reports whether the launcher has already sent its browser command.
app.get('/api/launcher-status', (req, res) => {
    const browserCommandSent = fs.existsSync(browserCommandFlagPath);

    let browserCommandTime = null;

    if (browserCommandSent) {
        try {
            browserCommandTime = fs.readFileSync(
                browserCommandFlagPath,
                'utf8'
            ).trim();

        } catch (error) {
            console.warn(
                '[Launcher] Could not read browser command flag:',
                error.message
            );
        }
    }

    res.json({
        success: true,
        serverRunning: true,
        browserCommandSent,
        browserCommandTime
    });
});

// Allows the dashboard to record that it handled the browser command.
app.post('/api/launcher/browser-command-sent', (req, res) => {
    try {
        fs.writeFileSync(
            browserCommandFlagPath,
            new Date().toISOString(),
            'utf8'
        );

        res.json({
            success: true,
            browserCommandSent: true
        });

    } catch (error) {
        console.error(
            '[Launcher] Could not save browser command flag:',
            error.message
        );

        res.status(500).json({
            success: false,
            browserCommandSent: false,
            error: 'Could not save launcher status.'
        });
    }
});

// =====================================================
// EXISTING APIs
// =====================================================

app.get('/get-user-bindings', (req, res) => {
    res.json(userBindings);
});

app.get('/get-gift-bindings', (req, res) => {
    res.json(giftBindings);
});

app.get('/get-user-images', (req, res) => {
    res.json(userImages);
});

app.get('/get-gift-images', (req, res) => {
    res.json(giftImages);
});

app.get('/get-default-settings', (req, res) => {
    res.json(defaultSettings);
});

// =====================================================
// GITHUB REPOSITORY ASSET FETCHING
// =====================================================

async function fetchGitHubRepoAssets(dirPath = '', extensions) {
    let results = [];

    try {
        const response = await fetch(
            `https://api.github.com/repos/ianjonesauthor/StreamFX/contents/${dirPath}`,
            {
                headers: {
                    'User-Agent': 'StreamFX-Live-App'
                },

                signal: AbortSignal.timeout(15000)
            }
        );

        if (!response.ok) {
            console.warn(
                `[GitHub] Asset request failed (${response.status}): ${dirPath}`
            );

            return results;
        }

        const items = await response.json();

        if (Array.isArray(items)) {
            for (const item of items) {
                if (
                    item.type === 'file' &&
                    extensions.test(item.name)
                ) {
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

    } catch (error) {
        console.log(
            `[GitHub] Repository traversal error for ${dirPath}:`,
            error.message
        );
    }

    return results;
}

// =====================================================
// LOCAL DIRECTORY TRAVERSAL
// =====================================================

function getLocalRepoAssets(dir, extensions, baseDir = dir) {
    let results = [];

    try {
        if (!fs.existsSync(dir)) return results;

        const list = fs.readdirSync(dir);

        list.forEach(file => {
            const filePath = path.join(dir, file);
            const stat = fs.statSync(filePath);

            if (stat && stat.isDirectory()) {
                if (
                    file === 'node_modules' ||
                    file === '.git'
                ) {
                    return;
                }

                results = results.concat(
                    getLocalRepoAssets(
                        filePath,
                        extensions,
                        baseDir
                    )
                );

            } else if (extensions.test(file)) {
                const relativePath = path.relative(
                    baseDir,
                    filePath
                ).replace(/\\/g, '/');

                if (!relativePath.startsWith('node_modules')) {
                    results.push({
                        name: file,
                        relativePath
                    });
                }
            }
        });

    } catch (error) {
        console.log(
            '[StreamFX] Local directory scan error:',
            error.message
        );
    }

    return results;
}

// =====================================================
// OVERLAY AND GIFT IMAGES
// =====================================================

app.get('/get-overlay-images', async (req, res) => {
    const extRegex = /\.(png|jpg|jpeg|gif|webp)$/i;

    // Local files are always checked first.
    const localFiles = getLocalRepoAssets(
        __dirname,
        extRegex
    );

    let imageList = localFiles.map(file => ({
        label: file.relativePath,
        url: `./${file.relativePath}`
    }));

    // GitHub is only used if no local images were found.
    if (imageList.length === 0) {
        console.log(
            '[Assets] No local images found. Checking GitHub fallback.'
        );

        const ghImages = await fetchGitHubRepoAssets(
            '',
            extRegex
        );

        imageList = ghImages.map(img => ({
            label: img.path,

            url:
                `https://raw.githubusercontent.com/ianjonesauthor/StreamFX/main/${img.path}`
        }));
    } else {
        console.log(
            `[Assets] Loaded ${imageList.length} local image(s).`
        );
    }

    imageList.sort((a, b) =>
        a.label.localeCompare(b.label, undefined, {
            sensitivity: 'accent'
        })
    );

    res.json(imageList);
});

// =====================================================
// AUDIO API HELPER
// =====================================================

async function handleAudioFetch(req, res, targetFolder) {
    const extRegex = /\.(mp3|m4a)$/i;

    // Scan the local folder first.
    const localDir = path.join(
        __dirname,
        targetFolder
    );

    const localFiles = getLocalRepoAssets(
        localDir,
        extRegex,
        __dirname
    );

    let audioList = localFiles.map(file => ({
        label: file.relativePath,
        url: `./${file.relativePath}`
    }));

    // Only contact GitHub when the local folder is empty.
    if (audioList.length === 0) {
        console.log(
            `[Assets] No local audio found in ${targetFolder}. Checking GitHub fallback.`
        );

        const ghAudio = await fetchGitHubRepoAssets(
            targetFolder,
            extRegex
        );

        audioList = ghAudio.map(audio => ({
            label: audio.path,

            url:
                `https://raw.githubusercontent.com/ianjonesauthor/StreamFX/main/${audio.path}`
        }));
    } else {
        console.log(
            `[Assets] Loaded ${audioList.length} local audio file(s) from ${targetFolder}.`
        );
    }

    audioList.sort((a, b) =>
        a.label.localeCompare(b.label, undefined, {
            sensitivity: 'accent'
        })
    );

    res.json(audioList);
}

// =====================================================
// SOUND ROUTES
// =====================================================

app.get('/get-sounds', async (req, res) => {
    await handleAudioFetch(req, res, 'sounds');
});

app.get('/get-gift-sounds', async (req, res) => {
    await handleAudioFetch(req, res, 'gift_sounds');
});

// =====================================================
// GIFT NAMES
// =====================================================

app.get('/get-gift-names', (req, res) => {
    fs.readFile(giftsTxtPath, 'utf8', (error, data) => {
        const gifts = data
            ? [
                ...new Set(
                    data.split('\n')
                        .map(g => g.trim())
                        .filter(Boolean)
                )
            ]
            : [];

        gifts.sort((a, b) =>
            a.localeCompare(b, undefined, {
                sensitivity: 'accent'
            })
        );

        res.json(gifts);
    });
});

// =====================================================
// USER CATEGORIES
// =====================================================

app.get('/get-user-categories', (req, res) => {
    fs.readFile(joinedUsersPath, 'utf8', (error, data) => {
        const users = data
            ? [
                ...new Set(
                    data.split('\n')
                        .map(u => u.trim())
                        .filter(Boolean)
                )
            ]
            : [];

        users.sort((a, b) =>
            a.localeCompare(b, undefined, {
                sensitivity: 'accent'
            })
        );

        res.json({
            joined: users
        });
    });
});

// =====================================================
// SERVER STARTUP AND ERROR HANDLING
// =====================================================

// Clear the previous session's browser command flag.
// The launcher creates a fresh flag after opening the browser.
try {
    if (fs.existsSync(browserCommandFlagPath)) {
        fs.unlinkSync(browserCommandFlagPath);
    }
} catch (error) {
    console.warn(
        '[Launcher] Could not reset browser command flag:',
        error.message
    );
}

http.on('error', (error) => {
    console.error('[StreamFX] HTTP server error:', error);

    if (error.code === 'EADDRINUSE') {
        console.error(
            '[StreamFX] Port 3000 is already in use. Close the other server first.'
        );
    }
});

http.listen(3000, '0.0.0.0', () => {
    console.log('');
    console.log('===================================================');
    console.log('             STREAMFX LIVE');
    console.log('===================================================');
    console.log('');
    console.log('Dashboard: http://localhost:3000');
    console.log('Overlay:   http://localhost:3000/overlay.html');
    console.log('Nuance:    Standalone static files only');
    console.log('');
    console.log('Native Windows TTS: Available');
    console.log('TikTok LIVE:        Ready to connect');
    console.log('Viewer ranking:     Live likes enabled');
    console.log('Asset loading:      Local first, GitHub fallback');
    console.log('Launcher API:       Enabled');
    console.log('');
    console.log('StreamFX Live is listening on port 3000.');
    console.log('Keep this terminal window open.');
    console.log('===================================================');
    console.log('');
});

// =====================================================
// GRACEFUL SHUTDOWN
// =====================================================

async function shutdown(signal) {
    console.log(`\n[StreamFX] ${signal} received. Shutting down...`);

    if (tiktokFiber && TikLiveEffect && TikLiveFiber) {
        try {
            await TikLiveEffect.runPromise(
                TikLiveFiber.interrupt(tiktokFiber)
            );
        } catch (error) {
            console.log(
                '[TikTok] Shutdown:',
                error.message
            );
        }
    }

    http.close(() => {
        console.log('[StreamFX] Server stopped.');
        process.exit(0);
    });

    setTimeout(() => {
        console.error('[StreamFX] Forced shutdown.');
        process.exit(1);
    }, 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
