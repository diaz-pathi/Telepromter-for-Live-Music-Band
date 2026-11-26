const express = require('express');
const http = require('http');
const fs = require('fs');
const path = require('path');
const session = require('express-session');
const crypto = require('crypto');
const os = require('os');
const dgram = require('dgram');
const easymidi = require('easymidi');
const { WebSocketServer } = require('ws');
const { exec, execSync } = require('child_process'); // Auto-open browser on server start & Wi-Fi detection
const qrcode = require('qrcode');
const mdns = require('multicast-dns');
const db = require('./db'); // XAMPP Database connection

process.on('uncaughtException', (err) => {
    console.error('💥 [Uncaught Exception]:', err);
});
process.on('unhandledRejection', (reason, promise) => {
    console.error('💥 [Unhandled Rejection]:', reason);
});

// Function to automatically detect machine's Local Wi-Fi / LAN IP address
function getLocalIp() {
    const interfaces = os.networkInterfaces();
    const preferredOrder = ['wi-fi', 'wifi', 'ethernet', 'eth', 'wlan', 'local area connection'];

    // 1. Try preferred physical network adapter names first
    for (const pref of preferredOrder) {
        for (const name of Object.keys(interfaces)) {
            if (name.toLowerCase().includes(pref)) {
                for (const iface of interfaces[name]) {
                    if (iface.family === 'IPv4' && !iface.internal && iface.address !== '127.0.0.1') {
                        return iface.address;
                    }
                }
            }
        }
    }

    // 2. Fallback to any non-internal IPv4
    for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal && iface.address !== '127.0.0.1') {
                return iface.address;
            }
        }
    }
    return '127.0.0.1';
}

// Function to automatically detect machine's connected Wi-Fi Network Name (SSID)
let lastCachedSsid = null;
let lastSsidCheckTime = 0;
function getWifiSsid() {
    const now = Date.now();
    // Cache for 4 seconds to avoid repeated process calls on rapid requests
    if (lastCachedSsid !== null && (now - lastSsidCheckTime) < 4000) {
        return lastCachedSsid;
    }
    lastSsidCheckTime = now;

    try {
        if (process.platform === 'win32') {
            const output = execSync('netsh wlan show interfaces', { encoding: 'utf-8', timeout: 2000 });
            const match = output.match(/^\s*SSID\s*:\s*(.+)$/m);
            if (match && match[1]) {
                const ssid = match[1].trim();
                if (ssid && ssid !== '<none>') {
                    lastCachedSsid = ssid;
                    return ssid;
                }
            }
        }
    } catch (e) {
        // Fallback silently
    }
    lastCachedSsid = 'Stage Wi-Fi / Hotspot';
    return lastCachedSsid;
}

// ==========================================
// mDNS LOCAL DOMAIN RESPONDER (neonvibes.local)
// Allows devices on the same Wi-Fi to visit http://neonvibes.local:3000
// ==========================================
let mdnsInstance = null;
try {
    mdnsInstance = mdns();

    mdnsInstance.on('query', (query) => {
        const curIp = getLocalIp();
        if (!curIp || curIp === '127.0.0.1') return;

        (query.questions || []).forEach(q => {
            const name = (q.name || '').toLowerCase();
            if (name === 'neonvibes.local' || name === 'neonvibes' || name === 'prompter.local') {
                mdnsInstance.respond({
                    answers: [{
                        name: q.name,
                        type: 'A',
                        ttl: 120,
                        data: curIp
                    }]
                });
            }
        });
    });

    mdnsInstance.on('error', (err) => {
        console.warn('⚠️ [mDNS] Warning:', err.message);
    });

    console.log('📡 [mDNS] Local Domain Active: http://neonvibes.local:3000');
} catch (mdnsErr) {
    console.warn('⚠️ [mDNS] Responder could not be started:', mdnsErr.message);
}

// ==========================================
// OFFLINE QR CODE GENERATOR & CACHE
// ==========================================
let cachedQrTarget = null;
let cachedQrDataUrl = null;

async function getQrDataUrl(targetUrl) {
    if (cachedQrTarget === targetUrl && cachedQrDataUrl) {
        return cachedQrDataUrl;
    }
    try {
        cachedQrDataUrl = await qrcode.toDataURL(targetUrl, {
            width: 240,
            margin: 2,
            color: {
                dark: '#00f0ff',
                light: '#070d19'
            }
        });
        cachedQrTarget = targetUrl;
        return cachedQrDataUrl;
    } catch (e) {
        return null;
    }
}

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server }); // Setup WebSocket server alongside Express server

// Body parsers
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// Express Session Setup for Admin Authentication
app.use(session({
    secret: 'neon-vibes-stage-secret-2026',
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 24 * 60 * 60 * 1000 } // 24 hours
}));

// ==========================================
// MIDI CONFIGURATION & HARDWARE STATE
// ==========================================
const MIDI_CONFIG_FILE = path.join(__dirname, 'midi-config.json');

let midiConfig = {
    configured: false,
    inPort: '',
    outPorts: []
};

let input = null;
let midiOutputs = [];

function loadMidiConfigFile() {
    try {
        if (fs.existsSync(MIDI_CONFIG_FILE)) {
            const raw = fs.readFileSync(MIDI_CONFIG_FILE, 'utf8');
            const data = JSON.parse(raw);
            if (data && typeof data === 'object') {
                midiConfig = {
                    configured: Boolean(data.configured),
                    inPort: data.inPort || '',
                    outPorts: Array.isArray(data.outPorts) ? data.outPorts : []
                };
            }
        }
    } catch (e) {
        console.warn('Could not read midi-config.json:', e.message);
    }
}

function saveMidiConfigFile() {
    try {
        fs.writeFileSync(MIDI_CONFIG_FILE, JSON.stringify(midiConfig, null, 2), 'utf8');
    } catch (e) {
        console.error('Could not save midi-config.json:', e.message);
    }
}

function getMidiStatus() {
    let availableInputs = [];
    let availableOutputs = [];
    try { availableInputs = easymidi.getInputs(); } catch (e) { availableInputs = []; }
    try { availableOutputs = easymidi.getOutputs(); } catch (e) { availableOutputs = []; }

    const isConfigured = Boolean(midiConfig && midiConfig.configured && midiConfig.inPort && Array.isArray(midiConfig.outPorts) && midiConfig.outPorts.length > 0);
    const hasValidIn = Boolean(isConfigured && midiConfig.inPort && availableInputs.includes(midiConfig.inPort));
    const activeOuts = isConfigured ? (midiConfig.outPorts.filter(p => availableOutputs.includes(p))) : [];
    const hasValidOut = activeOuts.length > 0;
    const isConnected = isConfigured && hasValidIn && hasValidOut;

    let warningMessage = '';
    if (!isConfigured) {
        warningMessage = 'MIDI IN & OUT ports have not been configured yet in Settings.';
    } else if (!hasValidIn && !hasValidOut) {
        warningMessage = `Configured MIDI ports are not connected (IN: "${midiConfig.inPort}", OUT: ${midiConfig.outPorts.join(', ')}).`;
    } else if (!hasValidIn) {
        warningMessage = `Configured MIDI IN port ("${midiConfig.inPort}") is disconnected or not found.`;
    } else if (!hasValidOut) {
        warningMessage = 'None of the configured MIDI OUT ports are connected.';
    }

    return {
        configured: isConfigured,
        connected: isConnected,
        inPort: midiConfig.inPort || '',
        outPorts: midiConfig.outPorts || [],
        outPort: (midiConfig.outPorts && midiConfig.outPorts.length > 0) ? midiConfig.outPorts[0] : (midiConfig.outPort || ''),
        activeIn: (hasValidIn && input) ? midiConfig.inPort : null,
        activeOuts: midiOutputs.map(o => o.name),
        availableInputs,
        availableOutputs,
        warningMessage
    };
}

// Role metadata helper mapping instrument names to UI themes, icons, and descriptions
function getRoleMeta(roleName) {
    const role = (roleName || '').toLowerCase().trim();
    if (role.includes('key') || role.includes('synth') || role.includes('pad') || role.includes('piano')) {
        return {
            slug: 'keyboardist',
            icon: 'ri-sound-module-line',
            colorClass: 'role-keyboardist',
            defaultDesc: 'Synths, Pads & Keys'
        };
    }
    if (role.includes('lead') || (role.includes('guitar') && !role.includes('bass') && !role.includes('rhythm'))) {
        return {
            slug: 'lead-guitarist',
            icon: 'ri-music-fill',
            colorClass: 'role-lead-guitarist',
            defaultDesc: 'Solos, Riffs & Drive'
        };
    }
    if (role.includes('rhythm') || role.includes('acoustic') || role.includes('chord')) {
        return {
            slug: 'rhythm-guitarist',
            icon: 'ri-music-2-line',
            colorClass: 'role-rhythm-guitarist',
            defaultDesc: 'Chords, Harmony & Groove'
        };
    }
    if (role.includes('bass')) {
        return {
            slug: 'bass-guitarist',
            icon: 'ri-equalizer-2-line',
            colorClass: 'role-bass-guitarist',
            defaultDesc: 'Basslines & Low Frequencies'
        };
    }
    if (role.includes('drum') || role.includes('beat') || role.includes('tempo')) {
        return {
            slug: 'drummer',
            icon: 'ri-timer-line',
            colorClass: 'role-drummer',
            defaultDesc: 'Click Track, Tempo & Beats'
        };
    }
    if (role.includes('percussion') || role.includes('shaker') || role.includes('cajon')) {
        return {
            slug: 'percussionist',
            icon: 'ri-sparkling-2-line',
            colorClass: 'role-percussionist',
            defaultDesc: 'Auxiliary Beats & Shakers'
        };
    }
    if (role.includes('sing') || role.includes('vocal') || role.includes('mic') || role.includes('voice')) {
        return {
            slug: 'singer',
            icon: 'ri-mic-line',
            colorClass: 'role-singer',
            defaultDesc: 'Lead Vocals & IEM Mix'
        };
    }
    return {
        slug: role.replace(/\s+/g, '-'),
        icon: 'ri-music-line',
        colorClass: 'role-keyboardist',
        defaultDesc: 'Stage Monitor & IEM Mix'
    };
}

app.locals.getRoleMeta = getRoleMeta;

// Session state & Admin table check to EJS locals
app.use((req, res, next) => {
    const curIp = getLocalIp();
    const curHost = os.hostname();
    const curSsid = getWifiSsid();
    res.locals.serverIp = curIp;
    res.locals.serverHostname = curHost;
    res.locals.wifiSsid = curSsid;
    res.locals.networkUrl = `http://${curIp}:${PORT}`;
    res.locals.localDomainUrl = `http://neonvibes.local:${PORT}`;
    res.locals.hostnameUrl = `http://${curHost}:${PORT}`;
    res.locals.qrDataUrl = cachedQrDataUrl || '';
    if (!cachedQrDataUrl) {
        getQrDataUrl(`http://${curIp}:${PORT}`);
    }

    db.query('SELECT COUNT(*) as adminCount FROM admins', (err, results) => {
        const count = (!err && results && results.length > 0) ? results[0].adminCount : 0;
        res.locals.hasAdmin = count > 0;
        res.locals.isAdmin = req.session ? !!req.session.isAdmin : false;
        res.locals.adminUser = req.session ? req.session.adminUser : null;
        res.locals.adminName = req.session ? req.session.adminName : null;

        const mStatus = getMidiStatus();
        res.locals.midiStatus = mStatus;
        res.locals.isMidiConfigured = Boolean(mStatus.configured && mStatus.connected);
        res.locals.midiWarningMessage = mStatus.warningMessage;

        next();
    });
});

// EJS Template Engine
app.set('view engine', 'ejs');

// Public folder for CSS/JS/Assets
app.use(express.static('public'));

// ==========================================
// ROUTES
// ==========================================

// 1. Root Route - Fetch band members from MySQL Database
app.get('/', (req, res) => {
    db.query('SELECT * FROM band_members ORDER BY member_id ASC', (err, members) => {
        let bandMembers = [];
        if (!err && members && members.length > 0) {
            bandMembers = members;
        } else {
            // Default fallback if database table is empty or error
            bandMembers = [
                { member_id: 1, member_name: 'Diaz Pathi', instrument_role: 'Keyboardist' },
                { member_id: 2, member_name: 'Lead Guitarist', instrument_role: 'Lead Guitarist' },
                { member_id: 3, member_name: 'Rhythm Guitarist', instrument_role: 'Rhythm Guitarist' },
                { member_id: 4, member_name: 'Bass Guitarist', instrument_role: 'Bass Guitarist' },
                { member_id: 5, member_name: 'Drummer', instrument_role: 'Drummer' },
                { member_id: 6, member_name: 'Percussionist', instrument_role: 'Percussionist' },
                { member_id: 7, member_name: 'Singer', instrument_role: 'Singer' }
            ];
        }
        res.render('index', { bandMembers });
    });
});

// 2. Admin Login - GET
app.get('/admin/login', (req, res) => {
    if (req.session && req.session.isAdmin) {
        return res.redirect('/admin');
    }

    db.query('SELECT COUNT(*) as adminCount FROM admins', (err, results) => {
        const count = (!err && results && results.length > 0) ? results[0].adminCount : 0;
        const hasAdmin = count > 0;
        res.render('admin-login', { error: null, success: null, hasAdmin });
    });
});

// 3. Admin Registration - POST (Create initial admin with MD5 hash)
app.post('/admin/register', (req, res) => {
    const { full_name, username, password, confirm_password } = req.body;

    if (!username || !password) {
        return res.render('admin-login', {
            error: 'Username and password are required!',
            success: null,
            hasAdmin: false
        });
    }

    if (password !== confirm_password) {
        return res.render('admin-login', {
            error: 'Passwords do not match! Please verify your password.',
            success: null,
            hasAdmin: false
        });
    }

    const cleanUsername = username.trim();
    const cleanName = full_name ? full_name.trim() : cleanUsername;
    // MD5 Password Hashing as requested
    const passwordHash = crypto.createHash('md5').update(password).digest('hex');

    db.query(
        'INSERT INTO admins (username, password_hash, full_name) VALUES (?, ?, ?)',
        [cleanUsername, passwordHash, cleanName],
        (err, result) => {
            if (err) {
                console.error('Error registering admin:', err);
                const msg = err.code === 'ER_DUP_ENTRY'
                    ? 'Username already taken. Please choose another username.'
                    : 'Database error creating admin account.';
                return res.render('admin-login', { error: msg, success: null, hasAdmin: false });
            }

            console.log(`Admin account created in MySQL: ${cleanUsername} (${cleanName}) [MD5: ${passwordHash}]`);
            req.session.isAdmin = true;
            req.session.adminUser = cleanUsername;
            req.session.adminName = cleanName;

            return res.redirect('/admin');
        }
    );
});

// 4. Admin Login - POST (Authenticate against MySQL Database using MD5)
app.post('/admin/login', (req, res) => {
    const { username, password } = req.body;

    if (!username || !password) {
        return res.render('admin-login', { error: 'Please enter both username and password.', success: null, hasAdmin: true });
    }

    const cleanUsername = username.trim();
    // MD5 Password Hashing
    const passwordHash = crypto.createHash('md5').update(password).digest('hex');

    // Query database for admin credentials
    db.query('SELECT * FROM admins WHERE username = ?', [cleanUsername], (err, results) => {
        if (err || !results || results.length === 0) {
            console.log(`Login attempt failed: Username "${cleanUsername}" not found in database.`);
            return res.render('admin-login', { error: 'Invalid username or password. Please try again.', success: null, hasAdmin: true });
        }

        const admin = results[0];

        // Compare MD5 hashes
        if (admin.password_hash === passwordHash) {
            req.session.isAdmin = true;
            req.session.adminUser = admin.username;
            req.session.adminName = admin.full_name;
            console.log(`Admin authenticated from DB: ${admin.username} (${admin.full_name})`);
            return res.redirect('/admin');
        } else {
            console.log(`Login attempt failed: Incorrect password for "${cleanUsername}".`);
            return res.render('admin-login', { error: 'Invalid username or password. Please try again.', success: null, hasAdmin: true });
        }
    });
});

// 4. Admin Dashboard - GET (Protected)
app.get('/admin', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.redirect('/admin/login');
    }

    let availablePorts = [];
    try {
        availablePorts = easymidi.getInputs();
    } catch (e) {
        availablePorts = [];
    }

    // Fetch songs, band members, and sessions from MySQL database
    db.query('SELECT * FROM songs ORDER BY song_id ASC', (sErr, songResults) => {
        const songs = (!sErr && songResults) ? songResults : [];

        db.query('SELECT * FROM band_members ORDER BY member_id ASC', (mErr, memberResults) => {
            const bandMembers = (!mErr && memberResults) ? memberResults : [];

            db.query('SELECT COUNT(*) as sessionCount FROM sessions', (sessErr, sessCountRes) => {
                const sessionCount = (!sessErr && sessCountRes && sessCountRes.length > 0) ? sessCountRes[0].sessionCount : 0;

                db.query('SELECT COUNT(*) as setlistCount FROM setlists', (setErr, setRes) => {
                    const setlistCount = (!setErr && setRes && setRes.length > 0) ? setRes[0].setlistCount : 0;

                    res.render('admin-dashboard', {
                        activeTab: 'dashboard',
                        songs,
                        bandMembers,
                        memberCount: bandMembers.length,
                        sessionCount,
                        songCount: songs.length,
                        setlistCount,
                        availablePorts,
                        currentPort: midiConfig.inPort || '',
                        connectedClients: wss.clients.size
                    });
                });
            });
        });
    });
});

// ==========================================
// ADMIN: MANAGE PLAYERS (CRUD)
// ==========================================

// GET /admin/players - Manage Players View
app.get('/admin/players', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.redirect('/admin/login');
    }

    db.query('SELECT * FROM band_members ORDER BY member_id ASC', (err, bandMembers) => {
        const members = (!err && bandMembers) ? bandMembers : [];

        db.query('SELECT COUNT(*) as songCount FROM songs', (sErr, songCountRes) => {
            const songCount = (!sErr && songCountRes && songCountRes.length > 0) ? songCountRes[0].songCount : 0;

            db.query('SELECT COUNT(*) as sessionCount FROM sessions', (sessErr, sessCountRes) => {
                const sessionCount = (!sessErr && sessCountRes && sessCountRes.length > 0) ? sessCountRes[0].sessionCount : 0;

                res.render('admin-players', {
                    activeTab: 'players',
                    bandMembers: members,
                    memberCount: members.length,
                    songCount,
                    sessionCount,
                    connectedClients: wss.clients.size,
                    success: req.query.success || null,
                    error: req.query.error || null
                });
            });
        });
    });
});

// POST /api/admin/members/add - Add new Band Member
app.post('/api/admin/members/add', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const { member_name, instrument_role } = req.body;
    if (!instrument_role) {
        return res.redirect('/admin/players?error=' + encodeURIComponent('Instrument role is required'));
    }

    const name = member_name ? member_name.trim() : instrument_role.trim();
    db.query('INSERT INTO band_members (member_name, instrument_role) VALUES (?, ?)', [name, instrument_role.trim()], (err, result) => {
        if (err) {
            console.error('Error adding band member:', err);
            return res.redirect('/admin/players?error=' + encodeURIComponent('Database error adding member'));
        }
        res.redirect('/admin/players?success=' + encodeURIComponent(`Player "${name}" added to band roster successfully!`));
    });
});

// POST /api/admin/members/edit/:id - Edit existing Band Member (Requested)
app.post('/api/admin/members/edit/:id', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const memberId = req.params.id;
    const { member_name, instrument_role } = req.body;

    if (!instrument_role) {
        return res.redirect('/admin/players?error=' + encodeURIComponent('Instrument role is required'));
    }

    const name = member_name ? member_name.trim() : instrument_role.trim();
    db.query(
        'UPDATE band_members SET member_name = ?, instrument_role = ? WHERE member_id = ?',
        [name, instrument_role.trim(), memberId],
        (err, result) => {
            if (err) {
                console.error('Error updating band member:', err);
                return res.redirect('/admin/players?error=' + encodeURIComponent('Database error updating member'));
            }
            console.log(`Updated member #${memberId}: ${name} (${instrument_role})`);
            res.redirect('/admin/players?success=' + encodeURIComponent(`Player "${name}" details updated successfully!`));
        }
    );
});

// POST /api/admin/members/delete/:id - Delete Band Member from database
app.post('/api/admin/members/delete/:id', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const memberId = req.params.id;
    db.query('DELETE FROM band_members WHERE member_id = ?', [memberId], (err, result) => {
        if (err) {
            console.error('Error deleting band member:', err);
            return res.redirect('/admin/players?error=' + encodeURIComponent('Database error deleting member'));
        }
        console.log(`Deleted member #${memberId} from band_members`);
        res.redirect('/admin/players?success=' + encodeURIComponent('Band member removed successfully!'));
    });
});

// ==========================================
// ADMIN: MANAGE SESSIONS
// ==========================================

// GET /admin/sessions - Manage Sessions View with attached setlists
app.get('/admin/sessions', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.redirect('/admin/login');
    }

    const querySessions = 'SELECT * FROM sessions ORDER BY event_date DESC, session_id DESC';
    const queryAllSetlists = `
        SELECT 
            s.setlist_id, 
            s.setlist_name, 
            s.time_signature,
            COALESCE(it.total_items, 0) AS total_items, 
            COALESCE(ca.total_custom, 0) AS total_custom 
        FROM setlists s 
        LEFT JOIN (
            SELECT setlist_id, COUNT(*) AS total_items 
            FROM setlist_items 
            GROUP BY setlist_id
        ) it ON s.setlist_id = it.setlist_id 
        LEFT JOIN (
            SELECT setlist_id, COUNT(*) AS total_custom 
            FROM setlists_custom_arrangements 
            GROUP BY setlist_id
        ) ca ON s.setlist_id = ca.setlist_id 
        ORDER BY s.setlist_name ASC
    `;
    const querySessionSetlists = `
        SELECT 
            ss.session_setlist_id, 
            ss.session_id, 
            ss.setlist_id, 
            ss.set_order, 
            s.setlist_name, 
            COALESCE(ss.time_signature, s.time_signature, '4/4') AS time_signature,
            COALESCE(it.total_items, 0) AS total_items, 
            COALESCE(it.song_count, 0) AS song_count, 
            COALESCE(ca.total_custom, 0) AS total_custom 
        FROM session_setlists ss 
        JOIN setlists s ON ss.setlist_id = s.setlist_id 
        LEFT JOIN (
            SELECT setlist_id, COUNT(*) AS total_items, COUNT(DISTINCT section_id) AS song_count 
            FROM setlist_items 
            GROUP BY setlist_id
        ) it ON s.setlist_id = it.setlist_id 
        LEFT JOIN (
            SELECT setlist_id, COUNT(*) AS total_custom 
            FROM setlists_custom_arrangements 
            GROUP BY setlist_id
        ) ca ON s.setlist_id = ca.setlist_id 
        ORDER BY ss.set_order ASC, ss.session_setlist_id ASC
    `;

    db.query(querySessions, (err, sessions) => {
        const sessList = (!err && sessions) ? sessions : [];

        db.query(queryAllSetlists, (err2, allSetlists) => {
            const setlistList = (!err2 && allSetlists) ? allSetlists : [];

            db.query(querySessionSetlists, (err3, sessionSetlists) => {
                const map = {};
                (sessionSetlists || []).forEach(ss => {
                    if (!map[ss.session_id]) map[ss.session_id] = [];
                    map[ss.session_id].push(ss);
                });

                db.query('SELECT session_id, COUNT(*) as synced_lines_count FROM session_lines GROUP BY session_id', (slErr, slCounts) => {
                    const lineCountMap = {};
                    (slCounts || []).forEach(c => { lineCountMap[c.session_id] = c.synced_lines_count; });

                    sessList.forEach(sess => {
                        sess.setlists = map[sess.session_id] || [];
                        sess.synced_lines_count = lineCountMap[sess.session_id] || 0;
                    });

                    db.query('SELECT COUNT(*) as memberCount FROM band_members', (mErr, mRes) => {
                        const memberCount = (!mErr && mRes && mRes.length > 0) ? mRes[0].memberCount : 0;

                        db.query('SELECT COUNT(*) as songCount FROM songs', (sErr, sRes) => {
                            const songCount = (!sErr && sRes && sRes.length > 0) ? sRes[0].songCount : 0;

                            res.render('admin-sessions', {
                                activeTab: 'sessions',
                                sessions: sessList,
                                sessionCount: sessList.length,
                                availableSetlists: setlistList,
                                memberCount,
                                songCount,
                                connectedClients: wss.clients.size,
                                highlightSessionId: req.query.sessionId ? parseInt(req.query.sessionId, 10) : null,
                                success: req.query.success || null,
                                error: req.query.error || null
                            });
                        });
                    });
                });
            });
        });
    });
});

// Helper to automatically re-sync any session that contains a given setlist
function syncSessionsUsingSetlist(setlistId, callback) {
    const stId = parseInt(setlistId, 10);
    if (!stId) {
        if (callback) callback();
        return;
    }
    db.query('SELECT DISTINCT session_id FROM session_setlists WHERE setlist_id = ?', [stId], (err, rows) => {
        if (err || !rows || rows.length === 0) {
            if (callback) callback();
            return;
        }
        let completed = 0;
        rows.forEach(r => {
            syncSessionLines(r.session_id, (syncErr) => {
                if (syncErr) console.error(`Error auto-syncing session #${r.session_id} for setlist #${stId}:`, syncErr);
                completed++;
                if (completed === rows.length && callback) {
                    callback();
                }
            });
        });
    });
}

// Helper to automatically re-sync any session that uses a given song (via setlist_items or custom arrangements)
function syncSessionsUsingSong(songId, callback) {
    const sId = parseInt(songId, 10);
    if (!sId) {
        if (callback) callback();
        return;
    }
    const sql = `
        SELECT DISTINCT ss.session_id
        FROM session_setlists ss
        WHERE ss.setlist_id IN (
            SELECT DISTINCT si.setlist_id 
            FROM setlist_items si 
            JOIN song_sequences sq ON si.section_id = sq.sequence_id 
            WHERE sq.song_id = ?
            UNION
            SELECT DISTINCT ca.setlist_id 
            FROM setlists_custom_arrangements ca 
            WHERE ca.song_id = ?
        )
        UNION
        SELECT DISTINCT sl.session_id 
        FROM session_lines sl 
        WHERE sl.song_id = ?
    `;
    db.query(sql, [sId, sId, sId], (err, rows) => {
        if (err || !rows || rows.length === 0) {
            if (callback) callback();
            return;
        }
        let completed = 0;
        rows.forEach(r => {
            syncSessionLines(r.session_id, (syncErr) => {
                if (syncErr) console.error(`Error auto-syncing session #${r.session_id} for song #${sId}:`, syncErr);
                completed++;
                if (completed === rows.length && callback) {
                    callback();
                }
            });
        });
    });
}

// Helper function to sync all lyrics & chords from all setlists in a session into session_lines table
function syncSessionLines(sessionId, callback) {
    const sId = parseInt(sessionId, 10);
    if (!sId) return callback ? callback(new Error('Invalid session ID')) : null;

    // 1. Get all session_setlists for this session in order
    const querySetlists = `
        SELECT ss.session_setlist_id, ss.session_id, ss.setlist_id, ss.set_order, s.setlist_name
        FROM session_setlists ss
        JOIN setlists s ON ss.setlist_id = s.setlist_id
        WHERE ss.session_id = ?
        ORDER BY ss.set_order ASC, ss.session_setlist_id ASC
    `;

    db.query(querySetlists, [sId], (err, sessionSetlists) => {
        if (err) return callback ? callback(err) : null;
        if (!sessionSetlists || sessionSetlists.length === 0) {
            db.query('DELETE FROM session_lines WHERE session_id = ?', [sId], (delErr) => {
                if (delErr) return callback ? callback(delErr) : null;
                return callback ? callback(null, { syncedCount: 0 }) : null;
            });
            return;
        }

        // 2. Fetch existing session_lines to preserve user configured ableton positions and manually inserted lines
        db.query('SELECT * FROM session_lines WHERE session_id = ? ORDER BY line_order ASC', [sId], (exErr, existingRows) => {
            if (exErr) return callback ? callback(exErr) : null;

            const primaryMap = new Map();
            const fallbackItemMap = new Map();
            const fallbackOccurMap = new Map();
            const occurTracker = new Map();
            const customLinesMap = new Map();
            const lastSourceByItem = new Map();

            (existingRows || []).forEach(row => {
                const itemKey = `${row.session_setlist_id}_${row.item_order}`;
                const itemType = row.item_type || 'STANDARD';
                const targetId = row.target_id || 0;

                if (row.source_line_id) {
                    lastSourceByItem.set(itemKey, row.source_line_id);

                    // Track occurrence count for EVERY row with source_line_id to guarantee exact 1:1 occurrence mapping
                    const occKey = `${row.setlist_id}_${itemType}_${targetId}_${row.source_line_id}`;
                    const curOcc = occurTracker.get(occKey) || 0;
                    occurTracker.set(occKey, curOcc + 1);

                    if (row.ableton_position || row.notes) {
                        const val = {
                            ableton_position: row.ableton_position || null,
                            notes: row.notes || null
                        };

                        // Primary: exact session_setlist_id + item_order + item_type + target_id + source_line_id
                        primaryMap.set(`${row.session_setlist_id}_${row.item_order}_${itemType}_${targetId}_${row.source_line_id}`, val);

                        // Secondary fallback: setlist_id + item_order + item_type + target_id + source_line_id
                        fallbackItemMap.set(`${row.setlist_id}_${row.item_order}_${itemType}_${targetId}_${row.source_line_id}`, val);

                        // Tertiary fallback: occurrence count of this source_line_id in this target item
                        fallbackOccurMap.set(`${occKey}_${curOcc}`, val);
                    }
                } else {
                    // Manually added line (source_line_id is null)
                    if (!customLinesMap.has(itemKey)) {
                        customLinesMap.set(itemKey, []);
                    }
                    customLinesMap.get(itemKey).push({
                        after_source_line_id: lastSourceByItem.get(itemKey) || null,
                        session_id: sId,
                        session_setlist_id: row.session_setlist_id,
                        setlist_id: row.setlist_id,
                        set_order: row.set_order,
                        item_order: row.item_order,
                        item_type: row.item_type || 'STANDARD',
                        target_id: row.target_id,
                        source_line_id: null,
                        song_id: row.song_id,
                        song_title: row.song_title,
                        section_name: row.section_name,
                        artist: row.artist || '',
                        chords_text: row.chords_text || '',
                        lyrics_text: row.lyrics_text || '',
                        ableton_position: row.ableton_position || null,
                        notes: row.notes || null
                    });
                }
            });

            // 3. For each session_setlist, fetch items and their lines
            let compiledLines = [];
            let processedSetlists = 0;

            sessionSetlists.forEach((ss, ssIndex) => {
                // Fetch standard items
                const stdSql = `
                    SELECT 
                        si.item_id,
                        si.setlist_id,
                        si.section_id,
                        si.sequence_order,
                        'STANDARD' AS item_type,
                        ss.section_type AS section_name,
                        ss.sequence_number AS song_seq_num,
                        s.song_id,
                        s.title AS song_title,
                        s.artist
                    FROM setlist_items si
                    JOIN song_sequences ss ON si.section_id = ss.sequence_id
                    JOIN songs s ON ss.song_id = s.song_id
                    WHERE si.setlist_id = ?
                    ORDER BY si.sequence_order ASC, si.item_id ASC
                `;

                // Fetch custom items
                const customSql = `
                    SELECT 
                        sca.ca_id AS item_id,
                        sca.setlist_id,
                        sca.song_id,
                        sca.ca_name AS section_name,
                        sca.arrangement_type AS item_type,
                        sca.sequence_order,
                        COALESCE(s.title, sca.ca_name) AS song_title,
                        s.artist
                    FROM setlists_custom_arrangements sca
                    LEFT JOIN songs s ON sca.song_id = s.song_id
                    WHERE sca.setlist_id = ?
                    ORDER BY sca.sequence_order ASC, sca.ca_id ASC
                `;

                db.query(stdSql, [ss.setlist_id], (stdErr, stdItems) => {
                    if (stdErr) return callback ? callback(stdErr) : null;

                    db.query(customSql, [ss.setlist_id], (caErr, caItems) => {
                        if (caErr) return callback ? callback(caErr) : null;

                        const stdList = stdItems || [];
                        const customList = caItems || [];

                        // Fetch lines for all standard sections used in this setlist
                        const secIds = [...new Set(stdList.map(i => i.section_id))];
                        const caIds = [...new Set(customList.map(c => c.item_id))];

                        const fetchSecLines = (cb) => {
                            if (secIds.length === 0) return cb({});
                            db.query(
                                'SELECT line_id, sequence_id, order_number, lyrics_text, chords_text FROM section_lines WHERE sequence_id IN (?) ORDER BY order_number ASC, line_id ASC',
                                [secIds],
                                (lErr, lRows) => {
                                    const map = {};
                                    (!lErr && lRows ? lRows : []).forEach(l => {
                                        if (!map[l.sequence_id]) map[l.sequence_id] = [];
                                        map[l.sequence_id].push(l);
                                    });
                                    cb(map);
                                }
                            );
                        };

                        const fetchCaLines = (cb) => {
                            if (caIds.length === 0) return cb({});
                            db.query(
                                'SELECT line_id, ca_id, order_number, lyrics_text, chords_text FROM custom_arrangement_lines WHERE ca_id IN (?) ORDER BY order_number ASC, line_id ASC',
                                [caIds],
                                (lErr, lRows) => {
                                    const map = {};
                                    (!lErr && lRows ? lRows : []).forEach(l => {
                                        if (!map[l.ca_id]) map[l.ca_id] = [];
                                        map[l.ca_id].push(l);
                                    });
                                    cb(map);
                                }
                            );
                        };

                        fetchSecLines((secLinesMap) => {
                            fetchCaLines((caLinesMap) => {
                                // Merge and sort items strictly by sequence_order ASC, item_id ASC
                                const allItems = [...stdList, ...customList].sort((a, b) => {
                                    if (a.sequence_order !== b.sequence_order) {
                                        return a.sequence_order - b.sequence_order;
                                    }
                                    if (a.item_id !== b.item_id) {
                                        return a.item_id - b.item_id;
                                    }
                                    return (a.item_type === 'STANDARD' ? 0 : 1) - (b.item_type === 'STANDARD' ? 0 : 1);
                                });

                                const setlistLinesWithCustom = [];

                                allItems.forEach((item, itemIdx) => {
                                    const itemOrder = itemIdx + 1; // 1-based sequential order of items in this setlist
                                    const itemKey = `${ss.session_setlist_id}_${itemOrder}`;
                                    const isStd = (item.item_type === 'STANDARD');
                                    const targetId = isStd ? item.section_id : item.item_id;
                                    const rawLines = isStd ? (secLinesMap[item.section_id] || []) : (caLinesMap[item.item_id] || []);

                                    let itemLines = [];
                                    if (rawLines.length > 0) {
                                        itemLines = rawLines.map(rl => ({
                                            session_id: sId,
                                            session_setlist_id: ss.session_setlist_id,
                                            setlist_id: ss.setlist_id,
                                            set_order: ss.set_order,
                                            item_order: itemOrder,
                                            item_type: item.item_type,
                                            target_id: targetId,
                                            source_line_id: rl.line_id,
                                            song_id: item.song_id,
                                            song_title: item.song_title,
                                            section_name: item.section_name,
                                            artist: item.artist || '',
                                            chords_text: rl.chords_text || '',
                                            lyrics_text: rl.lyrics_text || '',
                                            ableton_position: null,
                                            notes: null
                                        }));
                                    } else {
                                        // Section with no lines yet
                                        itemLines = [{
                                            session_id: sId,
                                            session_setlist_id: ss.session_setlist_id,
                                            setlist_id: ss.setlist_id,
                                            set_order: ss.set_order,
                                            item_order: itemOrder,
                                            item_type: item.item_type,
                                            target_id: targetId,
                                            source_line_id: null,
                                            song_id: item.song_id,
                                            song_title: item.song_title,
                                            section_name: item.section_name,
                                            artist: item.artist || '',
                                            chords_text: '',
                                            lyrics_text: '',
                                            ableton_position: null,
                                            notes: null
                                        }];
                                    }

                                    // Merge manual custom lines if any
                                    const customs = customLinesMap.get(itemKey) || [];
                                    if (customs.length === 0) {
                                        setlistLinesWithCustom.push(...itemLines);
                                    } else {
                                        const merged = [...itemLines];
                                        customs.forEach(c => {
                                            if (!c.after_source_line_id) {
                                                merged.unshift(c);
                                            } else {
                                                const idx = merged.findIndex(m => m.source_line_id === c.after_source_line_id);
                                                if (idx !== -1) {
                                                    merged.splice(idx + 1, 0, c);
                                                } else {
                                                    merged.push(c);
                                                }
                                            }
                                        });
                                        setlistLinesWithCustom.push(...merged);
                                    }
                                });

                                compiledLines[ssIndex] = setlistLinesWithCustom;
                                processedSetlists++;

                                if (processedSetlists === sessionSetlists.length) {
                                    const flatLines = compiledLines.flat();
                                    const lookupOccurTracker = new Map();

                                    const finalLines = flatLines.map((fl, idx) => {
                                        let pos = fl.ableton_position;
                                        let notes = fl.notes;
                                        if (fl.source_line_id) {
                                            const itemType = fl.item_type || 'STANDARD';
                                            const targetId = fl.target_id || 0;
                                            const pKey = `${fl.session_setlist_id}_${fl.item_order}_${itemType}_${targetId}_${fl.source_line_id}`;
                                            const fKey = `${fl.setlist_id}_${fl.item_order}_${itemType}_${targetId}_${fl.source_line_id}`;
                                            const occKey = `${fl.setlist_id}_${itemType}_${targetId}_${fl.source_line_id}`;
                                            const occNum = lookupOccurTracker.get(occKey) || 0;
                                            lookupOccurTracker.set(occKey, occNum + 1);

                                            const preserved = primaryMap.get(pKey) || 
                                                              fallbackItemMap.get(fKey) || 
                                                              fallbackOccurMap.get(`${occKey}_${occNum}`) || {};
                                            pos = preserved.ableton_position || null;
                                            notes = preserved.notes || null;
                                        }

                                        return [
                                            fl.session_id,
                                            fl.session_setlist_id,
                                            fl.setlist_id,
                                            fl.set_order,
                                            fl.item_order,
                                            idx + 1, // continuous sequential line_order across all setlists
                                            fl.item_type,
                                            fl.target_id,
                                            fl.source_line_id || null,
                                            fl.song_id,
                                            fl.song_title,
                                            fl.section_name,
                                            fl.artist,
                                            fl.chords_text,
                                            fl.lyrics_text,
                                            pos || null,
                                            notes || null
                                        ];
                                    });

                            if (finalLines.length === 0) {
                                db.query('DELETE FROM session_lines WHERE session_id = ?', [sId], (delErr) => {
                                    if (delErr) return callback ? callback(delErr) : null;
                                    return callback ? callback(null, { syncedCount: 0 }) : null;
                                });
                                return;
                            }

                            db.getConnection((connErr, conn) => {
                                if (connErr) return callback ? callback(connErr) : null;

                                conn.beginTransaction((txErr) => {
                                    if (txErr) {
                                        conn.release();
                                        return callback ? callback(txErr) : null;
                                    }

                                    conn.query('DELETE FROM session_lines WHERE session_id = ?', [sId], (dErr) => {
                                        if (dErr) {
                                            return conn.rollback(() => {
                                                conn.release();
                                                if (callback) callback(dErr);
                                            });
                                        }

                                        const insertSql = `
                                            INSERT INTO session_lines (
                                                session_id, session_setlist_id, setlist_id, set_order, item_order,
                                                line_order, item_type, target_id, source_line_id, song_id,
                                                song_title, section_name, artist, chords_text, lyrics_text,
                                                ableton_position, notes
                                            ) VALUES ?
                                        `;

                                        conn.query(insertSql, [finalLines], (insErr, insRes) => {
                                            if (insErr) {
                                                return conn.rollback(() => {
                                                    conn.release();
                                                    if (callback) callback(insErr);
                                                });
                                            }

                                            conn.commit((cErr) => {
                                                if (cErr) {
                                                    return conn.rollback(() => {
                                                        conn.release();
                                                        if (callback) callback(cErr);
                                                    });
                                                }
                                                conn.release();
                                                console.log(`Synced ${finalLines.length} lines sequentially for session #${sId}`);
                                                return callback ? callback(null, { syncedCount: finalLines.length }) : null;
                                            });
                                        });
                                    });
                                });
                            });
                        }
                    });
                });
            });
        });
    });
        });
    });
}

// POST /api/admin/sessions/add - Add new Session (with optional initial setlist)
app.post('/api/admin/sessions/add', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const { session_name, venue, status, event_date, notes, initial_setlist_id } = req.body;
    if (!session_name) {
        return res.redirect('/admin/sessions?error=' + encodeURIComponent('Session name is required'));
    }

    const dateVal = event_date || new Date();
    db.query(
        'INSERT INTO sessions (session_name, venue, status, event_date, notes) VALUES (?, ?, ?, ?, ?)',
        [session_name.trim(), venue ? venue.trim() : 'Main Stage', status || 'PLANNED', dateVal, notes || ''],
        (err, result) => {
            if (err) {
                console.error('Error adding session:', err);
                return res.redirect('/admin/sessions?error=' + encodeURIComponent('Database error adding session'));
            }

            const newSessionId = result.insertId;

            // If initial setlist was chosen, link it immediately and sync lines
            if (initial_setlist_id && parseInt(initial_setlist_id, 10)) {
                const initSetlistId = parseInt(initial_setlist_id, 10);
                db.query('SELECT time_signature FROM setlists WHERE setlist_id = ?', [initSetlistId], (stErr, stRows) => {
                    const meter = (!stErr && stRows && stRows.length > 0 && stRows[0].time_signature) ? stRows[0].time_signature : '4/4';
                    db.query(
                        'INSERT INTO session_setlists (session_id, setlist_id, set_order, time_signature) VALUES (?, ?, 1, ?)',
                        [newSessionId, initSetlistId, meter],
                        (ssErr) => {
                            if (ssErr) console.error('Error linking initial setlist:', ssErr);
                            syncSessionLines(newSessionId, () => {
                                res.redirect('/admin/sessions?success=' + encodeURIComponent(`Session "${session_name.trim()}" created with setlist!`) + '&sessionId=' + newSessionId);
                            });
                        }
                    );
                });
            } else {
                res.redirect('/admin/sessions?success=' + encodeURIComponent(`Session "${session_name.trim()}" created successfully!`) + '&sessionId=' + newSessionId);
            }
        }
    );
});

// POST /api/admin/sessions/edit/:id - Edit Session Details
app.post('/api/admin/sessions/edit/:id', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const sessionId = req.params.id;
    const { session_name, venue, status, event_date, notes } = req.body;

    if (!session_name) {
        return res.redirect('/admin/sessions?error=' + encodeURIComponent('Session name is required') + '&sessionId=' + sessionId);
    }

    const dateVal = event_date || new Date();
    db.query(
        'UPDATE sessions SET session_name = ?, venue = ?, status = ?, event_date = ?, notes = ? WHERE session_id = ?',
        [session_name.trim(), venue ? venue.trim() : 'Main Stage', status || 'PLANNED', dateVal, notes || '', sessionId],
        (err, result) => {
            if (err) {
                console.error('Error updating session:', err);
                return res.redirect('/admin/sessions?error=' + encodeURIComponent('Database error updating session') + '&sessionId=' + sessionId);
            }
            res.redirect('/admin/sessions?success=' + encodeURIComponent(`Session updated successfully!`) + '&sessionId=' + sessionId);
        }
    );
});

// POST /api/admin/sessions/delete/:id - Delete Session
app.post('/api/admin/sessions/delete/:id', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const sessionId = req.params.id;
    db.query('DELETE FROM sessions WHERE session_id = ?', [sessionId], (err, result) => {
        if (err) {
            console.error('Error deleting session:', err);
            return res.redirect('/admin/sessions?error=' + encodeURIComponent('Database error deleting session'));
        }
        res.redirect('/admin/sessions?success=' + encodeURIComponent('Session deleted successfully!'));
    });
});

// POST /api/admin/sessions/:id/setlists/add - Add previously created Setlist to Session
app.post('/api/admin/sessions/:id/setlists/add', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const sessionId = parseInt(req.params.id, 10);
    const setlistId = parseInt(req.body.setlist_id, 10);
    const isAjax = req.xhr || req.headers['x-requested-with'] === 'XMLHttpRequest' || req.is('json');

    if (!sessionId || !setlistId) {
        if (isAjax) return res.status(400).json({ success: false, error: 'Session ID and Setlist are required' });
        return res.redirect(`/admin/sessions?error=${encodeURIComponent('Please select a valid setlist')}&sessionId=${sessionId}`);
    }

    // Verify session exists
    db.query('SELECT session_name FROM sessions WHERE session_id = ?', [sessionId], (sErr, sRows) => {
        if (sErr || !sRows || sRows.length === 0) {
            if (isAjax) return res.status(404).json({ success: false, error: 'Session not found' });
            return res.redirect(`/admin/sessions?error=${encodeURIComponent('Session not found')}`);
        }

        // Verify setlist exists
        db.query('SELECT setlist_name, time_signature FROM setlists WHERE setlist_id = ?', [setlistId], (stErr, stRows) => {
            if (stErr || !stRows || stRows.length === 0) {
                if (isAjax) return res.status(404).json({ success: false, error: 'Setlist not found' });
                return res.redirect(`/admin/sessions?error=${encodeURIComponent('Setlist not found')}&sessionId=${sessionId}`);
            }

            const setlistName = stRows[0].setlist_name;
            const meter = (req.body.time_signature && req.body.time_signature.trim()) 
                ? req.body.time_signature.trim() 
                : (stRows[0].time_signature || '4/4');

            // Determine set_order
            let requestedOrder = parseInt(req.body.set_order, 10);
            if (requestedOrder && requestedOrder > 0) {
                insertSessionSetlist(requestedOrder);
            } else {
                db.query('SELECT COALESCE(MAX(set_order), 0) + 1 AS nextOrder FROM session_setlists WHERE session_id = ?', [sessionId], (oErr, oRes) => {
                    const nextOrder = (!oErr && oRes && oRes.length > 0) ? oRes[0].nextOrder : 1;
                    insertSessionSetlist(nextOrder);
                });
            }

            function insertSessionSetlist(order) {
                db.query(
                    'INSERT INTO session_setlists (session_id, setlist_id, set_order, time_signature) VALUES (?, ?, ?, ?)',
                    [sessionId, setlistId, order, meter],
                    (insErr, result) => {
                        if (insErr) {
                            console.error('Error linking setlist to session:', insErr);
                            if (isAjax) return res.status(500).json({ success: false, error: 'Database error adding setlist to session' });
                            return res.redirect(`/admin/sessions?error=${encodeURIComponent('Database error adding setlist to session')}&sessionId=${sessionId}`);
                        }

                        console.log(`Linked setlist #${setlistId} ("${setlistName}", ${meter}) to session #${sessionId} as set #${order}`);

                        // Sync lines into session_lines table automatically
                        syncSessionLines(sessionId, (syncErr) => {
                            if (syncErr) console.error('Error syncing session lines after add:', syncErr);
                            refreshSessionTimelineRanges(sessionId);

                            if (isAjax) {
                                return res.json({
                                    success: true,
                                    insertId: result.insertId,
                                    message: `Setlist "${setlistName}" (${meter}) added and synced with session successfully!`
                                });
                            }
                            res.redirect(`/admin/sessions?success=${encodeURIComponent(`Setlist "${setlistName}" (${meter}) added and synced with session!`)}&sessionId=${sessionId}`);
                        });
                    }
                );
            }
        });
    });
});

// POST /api/admin/sessions/:id/setlists/edit/:sessionSetlistId - Update Session Setlist Time Signature & Order
app.post('/api/admin/sessions/:id/setlists/edit/:sessionSetlistId', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const sessionId = parseInt(req.params.id, 10);
    const sessionSetlistId = parseInt(req.params.sessionSetlistId, 10);
    const { time_signature, set_order } = req.body;
    const meter = (time_signature && time_signature.trim()) ? time_signature.trim() : '4/4';
    const order = parseInt(set_order, 10);

    const updateSql = (order && order > 0) 
        ? 'UPDATE session_setlists SET time_signature = ?, set_order = ? WHERE session_setlist_id = ? AND session_id = ?'
        : 'UPDATE session_setlists SET time_signature = ? WHERE session_setlist_id = ? AND session_id = ?';
    const params = (order && order > 0) ? [meter, order, sessionSetlistId, sessionId] : [meter, sessionSetlistId, sessionId];

    db.query(updateSql, params, (err) => {
        if (err) {
            console.error('Error updating session setlist:', err);
            return res.redirect(`/admin/sessions?error=${encodeURIComponent('Failed to update session setlist')}&sessionId=${sessionId}`);
        }
        refreshSessionTimelineRanges(sessionId);
        res.redirect(`/admin/sessions?success=${encodeURIComponent('Session setlist updated successfully')}&sessionId=${sessionId}`);
    });
});

// POST /api/admin/sessions/:id/setlists/remove/:sessionSetlistId - Remove Setlist from Session
app.post('/api/admin/sessions/:id/setlists/remove/:sessionSetlistId', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const sessionId = parseInt(req.params.id, 10);
    const sessionSetlistId = parseInt(req.params.sessionSetlistId, 10);
    const isAjax = req.xhr || req.headers['x-requested-with'] === 'XMLHttpRequest' || req.is('json');

    db.query(
        'DELETE FROM session_setlists WHERE session_setlist_id = ? AND session_id = ?',
        [sessionSetlistId, sessionId],
        (err, result) => {
            if (err) {
                console.error('Error removing setlist from session:', err);
                if (isAjax) return res.status(500).json({ success: false, error: 'Failed to remove setlist from session' });
                return res.redirect(`/admin/sessions?error=${encodeURIComponent('Failed to remove setlist from session')}&sessionId=${sessionId}`);
            }

            console.log(`Removed session_setlist #${sessionSetlistId} from session #${sessionId}`);

            // Automatically re-sync session_lines table
            syncSessionLines(sessionId, (syncErr) => {
                if (syncErr) console.error('Error syncing session lines after remove:', syncErr);
                refreshSessionTimelineRanges(sessionId);

                if (isAjax) {
                    return res.json({ success: true, message: 'Setlist removed and session lines synced' });
                }
                res.redirect(`/admin/sessions?success=${encodeURIComponent('Setlist removed and session lines synced')}&sessionId=${sessionId}`);
            });
        }
    );
});

// POST /api/admin/sessions/:id/setlists/move - Move Setlist Up or Down in Session
app.post('/api/admin/sessions/:id/setlists/move', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const sessionId = parseInt(req.params.id, 10);
    const sessionSetlistId = parseInt(req.body.session_setlist_id, 10);
    const direction = req.body.direction; // 'up' or 'down'

    if (!sessionId || !sessionSetlistId || !['up', 'down'].includes(direction)) {
        return res.redirect(`/admin/sessions?sessionId=${sessionId}`);
    }

    db.query(
        'SELECT session_setlist_id, set_order FROM session_setlists WHERE session_id = ? ORDER BY set_order ASC, session_setlist_id ASC',
        [sessionId],
        (err, rows) => {
            if (err || !rows || rows.length < 2) {
                return res.redirect(`/admin/sessions?sessionId=${sessionId}`);
            }

            const currentIndex = rows.findIndex(r => r.session_setlist_id === sessionSetlistId);
            if (currentIndex === -1) {
                return res.redirect(`/admin/sessions?sessionId=${sessionId}`);
            }

            const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
            if (targetIndex < 0 || targetIndex >= rows.length) {
                return res.redirect(`/admin/sessions?sessionId=${sessionId}`);
            }

            const currentItem = rows[currentIndex];
            const targetItem = rows[targetIndex];

            // Normalize orders if they are identical
            let currentOrder = currentItem.set_order;
            let targetOrder = targetItem.set_order;
            if (currentOrder === targetOrder) {
                currentOrder = currentIndex + 1;
                targetOrder = targetIndex + 1;
            }

            db.query(
                'UPDATE session_setlists SET set_order = ? WHERE session_setlist_id = ?',
                [targetOrder, currentItem.session_setlist_id],
                (updErr1) => {
                    if (updErr1) return res.redirect(`/admin/sessions?error=${encodeURIComponent('Error updating setlist order')}&sessionId=${sessionId}`);
                    db.query(
                        'UPDATE session_setlists SET set_order = ? WHERE session_setlist_id = ?',
                        [currentOrder, targetItem.session_setlist_id],
                        (updErr2) => {
                            // Automatically re-sync session_lines so the new order reflects immediately
                            syncSessionLines(sessionId, (syncErr) => {
                                if (syncErr) console.error('Error syncing session lines after move:', syncErr);
                                refreshSessionTimelineRanges(sessionId);
                                res.redirect(`/admin/sessions?success=${encodeURIComponent('Setlist order updated and lines synced')}&sessionId=${sessionId}`);
                            });
                        }
                    );
                }
            );
        }
    );
});

// POST /api/admin/sessions/:id/sync - Manually Trigger Sync of Session Lines with Setlists
app.post('/api/admin/sessions/:id/sync', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const sessionId = parseInt(req.params.id, 10);
    const isAjax = req.xhr || req.headers['x-requested-with'] === 'XMLHttpRequest' || req.is('json');

    syncSessionLines(sessionId, (err, result) => {
        if (err) {
            console.error('Error syncing session lines:', err);
            if (isAjax) return res.status(500).json({ success: false, error: 'Failed to sync session lines' });
            return res.redirect(`/admin/sessions?error=${encodeURIComponent('Failed to sync session lines')}&sessionId=${sessionId}`);
        }

        refreshSessionTimelineRanges(sessionId);
        const count = result ? result.syncedCount : 0;
        if (isAjax) {
            return res.json({
                success: true,
                syncedCount: count,
                message: `Successfully synchronized ${count} lines for this session!`
            });
        }
        res.redirect(`/admin/sessions?success=${encodeURIComponent(`Successfully synchronized ${count} lines with setlists!`)}&sessionId=${sessionId}`);
    });
});

// GET /api/admin/sessions/:id/sheet - Fetch Lyrics & Chords from session_lines Table
app.get('/api/admin/sessions/:id/sheet', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const sessionId = parseInt(req.params.id, 10);
    const setlistId = req.query.setlistId ? parseInt(req.query.setlistId, 10) : null;

    if (!sessionId) {
        return res.status(400).json({ success: false, error: 'Session ID is required' });
    }

    db.query('SELECT * FROM sessions WHERE session_id = ?', [sessionId], (sErr, sRows) => {
        if (sErr || !sRows || sRows.length === 0) {
            return res.status(404).json({ success: false, error: 'Session not found' });
        }
        const session = sRows[0];

        // Check if session_lines has records; if 0, auto-sync first
        db.query('SELECT COUNT(*) as lineCount FROM session_lines WHERE session_id = ?', [sessionId], (cntErr, cntRes) => {
            const hasLines = (!cntErr && cntRes && cntRes.length > 0 && cntRes[0].lineCount > 0);

            if (!hasLines) {
                // Auto-sync first
                syncSessionLines(sessionId, (syncErr) => {
                    fetchLines();
                });
            } else {
                fetchLines();
            }

            function fetchLines() {
                // Also fetch linked setlists with their line counts for instant switching in modal
                const qSetlists = `
                    SELECT 
                        ss.session_setlist_id,
                        ss.setlist_id,
                        ss.set_order,
                        COALESCE(ss.time_signature, s.time_signature, '4/4') AS time_signature,
                        s.setlist_name,
                        COUNT(sl.session_line_id) AS line_count
                    FROM session_setlists ss
                    JOIN setlists s ON ss.setlist_id = s.setlist_id
                    LEFT JOIN session_lines sl ON ss.session_id = sl.session_id AND ss.setlist_id = sl.setlist_id
                    WHERE ss.session_id = ?
                    GROUP BY ss.session_setlist_id, ss.setlist_id, ss.set_order, s.setlist_name, ss.time_signature, s.time_signature
                    ORDER BY ss.set_order ASC, ss.session_setlist_id ASC
                `;

                db.query(qSetlists, [sessionId], (stErr, sessionSetlists) => {
                    let sql = 'SELECT * FROM session_lines WHERE session_id = ?';
                    const params = [sessionId];

                    if (setlistId) {
                        sql += ' AND setlist_id = ?';
                        params.push(setlistId);
                    }

                    sql += ' ORDER BY line_order ASC';

                    db.query(sql, params, (err, rows) => {
                        if (err) {
                            console.error('Error fetching session_lines:', err);
                            return res.status(500).json({ success: false, error: 'Failed to fetch session lines' });
                        }

                        const lineRows = rows || [];

                        // Group lines by item for display
                        const itemsMap = new Map();
                        lineRows.forEach(r => {
                            const itemKey = `${r.session_setlist_id}_${r.set_order}_${r.item_order}_${r.item_type}_${r.target_id}_${r.section_name}`;
                            if (!itemsMap.has(itemKey)) {
                                itemsMap.set(itemKey, {
                                    session_setlist_id: r.session_setlist_id,
                                    setlist_id: r.setlist_id,
                                    set_order: r.set_order,
                                    item_order: r.item_order,
                                    item_type: r.item_type,
                                    target_id: r.target_id,
                                    song_id: r.song_id,
                                    song_title: r.song_title,
                                    section_name: r.section_name,
                                    artist: r.artist,
                                    lines: []
                                });
                            }
                            itemsMap.get(itemKey).lines.push({
                                session_line_id: r.session_line_id,
                                line_order: r.line_order,
                                source_line_id: r.source_line_id,
                                chords_text: r.chords_text || '',
                                lyrics_text: r.lyrics_text || '',
                                ableton_position: r.ableton_position || '',
                                notes: r.notes || '',
                                song_title: r.song_title || '',
                                section_name: r.section_name || ''
                            });
                        });

                        res.json({
                            success: true,
                            session_id: sessionId,
                            session_name: session.session_name,
                            setlist_id: setlistId,
                            setlists: sessionSetlists || [],
                            total_lines: lineRows.length,
                            items: Array.from(itemsMap.values()),
                            lines: lineRows
                        });
                    });
                });
            }
        });
    });
});

// POST /api/admin/sessions/:id/lines/save-positions - Batch update Ableton Beat Position (e.g. 12.1, 12.2)
app.post('/api/admin/sessions/:id/lines/save-positions', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const sessionId = parseInt(req.params.id, 10);
    const updates = Array.isArray(req.body.lines) ? req.body.lines : [];

    if (!sessionId || updates.length === 0) {
        return res.status(400).json({ success: false, error: 'No line updates provided' });
    }

    let completed = 0;
    let hasError = false;

    updates.forEach(u => {
        const lineId = parseInt(u.session_line_id, 10);
        const pos = (u.ableton_position !== undefined && u.ableton_position !== null) ? String(u.ableton_position).trim() : null;

        db.query(
            'UPDATE session_lines SET ableton_position = ? WHERE session_line_id = ? AND session_id = ?',
            [pos || null, lineId, sessionId],
            (err) => {
                if (err && !hasError) {
                    hasError = true;
                    console.error('Error updating session line position:', err);
                    return res.status(500).json({ success: false, error: 'Database update failed' });
                }
                completed++;
                if (completed === updates.length && !hasError) {
                    console.log(`Updated Ableton position for ${updates.length} lines in session #${sessionId}`);
                    refreshSessionTimelineRanges(sessionId);
                    refreshSessionStopCues(sessionId);
                    return res.json({
                        success: true,
                        updatedCount: updates.length,
                        message: `Saved Ableton position for ${updates.length} lines successfully!`
                    });
                }
            }
        );
    });
});

// POST /api/admin/sessions/:id/lines/insert - Insert a new chord/lyric line at any position in session sheet
app.post('/api/admin/sessions/:id/lines/insert', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const sessionId = parseInt(req.params.id, 10);
    const {
        target_session_line_id,
        insert_position, // 'after' or 'before'
        chords_text,
        lyrics_text,
        ableton_position,
        session_setlist_id,
        item_order,
        setlist_id,
        set_order,
        song_title,
        section_name,
        artist
    } = req.body;

    if (!sessionId) {
        return res.status(400).json({ success: false, error: 'Invalid session ID' });
    }

    const chords = (chords_text !== undefined && chords_text !== null) ? String(chords_text).trim() : '';
    const lyrics = (lyrics_text !== undefined && lyrics_text !== null) ? String(lyrics_text).trim() : '';
    const pos = (ableton_position !== undefined && ableton_position !== null) ? String(ableton_position).trim() : null;

    if (!chords && !lyrics && !pos) {
        return res.status(400).json({ success: false, error: 'Please enter chords, lyrics, or an Ableton beat position' });
    }

    db.getConnection((connErr, conn) => {
        if (connErr) {
            console.error('DB Connection error:', connErr);
            return res.status(500).json({ success: false, error: 'Database connection failed' });
        }

        conn.beginTransaction((txErr) => {
            if (txErr) {
                conn.release();
                return res.status(500).json({ success: false, error: 'Failed to start transaction' });
            }

            const rollback = (err, msg) => {
                conn.rollback(() => {
                    conn.release();
                    console.error(msg, err);
                    res.status(500).json({ success: false, error: msg });
                });
            };

            // Case A: Inserting relative to an existing target line
            if (target_session_line_id) {
                const targetLineId = parseInt(target_session_line_id, 10);
                conn.query(
                    'SELECT * FROM session_lines WHERE session_line_id = ?',
                    [targetLineId],
                    (tErr, tRows) => {
                        if (tErr) return rollback(tErr, 'Error fetching target line');
                        if (!tRows || tRows.length === 0) {
                            return rollback(new Error('Target line not found'), 'Target line not found');
                        }

                        const target = tRows[0];
                        const lineSessionId = target.session_id || sessionId;
                        const newOrder = (insert_position === 'before') ? target.line_order : (target.line_order + 1);

                        // Shift all subsequent lines by +1
                        conn.query(
                            'UPDATE session_lines SET line_order = line_order + 1 WHERE session_id = ? AND line_order >= ?',
                            [lineSessionId, newOrder],
                            (shiftErr) => {
                                if (shiftErr) return rollback(shiftErr, 'Error shifting lines');

                                const insertSql = `
                                    INSERT INTO session_lines (
                                        session_id, session_setlist_id, setlist_id, set_order, item_order,
                                        line_order, item_type, target_id, source_line_id, song_id,
                                        song_title, section_name, artist, chords_text, lyrics_text,
                                        ableton_position, notes
                                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, NULL)
                                `;

                                const insertVals = [
                                    lineSessionId,
                                    target.session_setlist_id,
                                    target.setlist_id,
                                    target.set_order,
                                    target.item_order,
                                    newOrder,
                                    target.item_type || 'STANDARD',
                                    target.target_id,
                                    target.song_id,
                                    target.song_title,
                                    target.section_name,
                                    target.artist,
                                    chords,
                                    lyrics,
                                    pos || null
                                ];

                                conn.query(insertSql, insertVals, (insErr, insRes) => {
                                    if (insErr) return rollback(insErr, 'Error inserting new line');

                                    conn.commit((cErr) => {
                                        if (cErr) return rollback(cErr, 'Error committing transaction');
                                        conn.release();
                                        return res.json({
                                            success: true,
                                            newLineId: insRes.insertId,
                                            line_order: newOrder,
                                            message: 'New line successfully inserted into session sheet!'
                                        });
                                    });
                                });
                            }
                        );
                    }
                );
            } else {
                // Case B: Inserting into an item/section by item_order
                const sSetlistId = parseInt(session_setlist_id, 10);
                const itOrder = parseInt(item_order, 10);

                conn.query(
                    'SELECT * FROM session_lines WHERE session_id = ? AND session_setlist_id = ? AND item_order = ? ORDER BY line_order DESC LIMIT 1',
                    [sessionId, sSetlistId, itOrder],
                    (itErr, itRows) => {
                        if (itErr) return rollback(itErr, 'Error querying section lines');

                        if (itRows && itRows.length > 0) {
                            const lastLine = itRows[0];
                            const newOrder = lastLine.line_order + 1;

                            conn.query(
                                'UPDATE session_lines SET line_order = line_order + 1 WHERE session_id = ? AND line_order >= ?',
                                [sessionId, newOrder],
                                (shiftErr) => {
                                    if (shiftErr) return rollback(shiftErr, 'Error shifting lines');

                                    const insertSql = `
                                        INSERT INTO session_lines (
                                            session_id, session_setlist_id, setlist_id, set_order, item_order,
                                            line_order, item_type, target_id, source_line_id, song_id,
                                            song_title, section_name, artist, chords_text, lyrics_text,
                                            ableton_position, notes
                                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, NULL)
                                    `;

                                    const insertVals = [
                                        sessionId,
                                        lastLine.session_setlist_id,
                                        lastLine.setlist_id,
                                        lastLine.set_order,
                                        lastLine.item_order,
                                        newOrder,
                                        lastLine.item_type || 'STANDARD',
                                        lastLine.target_id,
                                        lastLine.song_id,
                                        lastLine.song_title,
                                        lastLine.section_name,
                                        lastLine.artist,
                                        chords,
                                        lyrics,
                                        pos || null
                                    ];

                                    conn.query(insertSql, insertVals, (insErr, insRes) => {
                                        if (insErr) return rollback(insErr, 'Error inserting new line');

                                        conn.commit((cErr) => {
                                            if (cErr) return rollback(cErr, 'Error committing transaction');
                                            conn.release();
                                            return res.json({
                                                success: true,
                                                newLineId: insRes.insertId,
                                                line_order: newOrder,
                                                message: 'New line successfully added to section!'
                                            });
                                        });
                                    });
                                }
                            );
                        } else {
                            // Section has 0 lines currently; place after preceding items or at end
                            const resolveMeta = (done) => {
                                if (sSetlistId && !isNaN(sSetlistId) && parseInt(setlist_id, 10)) {
                                    return done(null, sSetlistId, parseInt(setlist_id, 10), parseInt(set_order, 10) || 1);
                                }
                                conn.query(
                                    'SELECT session_setlist_id, setlist_id, set_order FROM session_setlists WHERE session_id = ? ORDER BY set_order ASC LIMIT 1',
                                    [sessionId],
                                    (ssErr, ssRows) => {
                                        if (ssErr) return done(ssErr);
                                        if (!ssRows || ssRows.length === 0) {
                                            return done(new Error('No session setlists found to anchor line'));
                                        }
                                        const rSSetId = (sSetlistId && !isNaN(sSetlistId)) ? sSetlistId : ssRows[0].session_setlist_id;
                                        const rSetId = parseInt(setlist_id, 10) || ssRows[0].setlist_id;
                                        const rSetOrder = parseInt(set_order, 10) || ssRows[0].set_order || 1;
                                        return done(null, rSSetId, rSetId, rSetOrder);
                                    }
                                );
                            };

                            resolveMeta((mErr, finalSSetId, finalSetId, finalSetOrder) => {
                                if (mErr) return rollback(mErr, 'Error resolving setlist metadata');

                                conn.query(
                                    'SELECT COALESCE(MAX(line_order), 0) AS max_order FROM session_lines WHERE session_id = ?',
                                    [sessionId],
                                    (maxErr, maxRows) => {
                                        if (maxErr) return rollback(maxErr, 'Error calculating max line order');
                                        const newOrder = (maxRows[0].max_order || 0) + 1;

                                        const insertSql = `
                                            INSERT INTO session_lines (
                                                session_id, session_setlist_id, setlist_id, set_order, item_order,
                                                line_order, item_type, target_id, source_line_id, song_id,
                                                song_title, section_name, artist, chords_text, lyrics_text,
                                                ableton_position, notes
                                            ) VALUES (?, ?, ?, ?, ?, ?, 'STANDARD', NULL, NULL, NULL, ?, ?, ?, ?, ?, ?, NULL)
                                        `;

                                        conn.query(
                                            insertSql,
                                            [
                                                sessionId,
                                                finalSSetId,
                                                finalSetId,
                                                finalSetOrder,
                                                !isNaN(itOrder) ? itOrder : 1,
                                                newOrder,
                                                song_title || 'Section',
                                                section_name || 'Custom',
                                                artist || '',
                                                chords,
                                                lyrics,
                                                pos || null
                                            ],
                                            (insErr, insRes) => {
                                                if (insErr) return rollback(insErr, 'Error inserting line');
                                                conn.commit((cErr) => {
                                                    if (cErr) return rollback(cErr, 'Commit error');
                                                    conn.release();
                                                    return res.json({
                                                        success: true,
                                                        newLineId: insRes.insertId,
                                                        line_order: newOrder,
                                                        message: 'New line successfully added!'
                                                    });
                                                });
                                            }
                                        );
                                    }
                                );
                            });
                        }
                    }
                );
            }
        });
    });
});

// POST /api/admin/sessions/:id/lines/update - Edit an existing line's chords, lyrics, or Ableton position
app.post('/api/admin/sessions/:id/lines/update', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const sessionId = parseInt(req.params.id, 10);
    const lineId = parseInt(req.body.session_line_id, 10);
    const chords = (req.body.chords_text !== undefined && req.body.chords_text !== null) ? String(req.body.chords_text).trim() : '';
    const lyrics = (req.body.lyrics_text !== undefined && req.body.lyrics_text !== null) ? String(req.body.lyrics_text).trim() : '';
    const pos = (req.body.ableton_position !== undefined && req.body.ableton_position !== null) ? String(req.body.ableton_position).trim() : null;

    if (!sessionId || !lineId) {
        return res.status(400).json({ success: false, error: 'Invalid line ID or session ID' });
    }

    db.query(
        'UPDATE session_lines SET chords_text = ?, lyrics_text = ?, ableton_position = ? WHERE session_line_id = ?',
        [chords, lyrics, pos || null, lineId],
        (err) => {
            if (err) {
                console.error('Error updating session line:', err);
                return res.status(500).json({ success: false, error: 'Failed to update line' });
            }
            refreshSessionTimelineRanges(sessionId);
            refreshSessionStopCues(sessionId);
            return res.json({
                success: true,
                message: 'Line updated successfully!'
            });
        }
    );
});

// POST /api/admin/sessions/:id/lines/delete - Delete a line from session sheet and renumber remaining lines
app.post('/api/admin/sessions/:id/lines/delete', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const sessionId = parseInt(req.params.id, 10);
    const lineId = parseInt(req.body.session_line_id, 10);

    if (!sessionId || !lineId) {
        return res.status(400).json({ success: false, error: 'Invalid line ID or session ID' });
    }

    db.getConnection((connErr, conn) => {
        if (connErr) return res.status(500).json({ success: false, error: 'Database connection failed' });

        conn.beginTransaction((txErr) => {
            if (txErr) {
                conn.release();
                return res.status(500).json({ success: false, error: 'Transaction failed' });
            }

            conn.query(
                'SELECT line_order FROM session_lines WHERE session_line_id = ? AND session_id = ?',
                [lineId, sessionId],
                (selErr, selRows) => {
                    if (selErr || !selRows || selRows.length === 0) {
                        return conn.rollback(() => {
                            conn.release();
                            res.status(404).json({ success: false, error: 'Line not found' });
                        });
                    }

                    const deletedOrder = selRows[0].line_order;

                    conn.query(
                        'DELETE FROM session_lines WHERE session_line_id = ? AND session_id = ?',
                        [lineId, sessionId],
                        (delErr) => {
                            if (delErr) {
                                return conn.rollback(() => {
                                    conn.release();
                                    res.status(500).json({ success: false, error: 'Failed to delete line' });
                                });
                            }

                            conn.query(
                                'UPDATE session_lines SET line_order = line_order - 1 WHERE session_id = ? AND line_order > ?',
                                [sessionId, deletedOrder],
                                (updErr) => {
                                    if (updErr) {
                                        return conn.rollback(() => {
                                            conn.release();
                                            res.status(500).json({ success: false, error: 'Failed to renumber lines' });
                                        });
                                    }

                                    conn.commit((cErr) => {
                                        if (cErr) {
                                            return conn.rollback(() => {
                                                conn.release();
                                                res.status(500).json({ success: false, error: 'Commit failed' });
                                            });
                                        }
                                        conn.release();
                                        return res.json({
                                            success: true,
                                            message: 'Line deleted successfully!'
                                        });
                                    });
                                }
                            );
                        }
                    );
                }
            );
        });
    });
});

// GET /api/admin/songs/:id/sequences-with-lines - Fetch song sequences & line-by-line data as JSON
app.get('/api/admin/songs/:id/sequences-with-lines', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }
    const songId = req.params.id;
    getSongSequencesAndLines(songId, (err, data) => {
        if (err || !data) {
            return res.status(404).json({ error: 'Song not found' });
        }
        res.json({
            song: data.song,
            sequences: data.sequences
        });
    });
});

// ==========================================
// ADMIN: MANAGE SETLISTS
// ==========================================

// GET /admin/setlists - Manage Setlists View
app.get('/admin/setlists', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.redirect('/admin/login');
    }

    // 1. Fetch all setlists with summary counts
    const setlistsSql = `
        SELECT 
            s.setlist_id,
            s.setlist_name,
            s.time_signature,
            COUNT(DISTINCT si.item_id) AS total_sections,
            COUNT(DISTINCT sca.ca_id) AS total_custom
        FROM setlists s
        LEFT JOIN setlist_items si ON s.setlist_id = si.setlist_id
        LEFT JOIN setlists_custom_arrangements sca ON s.setlist_id = sca.setlist_id
        GROUP BY s.setlist_id, s.setlist_name, s.time_signature
        ORDER BY s.setlist_id DESC
    `;

    db.query(setlistsSql, (err, setlistRows) => {
        const setlists = (!err && setlistRows) ? setlistRows : [];

        // 2. Fetch all standard setlist items with song and section details
        const itemsSql = `
            SELECT 
                si.item_id,
                si.setlist_id,
                si.section_id,
                si.sequence_order,
                ss.section_type,
                ss.sequence_number AS song_seq_num,
                s.song_id,
                s.title AS song_title,
                s.artist AS song_artist,
                s.default_bpm,
                s.default_key,
                s.time_signature,
                (
                    SELECT sl.lyrics_text
                    FROM section_lines sl
                    WHERE sl.sequence_id = si.section_id
                      AND sl.lyrics_text IS NOT NULL
                      AND TRIM(sl.lyrics_text) != ''
                    ORDER BY sl.order_number ASC, sl.line_id ASC
                    LIMIT 1
                ) AS first_lyric
            FROM setlist_items si
            JOIN song_sequences ss ON si.section_id = ss.sequence_id
            JOIN songs s ON ss.song_id = s.song_id
            ORDER BY si.setlist_id ASC, si.sequence_order ASC, si.item_id ASC
        `;

        db.query(itemsSql, (itemsErr, itemRows) => {
            const allItems = (!itemsErr && itemRows) ? itemRows : [];

            // Group standard items into their respective setlists
            const itemsBySetlist = {};
            allItems.forEach(item => {
                if (!itemsBySetlist[item.setlist_id]) {
                    itemsBySetlist[item.setlist_id] = [];
                }
                itemsBySetlist[item.setlist_id].push(item);
            });

            // 3. Fetch custom arrangements & transitions from normalized setlists_custom_arrangements + custom_arrangement_lines
            const customArrangementsSql = `
                SELECT 
                    sca.ca_id,
                    sca.setlist_id,
                    sca.song_id,
                    sca.ca_name,
                    sca.arrangement_type,
                    sca.sequence_order,
                    s.title AS song_title,
                    s.artist AS song_artist,
                    s.default_bpm,
                    s.default_key,
                    s.time_signature
                FROM setlists_custom_arrangements sca
                LEFT JOIN songs s ON sca.song_id = s.song_id
                ORDER BY sca.setlist_id ASC, sca.sequence_order ASC, sca.ca_id ASC
            `;

            db.query(customArrangementsSql, (caErr, caRows) => {
                const allCustom = (!caErr && caRows) ? caRows : [];

                const linesSql = `
                    SELECT line_id, ca_id, order_number, lyrics_text, chords_text
                    FROM custom_arrangement_lines
                    ORDER BY ca_id ASC, order_number ASC
                `;

                db.query(linesSql, (lErr, lineRows) => {
                    const linesByCa = {};
                    (!lErr && lineRows ? lineRows : []).forEach(l => {
                        if (!linesByCa[l.ca_id]) linesByCa[l.ca_id] = [];
                        linesByCa[l.ca_id].push({
                            line_id: l.line_id,
                            ca_id: l.ca_id,
                            order: l.order_number,
                            lyrics: l.lyrics_text || '',
                            chords: l.chords_text || ''
                        });
                    });

                    const customBySetlist = {};
                    allCustom.forEach(ca => {
                        if (!customBySetlist[ca.setlist_id]) {
                            customBySetlist[ca.setlist_id] = [];
                        }
                        const caLines = linesByCa[ca.ca_id] || [];
                        const lyricsArray = caLines.map(l => (l.lyrics || '').trim()).filter(Boolean);
                        const chordsArray = caLines.map(l => (l.chords || '').trim()).filter(Boolean);

                        const entry = {
                            ...ca,
                            primary_ca_id: ca.ca_id,
                            ca_ids: [ca.ca_id],
                            lines: caLines.length > 0 ? caLines : [{
                                ca_id: ca.ca_id,
                                order: 1,
                                lyrics: '',
                                chords: ''
                            }],
                            lyrics_array: lyricsArray,
                            chords_array: chordsArray,
                            lines_json: JSON.stringify(caLines),
                            lines_count: caLines.length,
                            first_lyric: (caLines[0] && caLines[0].lyrics) ? caLines[0].lyrics : '',
                            chords_summary: chordsArray.slice(0, 3).join(' / '),
                            lyrics_text: caLines.map(l => l.lyrics || '').join('\n'),
                            chords_text: caLines.map(l => l.chords || '').join('\n')
                        };
                        customBySetlist[ca.setlist_id].push(entry);
                    });

                    // Build reusable library of distinct custom parts & transitions
                    const customLibrary = [];
                    const seenCustomTitles = new Set();
                    allCustom.forEach(ca => {
                        const caLines = linesByCa[ca.ca_id] || [];
                        const lyricsArray = caLines.map(l => (l.lyrics || '').trim()).filter(Boolean);
                        const chordsArray = caLines.map(l => (l.chords || '').trim()).filter(Boolean);

                        const uniqueKey = `${ca.arrangement_type}___${(ca.ca_name || '').trim().toLowerCase()}`;
                        if (!seenCustomTitles.has(uniqueKey)) {
                            seenCustomTitles.add(uniqueKey);
                            customLibrary.push({
                                ca_id: ca.ca_id,
                                setlist_id: ca.setlist_id,
                                song_id: ca.song_id,
                                ca_name: ca.ca_name,
                                arrangement_type: ca.arrangement_type,
                                song_title: ca.song_title || '',
                                song_artist: ca.song_artist || '',
                                default_bpm: ca.default_bpm,
                                default_key: ca.default_key,
                                time_signature: ca.time_signature,
                                lines: caLines,
                                lines_json: JSON.stringify(caLines),
                                lines_count: caLines.length,
                                first_lyric: (caLines[0] && caLines[0].lyrics) ? caLines[0].lyrics : '',
                                chords_summary: chordsArray.slice(0, 3).join(' / '),
                                lyrics_text: caLines.map(l => l.lyrics || '').join('\n'),
                                chords_text: caLines.map(l => l.chords || '').join('\n')
                            });
                        }
                    });

                    // Merge and build unified sequence for each setlist
                    let totalCustomCount = 0;
                    setlists.forEach(sl => {
                        const stdItems = (itemsBySetlist[sl.setlist_id] || []).map(item => ({
                            ...item,
                            is_custom: false,
                            item_type: 'STANDARD'
                        }));

                        const cItems = (customBySetlist[sl.setlist_id] || []).map(ca => ({
                            ...ca,
                            is_custom: true,
                            item_type: ca.arrangement_type || 'IN_SONG_CUSTOM'
                        }));

                        totalCustomCount += cItems.length;

                        // Combine and sort by sequence_order ASC
                        const combined = [...stdItems, ...cItems].sort((a, b) => {
                            if (a.sequence_order !== b.sequence_order) {
                                return a.sequence_order - b.sequence_order;
                            }
                            return (a.is_custom ? 1 : 0) - (b.is_custom ? 1 : 0);
                        });

                        sl.items = combined;
                        sl.standard_count = stdItems.length;
                        sl.transition_count = cItems.filter(c => c.arrangement_type === 'TRANSITION').length;
                        sl.in_song_count = cItems.filter(c => c.arrangement_type === 'IN_SONG_CUSTOM').length;
                        sl.total_custom = cItems.length;
                        sl.total_items = combined.length;

                        // Count distinct songs in this setlist
                        const songIdSet = new Set();
                        stdItems.forEach(i => { if (i.song_id) songIdSet.add(i.song_id); });
                        cItems.forEach(c => { if (c.song_id) songIdSet.add(c.song_id); });
                        sl.total_songs = songIdSet.size;
                    });

                    // 4. Fetch songs with sections and line-by-line lyrics & chords
                    const songsSql = `
                        SELECT 
                            s.song_id,
                            s.title,
                            s.artist,
                            s.default_bpm,
                            s.default_key,
                            s.time_signature,
                            ss.sequence_id,
                            ss.section_type,
                            ss.sequence_number,
                            sl.line_id,
                            sl.order_number,
                            sl.lyrics_text,
                            sl.chords_text
                        FROM songs s
                        LEFT JOIN song_sequences ss ON s.song_id = ss.song_id
                        LEFT JOIN section_lines sl ON ss.sequence_id = sl.sequence_id
                        ORDER BY s.title ASC, ss.sequence_number ASC, sl.order_number ASC, sl.line_id ASC
                    `;

                    db.query(songsSql, (sErr, songSectionRows) => {
                        const songsMap = {};
                        if (!sErr && songSectionRows) {
                            songSectionRows.forEach(row => {
                                if (!songsMap[row.song_id]) {
                                    songsMap[row.song_id] = {
                                        song_id: row.song_id,
                                        title: row.title,
                                        artist: row.artist,
                                        default_bpm: row.default_bpm,
                                        default_key: row.default_key,
                                        time_signature: row.time_signature,
                                        sectionsMap: {}
                                    };
                                }
                                if (row.sequence_id) {
                                    if (!songsMap[row.song_id].sectionsMap[row.sequence_id]) {
                                        songsMap[row.song_id].sectionsMap[row.sequence_id] = {
                                            sequence_id: row.sequence_id,
                                            section_type: row.section_type,
                                            sequence_number: row.sequence_number,
                                            first_lyric: row.lyrics_text || '',
                                            lines: []
                                        };
                                    }
                                    if (row.line_id) {
                                        songsMap[row.song_id].sectionsMap[row.sequence_id].lines.push({
                                            line_id: row.line_id,
                                            order_number: row.order_number,
                                            lyrics_text: row.lyrics_text || '',
                                            chords_text: row.chords_text || ''
                                        });
                                        if (!songsMap[row.song_id].sectionsMap[row.sequence_id].first_lyric && row.lyrics_text) {
                                            songsMap[row.song_id].sectionsMap[row.sequence_id].first_lyric = row.lyrics_text;
                                        }
                                    }
                                }
                            });
                        }
                        const songsList = Object.values(songsMap).map(s => ({
                            ...s,
                            sections: Object.values(s.sectionsMap)
                        }));

                        // Attach line-by-line lyrics and chords to standard items in setlists
                        const linesBySequenceId = {};
                        if (!sErr && songSectionRows) {
                            songSectionRows.forEach(row => {
                                if (row.sequence_id && row.line_id) {
                                    if (!linesBySequenceId[row.sequence_id]) linesBySequenceId[row.sequence_id] = [];
                                    linesBySequenceId[row.sequence_id].push({
                                        line_id: row.line_id,
                                        order: row.order_number,
                                        lyrics: row.lyrics_text || '',
                                        chords: row.chords_text || ''
                                    });
                                }
                            });
                        }

                        setlists.forEach(sl => {
                            (sl.items || []).forEach(item => {
                                if (!item.is_custom && item.section_id) {
                                    item.lines = linesBySequenceId[item.section_id] || [];
                                    item.lines_count = (item.lines || []).length;
                                    item.lyrics_text = (item.lines || []).map(l => l.lyrics || '').join('\n');
                                    item.chords_text = (item.lines || []).map(l => l.chords || '').join('\n');
                                }
                            });
                        });

                        // Fetch other counts for stats
                        db.query('SELECT COUNT(*) AS memberCount FROM band_members', (mErr, mRes) => {
                            const memberCount = (!mErr && mRes && mRes.length > 0) ? mRes[0].memberCount : 0;

                            db.query('SELECT COUNT(*) AS sessionCount FROM sessions', (sessErr, sessRes) => {
                                const sessionCount = (!sessErr && sessRes && sessRes.length > 0) ? sessRes[0].sessionCount : 0;

                                res.render('admin-setlists', {
                                    activeTab: 'setlists',
                                    setlists,
                                    songs: songsList,
                                    customLibrary,
                                    setlistCount: setlists.length,
                                    totalItemsCount: allItems.length + totalCustomCount,
                                    totalSectionsCount: allItems.length,
                                    totalCustomCount,
                                    songCount: songsList.length,
                                    memberCount,
                                    sessionCount,
                                    connectedClients: wss.clients.size,
                                    success: req.query.success || null,
                                    error: req.query.error || null,
                                    selectedSetlistId: req.query.setlistId ? parseInt(req.query.setlistId) : null
                                });
                            });
                        });
                    });
                });
            });
        });
    });
});

// POST /api/admin/setlists/add - Create New Setlist
app.post('/api/admin/setlists/add', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const { setlist_name, time_signature } = req.body;
    if (!setlist_name || !setlist_name.trim()) {
        return res.redirect('/admin/setlists?error=' + encodeURIComponent('Setlist name is required'));
    }
    const meter = (time_signature && time_signature.trim()) ? time_signature.trim() : '4/4';

    db.query(
        'INSERT INTO setlists (setlist_name, time_signature) VALUES (?, ?)',
        [setlist_name.trim(), meter],
        (err, result) => {
            if (err) {
                console.error('Error creating setlist:', err);
                return res.redirect('/admin/setlists?error=' + encodeURIComponent('Database error creating setlist'));
            }
            res.redirect('/admin/setlists?success=' + encodeURIComponent(`Setlist "${setlist_name.trim()}" (${meter}) created successfully`) + '&setlistId=' + result.insertId);
        }
    );
});

// POST /api/admin/setlists/edit/:id - Edit Setlist Name and Time Signature
app.post('/api/admin/setlists/edit/:id', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const setlistId = req.params.id;
    const { setlist_name, time_signature } = req.body;
    if (!setlist_name || !setlist_name.trim()) {
        return res.redirect('/admin/setlists?error=' + encodeURIComponent('Setlist name is required'));
    }
    const meter = (time_signature && time_signature.trim()) ? time_signature.trim() : '4/4';

    db.query(
        'UPDATE setlists SET setlist_name = ?, time_signature = ? WHERE setlist_id = ?',
        [setlist_name.trim(), meter, setlistId],
        (err) => {
            if (err) {
                console.error('Error updating setlist:', err);
                return res.redirect('/admin/setlists?error=' + encodeURIComponent('Database error updating setlist'));
            }
            syncSessionsUsingSetlist(setlistId, () => {
                res.redirect('/admin/setlists?success=' + encodeURIComponent('Setlist updated successfully') + '&setlistId=' + setlistId);
            });
        }
    );
});

// POST /api/admin/setlists/delete/:id - Delete Setlist
app.post('/api/admin/setlists/delete/:id', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const setlistId = req.params.id;
    db.query('DELETE FROM setlists WHERE setlist_id = ?', [setlistId], (err) => {
        if (err) {
            console.error('Error deleting setlist:', err);
            return res.redirect('/admin/setlists?error=' + encodeURIComponent('Database error deleting setlist'));
        }
        res.redirect('/admin/setlists?success=' + encodeURIComponent('Setlist deleted successfully'));
    });
});

// POST /api/admin/setlists/:id/items/add - Add Single Section to Setlist
app.post('/api/admin/setlists/:id/items/add', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const setlistId = req.params.id;
    const { section_id, sequence_order } = req.body;

    if (!section_id) {
        return res.redirect(`/admin/setlists?error=${encodeURIComponent('Please select a song section')}&setlistId=${setlistId}`);
    }

    // Verify time signature match between setlist and song
    const checkSql = `
        SELECT 
            s.time_signature AS setlist_meter, 
            sg.time_signature AS song_meter, 
            sg.title AS song_title 
        FROM setlists s
        JOIN song_sequences ss ON ss.sequence_id = ?
        JOIN songs sg ON ss.song_id = sg.song_id
        WHERE s.setlist_id = ?
    `;

    db.query(checkSql, [parseInt(section_id), setlistId], (chkErr, chkRows) => {
        if (!chkErr && chkRows && chkRows.length > 0) {
            const setlistMeter = (chkRows[0].setlist_meter || '4/4').trim();
            const songMeter = (chkRows[0].song_meter || '4/4').trim();
            if (setlistMeter !== songMeter) {
                return res.redirect(`/admin/setlists?error=${encodeURIComponent(`Time signature mismatch: Setlist is "${setlistMeter}", but track "${chkRows[0].song_title}" is "${songMeter}"`)}&setlistId=${setlistId}`);
            }
        }

        const insertItem = (orderNum) => {
            db.query(
                'INSERT INTO setlist_items (setlist_id, section_id, sequence_order) VALUES (?, ?, ?)',
                [setlistId, parseInt(section_id), orderNum],
                (err) => {
                    if (err) {
                        console.error('Error adding item to setlist:', err);
                        return res.redirect(`/admin/setlists?error=${encodeURIComponent('Failed to add section to setlist')}&setlistId=${setlistId}`);
                    }
                    syncSessionsUsingSetlist(setlistId, () => {
                        res.redirect(`/admin/setlists?success=${encodeURIComponent('Song section added to setlist')}&setlistId=${setlistId}`);
                    });
                }
            );
        };

        if (sequence_order && parseInt(sequence_order) > 0) {
            insertItem(parseInt(sequence_order));
        } else {
            const maxSql = `
                SELECT GREATEST(
                    COALESCE((SELECT MAX(sequence_order) FROM setlist_items WHERE setlist_id = ?), 0),
                    COALESCE((SELECT MAX(sequence_order) FROM setlists_custom_arrangements WHERE setlist_id = ?), 0)
                ) AS nextOrder
            `;
            db.query(maxSql, [setlistId, setlistId], (oErr, oRes) => {
                const nextOrder = (!oErr && oRes && oRes.length > 0) ? (oRes[0].nextOrder + 1) : 1;
                insertItem(nextOrder);
            });
        }
    });
});

// POST /api/admin/setlists/:id/items/bulk-add-song - Add All Sections of a Song to Setlist
app.post('/api/admin/setlists/:id/items/bulk-add-song', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const setlistId = req.params.id;
    const { song_id } = req.body;

    if (!song_id) {
        return res.redirect(`/admin/setlists?error=${encodeURIComponent('Please select a track')}&setlistId=${setlistId}`);
    }

    // Verify time signature match between setlist and song
    const checkSql = `
        SELECT 
            s.time_signature AS setlist_meter, 
            sg.time_signature AS song_meter, 
            sg.title AS song_title 
        FROM setlists s
        JOIN songs sg ON sg.song_id = ?
        WHERE s.setlist_id = ?
    `;

    db.query(checkSql, [parseInt(song_id), setlistId], (chkErr, chkRows) => {
        if (!chkErr && chkRows && chkRows.length > 0) {
            const setlistMeter = (chkRows[0].setlist_meter || '4/4').trim();
            const songMeter = (chkRows[0].song_meter || '4/4').trim();
            if (setlistMeter !== songMeter) {
                return res.redirect(`/admin/setlists?error=${encodeURIComponent(`Time signature mismatch: Setlist is "${setlistMeter}", but track "${chkRows[0].song_title}" is "${songMeter}"`)}&setlistId=${setlistId}`);
            }
        }

        // 1. Get all sections of this song
        db.query(
            'SELECT sequence_id, section_type, sequence_number FROM song_sequences WHERE song_id = ? ORDER BY sequence_number ASC',
            [song_id],
            (seqErr, seqRows) => {
                if (seqErr || !seqRows || seqRows.length === 0) {
                    return res.redirect(`/admin/setlists?error=${encodeURIComponent('No sections found for this song. Please add sections first.')}&setlistId=${setlistId}`);
                }

                // 2. Get current max sequence_order across both tables for this setlist
                const maxSql = `
                    SELECT GREATEST(
                        COALESCE((SELECT MAX(sequence_order) FROM setlist_items WHERE setlist_id = ?), 0),
                        COALESCE((SELECT MAX(sequence_order) FROM setlists_custom_arrangements WHERE setlist_id = ?), 0)
                    ) AS maxOrder
                `;
                db.query(maxSql, [setlistId, setlistId], (mErr, mRes) => {
                    let currentOrder = (!mErr && mRes && mRes.length > 0) ? mRes[0].maxOrder : 0;

                    const values = seqRows.map(row => {
                        currentOrder += 1;
                        return [setlistId, row.sequence_id, currentOrder];
                    });

                    db.query(
                        'INSERT INTO setlist_items (setlist_id, section_id, sequence_order) VALUES ?',
                        [values],
                        (insErr) => {
                            if (insErr) {
                                console.error('Error bulk adding song to setlist:', insErr);
                                return res.redirect(`/admin/setlists?error=${encodeURIComponent('Failed to add song sections')}&setlistId=${setlistId}`);
                            }
                            syncSessionsUsingSetlist(setlistId, () => {
                                res.redirect(`/admin/setlists?success=${encodeURIComponent(`Added all ${seqRows.length} sections of track to setlist`)}&setlistId=${setlistId}`);
                            });
                        }
                    );
                });
            }
        );
    });
});

// POST /api/admin/setlists/:id/items/edit/:itemId - Edit Setlist Item
app.post('/api/admin/setlists/:id/items/edit/:itemId', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const { id: setlistId, itemId } = req.params;
    const { sequence_order } = req.body;
    const sOrder = parseInt(sequence_order) || 1;

    db.query(
        'UPDATE setlist_items SET sequence_order = ? WHERE item_id = ? AND setlist_id = ?',
        [sOrder, itemId, setlistId],
        (err) => {
            if (err) {
                console.error('Error updating setlist item:', err);
                return res.redirect(`/admin/setlists?error=${encodeURIComponent('Failed to update item')}&setlistId=${setlistId}`);
            }
            syncSessionsUsingSetlist(setlistId, () => {
                res.redirect(`/admin/setlists?success=${encodeURIComponent('Sequence order updated')}&setlistId=${setlistId}`);
            });
        }
    );
});

// POST /api/admin/setlists/:id/items/duplicate/:itemId - Duplicate / Re-use a standard song section in the setlist
app.post('/api/admin/setlists/:id/items/duplicate/:itemId', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const setlistId = parseInt(req.params.id, 10);
    const itemId = parseInt(req.params.itemId, 10);

    db.query(
        'SELECT section_id, sequence_order FROM setlist_items WHERE item_id = ? AND setlist_id = ?',
        [itemId, setlistId],
        (err, rows) => {
            if (err || !rows || rows.length === 0) {
                return res.redirect(`/admin/setlists?error=${encodeURIComponent('Section item not found')}&setlistId=${setlistId}`);
            }

            const source = rows[0];
            const insertOrder = source.sequence_order + 1;

            // Shift all subsequent items in both tables by +1
            db.query(
                'UPDATE setlist_items SET sequence_order = sequence_order + 1 WHERE setlist_id = ? AND sequence_order >= ?',
                [setlistId, insertOrder],
                () => {
                    db.query(
                        'UPDATE setlists_custom_arrangements SET sequence_order = sequence_order + 1 WHERE setlist_id = ? AND sequence_order >= ?',
                        [setlistId, insertOrder],
                        () => {
                            // Insert duplicated standard section
                            db.query(
                                'INSERT INTO setlist_items (setlist_id, section_id, sequence_order) VALUES (?, ?, ?)',
                                [setlistId, source.section_id, insertOrder],
                                (insErr, insRes) => {
                                    if (insErr) {
                                        console.error('Error duplicating setlist section item:', insErr);
                                        return res.redirect(`/admin/setlists?error=${encodeURIComponent('Failed to duplicate section')}&setlistId=${setlistId}`);
                                    }

                                    console.log(`Duplicated section item #${itemId} (Section #${source.section_id}) at order ${insertOrder} in setlist #${setlistId}`);
                                    syncSessionsUsingSetlist(setlistId, () => {
                                        res.redirect(`/admin/setlists?success=${encodeURIComponent('Section re-used / duplicated in setlist successfully!')}&setlistId=${setlistId}`);
                                    });
                                }
                            );
                        }
                    );
                }
            );
        }
    );
});

// POST /api/admin/setlists/:id/items/delete/:itemId - Delete Setlist Item
app.post('/api/admin/setlists/:id/items/delete/:itemId', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const { id: setlistId, itemId } = req.params;
    db.query('DELETE FROM setlist_items WHERE item_id = ? AND setlist_id = ?', [itemId, setlistId], (err) => {
        if (err) {
            console.error('Error deleting setlist item:', err);
            return res.redirect(`/admin/setlists?error=${encodeURIComponent('Failed to remove item')}&setlistId=${setlistId}`);
        }
        syncSessionsUsingSetlist(setlistId, () => {
            res.redirect(`/admin/setlists?success=${encodeURIComponent('Item removed from setlist')}&setlistId=${setlistId}`);
        });
    });
});

// POST /api/admin/setlists/:id/arrangements/add - Add Custom Arrangement or Transition
app.post('/api/admin/setlists/:id/arrangements/add', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const setlistId = req.params.id;
    const { ca_name, arrangement_type, song_id, sequence_order, lyrics_text, chords_text, lines_json } = req.body;

    if (!ca_name || !ca_name.trim()) {
        return res.redirect(`/admin/setlists?error=${encodeURIComponent('Arrangement / Transition name is required')}&setlistId=${setlistId}`);
    }

    const validTypes = ['TRANSITION', 'IN_SONG_CUSTOM'];
    const type = validTypes.includes(arrangement_type) ? arrangement_type : 'IN_SONG_CUSTOM';
    const sId = (song_id && parseInt(song_id) > 0) ? parseInt(song_id) : null;

    let linesToInsert = [];
    if (lines_json && lines_json.trim()) {
        try {
            const parsedLines = JSON.parse(lines_json);
            if (Array.isArray(parsedLines) && parsedLines.length > 0) {
                parsedLines.forEach(l => {
                    const lVal = l.lyrics != null ? String(l.lyrics).trim() : '';
                    const cVal = l.chords != null ? String(l.chords).trim() : '';
                    if (lVal || cVal) {
                        linesToInsert.push({ lyrics: lVal, chords: cVal });
                    }
                });
            }
        } catch (e) { }
    }

    if (linesToInsert.length === 0 && (lyrics_text || chords_text)) {
        const lLines = lyrics_text ? lyrics_text.split(/\r?\n/) : [];
        const cLines = chords_text ? chords_text.split(/\r?\n/) : [];
        const maxL = Math.max(lLines.length, cLines.length);
        for (let i = 0; i < maxL; i++) {
            const lVal = lLines[i] ? lLines[i].trim() : '';
            const cVal = cLines[i] ? cLines[i].trim() : '';
            if (lVal || cVal) {
                linesToInsert.push({ lyrics: lVal, chords: cVal });
            }
        }
    }

    if (linesToInsert.length === 0) {
        linesToInsert.push({
            lyrics: lyrics_text ? lyrics_text.trim() : '',
            chords: chords_text ? chords_text.trim() : ''
        });
    }

    const insertArrangement = (orderNum) => {
        // Insert parent record into normalized setlists_custom_arrangements
        db.query(
            'INSERT INTO setlists_custom_arrangements (setlist_id, song_id, ca_name, arrangement_type, sequence_order) VALUES (?, ?, ?, ?, ?)',
            [setlistId, sId, ca_name.trim(), type, orderNum],
            (err, result) => {
                if (err) {
                    console.error('Error adding custom arrangement:', err);
                    return res.redirect(`/admin/setlists?error=${encodeURIComponent('Database error adding arrangement')}&setlistId=${setlistId}`);
                }
                const newCaId = result.insertId;
                const lineRows = linesToInsert.map((line, idx) => [
                    newCaId,
                    idx + 1,
                    line.lyrics,
                    line.chords
                ]);

                db.query(
                    'INSERT INTO custom_arrangement_lines (ca_id, order_number, lyrics_text, chords_text) VALUES ?',
                    [lineRows],
                    (lErr) => {
                        if (lErr) {
                            console.error('Error adding arrangement lines:', lErr);
                        }
                        const label = type === 'TRANSITION' ? 'Transition' : 'Custom arrangement';
                        syncSessionsUsingSetlist(setlistId, () => {
                            res.redirect(`/admin/setlists?success=${encodeURIComponent(`${label} "${ca_name.trim()}" (${linesToInsert.length} lines) added to setlist`)}&setlistId=${setlistId}`);
                        });
                    }
                );
            }
        );
    };

    if (sequence_order && parseInt(sequence_order) > 0) {
        insertArrangement(parseInt(sequence_order));
    } else {
        const maxSql = `
            SELECT GREATEST(
                COALESCE((SELECT MAX(sequence_order) FROM setlist_items WHERE setlist_id = ?), 0),
                COALESCE((SELECT MAX(sequence_order) FROM setlists_custom_arrangements WHERE setlist_id = ?), 0)
            ) AS maxOrder
        `;
        db.query(maxSql, [setlistId, setlistId], (mErr, mRes) => {
            const nextOrder = (!mErr && mRes && mRes.length > 0) ? (mRes[0].maxOrder + 1) : 1;
            insertArrangement(nextOrder);
        });
    }
});

// POST /api/admin/setlists/:id/arrangements/edit/:caId - Edit Custom Arrangement or Transition
app.post('/api/admin/setlists/:id/arrangements/edit/:caId', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const { id: setlistId, caId } = req.params;
    const { ca_name, arrangement_type, song_id, sequence_order, lyrics_text, chords_text, lines_json } = req.body;

    if (!ca_name || !ca_name.trim()) {
        return res.redirect(`/admin/setlists?error=${encodeURIComponent('Arrangement name is required')}&setlistId=${setlistId}`);
    }

    const validTypes = ['TRANSITION', 'IN_SONG_CUSTOM'];
    const type = validTypes.includes(arrangement_type) ? arrangement_type : 'IN_SONG_CUSTOM';
    const sId = (song_id && parseInt(song_id) > 0) ? parseInt(song_id) : null;
    const sOrder = parseInt(sequence_order) || 1;

    let linesToInsert = [];
    if (lines_json && lines_json.trim()) {
        try {
            const parsedLines = JSON.parse(lines_json);
            if (Array.isArray(parsedLines) && parsedLines.length > 0) {
                parsedLines.forEach(l => {
                    const lVal = l.lyrics != null ? String(l.lyrics).trim() : '';
                    const cVal = l.chords != null ? String(l.chords).trim() : '';
                    if (lVal || cVal) {
                        linesToInsert.push({ lyrics: lVal, chords: cVal });
                    }
                });
            }
        } catch (e) { }
    }

    if (linesToInsert.length === 0 && (lyrics_text || chords_text)) {
        const lLines = lyrics_text ? lyrics_text.split(/\r?\n/) : [];
        const cLines = chords_text ? chords_text.split(/\r?\n/) : [];
        const maxL = Math.max(lLines.length, cLines.length);
        for (let i = 0; i < maxL; i++) {
            const lVal = lLines[i] ? lLines[i].trim() : '';
            const cVal = cLines[i] ? cLines[i].trim() : '';
            if (lVal || cVal) {
                linesToInsert.push({ lyrics: lVal, chords: cVal });
            }
        }
    }

    if (linesToInsert.length === 0) {
        linesToInsert.push({
            lyrics: lyrics_text ? lyrics_text.trim() : '',
            chords: chords_text ? chords_text.trim() : ''
        });
    }

    // 1. Update parent record in setlists_custom_arrangements
    db.query(
        'UPDATE setlists_custom_arrangements SET ca_name = ?, arrangement_type = ?, song_id = ?, sequence_order = ? WHERE ca_id = ? AND setlist_id = ?',
        [ca_name.trim(), type, sId, sOrder, caId, setlistId],
        (upErr) => {
            if (upErr) {
                console.error('Error updating arrangement:', upErr);
                return res.redirect(`/admin/setlists?error=${encodeURIComponent('Database error updating arrangement')}&setlistId=${setlistId}`);
            }

            // 2. Clear old lines and insert updated lines in custom_arrangement_lines
            db.query('DELETE FROM custom_arrangement_lines WHERE ca_id = ?', [caId], (delErr) => {
                if (delErr) {
                    console.error('Error removing old arrangement lines on edit:', delErr);
                }

                const lineRows = linesToInsert.map((line, idx) => [
                    caId,
                    idx + 1,
                    line.lyrics,
                    line.chords
                ]);

                db.query(
                    'INSERT INTO custom_arrangement_lines (ca_id, order_number, lyrics_text, chords_text) VALUES ?',
                    [lineRows],
                    (insErr) => {
                        if (insErr) {
                            console.error('Error inserting updated arrangement lines:', insErr);
                            return res.redirect(`/admin/setlists?error=${encodeURIComponent('Database error updating arrangement lines')}&setlistId=${setlistId}`);
                        }
                        syncSessionsUsingSetlist(setlistId, () => {
                            res.redirect(`/admin/setlists?success=${encodeURIComponent('Arrangement updated successfully')}&setlistId=${setlistId}`);
                        });
                    }
                );
            });
        }
    );
});

// POST /api/admin/setlists/:id/arrangements/delete/:caId - Delete Custom Arrangement or Transition
app.post('/api/admin/setlists/:id/arrangements/delete/:caId', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const { id: setlistId, caId } = req.params;

    // With ON DELETE CASCADE on custom_arrangement_lines, deleting from setlists_custom_arrangements automatically removes child lines
    db.query(
        'DELETE FROM setlists_custom_arrangements WHERE ca_id = ? AND setlist_id = ?',
        [caId, setlistId],
        (err) => {
            if (err) {
                console.error('Error deleting custom arrangement:', err);
                return res.redirect(`/admin/setlists?error=${encodeURIComponent('Failed to delete arrangement')}&setlistId=${setlistId}`);
            }
            syncSessionsUsingSetlist(setlistId, () => {
                res.redirect(`/admin/setlists?success=${encodeURIComponent('Arrangement removed from setlist')}&setlistId=${setlistId}`);
            });
        }
    );
});

// POST /api/admin/setlists/:id/arrangements/reuse/:caId - Re-use / Duplicate an existing custom part into a setlist
app.post('/api/admin/setlists/:id/arrangements/reuse/:caId', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const currentSetlistId = parseInt(req.params.id);
    const sourceCaId = parseInt(req.params.caId);
    const targetSetlistId = req.body.target_setlist_id ? parseInt(req.body.target_setlist_id) : currentSetlistId;
    const requestedOrder = req.body.sequence_order ? parseInt(req.body.sequence_order) : null;

    // 1. Fetch source custom arrangement
    db.query(
        'SELECT song_id, ca_name, arrangement_type FROM setlists_custom_arrangements WHERE ca_id = ?',
        [sourceCaId],
        (srcErr, srcRows) => {
            if (srcErr || !srcRows || srcRows.length === 0) {
                return res.redirect(`/admin/setlists?error=${encodeURIComponent('Source custom part not found')}&setlistId=${targetSetlistId}`);
            }

            const src = srcRows[0];

            // 2. Fetch lines of the source arrangement
            db.query(
                'SELECT order_number, lyrics_text, chords_text FROM custom_arrangement_lines WHERE ca_id = ? ORDER BY order_number ASC',
                [sourceCaId],
                (lErr, lineRows) => {
                    const lines = (!lErr && lineRows) ? lineRows : [];

                    // 3. Determine next sequence_order
                    const determineOrder = (cb) => {
                        if (requestedOrder && requestedOrder > 0) {
                            return cb(requestedOrder);
                        }
                        const maxSql = `
                            SELECT GREATEST(
                                COALESCE((SELECT MAX(sequence_order) FROM setlist_items WHERE setlist_id = ?), 0),
                                COALESCE((SELECT MAX(sequence_order) FROM setlists_custom_arrangements WHERE setlist_id = ?), 0)
                            ) AS maxOrder
                        `;
                        db.query(maxSql, [targetSetlistId, targetSetlistId], (mErr, mRes) => {
                            const next = (!mErr && mRes && mRes.length > 0) ? (mRes[0].maxOrder + 1) : 1;
                            cb(next);
                        });
                    };

                    determineOrder((nextOrder) => {
                        // 4. Insert new parent row in setlists_custom_arrangements
                        db.query(
                            'INSERT INTO setlists_custom_arrangements (setlist_id, song_id, ca_name, arrangement_type, sequence_order) VALUES (?, ?, ?, ?, ?)',
                            [targetSetlistId, src.song_id, src.ca_name, src.arrangement_type, nextOrder],
                            (insErr, insRes) => {
                                if (insErr) {
                                    console.error('Error re-using custom arrangement:', insErr);
                                    return res.redirect(`/admin/setlists?error=${encodeURIComponent('Failed to re-use custom part')}&setlistId=${targetSetlistId}`);
                                }

                                const newCaId = insRes.insertId;
                                if (lines.length > 0) {
                                    const insertLines = lines.map(l => [newCaId, l.order_number, l.lyrics_text, l.chords_text]);
                                    db.query(
                                        'INSERT INTO custom_arrangement_lines (ca_id, order_number, lyrics_text, chords_text) VALUES ?',
                                        [insertLines],
                                        () => {
                                            const label = src.arrangement_type === 'TRANSITION' ? 'Transition' : 'Custom part';
                                            syncSessionsUsingSetlist(targetSetlistId, () => {
                                                res.redirect(`/admin/setlists?success=${encodeURIComponent(`${label} "${src.ca_name}" re-used successfully in setlist`)}&setlistId=${targetSetlistId}`);
                                            });
                                        }
                                    );
                                } else {
                                    const label = src.arrangement_type === 'TRANSITION' ? 'Transition' : 'Custom part';
                                    syncSessionsUsingSetlist(targetSetlistId, () => {
                                        res.redirect(`/admin/setlists?success=${encodeURIComponent(`${label} "${src.ca_name}" re-used successfully in setlist`)}&setlistId=${targetSetlistId}`);
                                    });
                                }
                            }
                        );
                    });
                }
            );
        }
    );
});

// GET /api/admin/setlists/:id/sheet - Fetch complete setlist sheet with ordered lyrics & chords
app.get('/api/admin/setlists/:id/sheet', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const setlistId = parseInt(req.params.id);

    db.query('SELECT * FROM setlists WHERE setlist_id = ?', [setlistId], (slErr, slRows) => {
        if (slErr || !slRows || slRows.length === 0) {
            return res.status(404).json({ error: 'Setlist not found' });
        }
        const setlist = slRows[0];

        // 1. Fetch standard items
        const stdSql = `
            SELECT 
                si.item_id,
                si.setlist_id,
                si.section_id,
                si.sequence_order,
                ss.section_type,
                ss.sequence_number AS song_seq_num,
                s.song_id,
                s.title AS song_title,
                s.artist AS song_artist,
                s.default_bpm,
                s.default_key,
                s.time_signature
            FROM setlist_items si
            JOIN song_sequences ss ON si.section_id = ss.sequence_id
            JOIN songs s ON ss.song_id = s.song_id
            WHERE si.setlist_id = ?
            ORDER BY si.sequence_order ASC
        `;

        db.query(stdSql, [setlistId], (stdErr, stdItems) => {
            const stdList = (!stdErr && stdItems) ? stdItems : [];

            // 2. Fetch custom arrangements
            const customSql = `
                SELECT 
                    sca.ca_id,
                    sca.setlist_id,
                    sca.song_id,
                    sca.ca_name,
                    sca.arrangement_type,
                    sca.sequence_order,
                    s.title AS song_title,
                    s.artist AS song_artist,
                    s.default_bpm,
                    s.default_key,
                    s.time_signature
                FROM setlists_custom_arrangements sca
                LEFT JOIN songs s ON sca.song_id = s.song_id
                WHERE sca.setlist_id = ?
                ORDER BY sca.sequence_order ASC
            `;

            db.query(customSql, [setlistId], (caErr, caItems) => {
                const customList = (!caErr && caItems) ? caItems : [];

                // 3. Fetch lines for standard items
                const secIds = stdList.map(i => i.section_id);
                const fetchSecLines = (cb) => {
                    if (secIds.length === 0) return cb({});
                    db.query(
                        'SELECT line_id, sequence_id, order_number, lyrics_text, chords_text FROM section_lines WHERE sequence_id IN (?) ORDER BY order_number ASC, line_id ASC',
                        [secIds],
                        (err, rows) => {
                            const map = {};
                            (!err && rows ? rows : []).forEach(l => {
                                if (!map[l.sequence_id]) map[l.sequence_id] = [];
                                map[l.sequence_id].push({
                                    order: l.order_number,
                                    lyrics: l.lyrics_text || '',
                                    chords: l.chords_text || ''
                                });
                            });
                            cb(map);
                        }
                    );
                };

                // 4. Fetch lines for custom items
                const caIds = customList.map(c => c.ca_id);
                const fetchCaLines = (cb) => {
                    if (caIds.length === 0) return cb({});
                    db.query(
                        'SELECT line_id, ca_id, order_number, lyrics_text, chords_text FROM custom_arrangement_lines WHERE ca_id IN (?) ORDER BY order_number ASC, line_id ASC',
                        [caIds],
                        (err, rows) => {
                            const map = {};
                            (!err && rows ? rows : []).forEach(l => {
                                if (!map[l.ca_id]) map[l.ca_id] = [];
                                map[l.ca_id].push({
                                    order: l.order_number,
                                    lyrics: l.lyrics_text || '',
                                    chords: l.chords_text || ''
                                });
                            });
                            cb(map);
                        }
                    );
                };

                fetchSecLines((secLinesMap) => {
                    fetchCaLines((caLinesMap) => {
                        const mappedStd = stdList.map(i => ({
                            id: `std_${i.item_id}`,
                            item_id: i.item_id,
                            is_custom: false,
                            item_type: 'STANDARD',
                            display_type: i.section_type,
                            title: `${i.song_title} - ${i.section_type}`,
                            song_title: i.song_title,
                            song_artist: i.song_artist,
                            bpm: i.default_bpm,
                            key: i.default_key,
                            time_sig: i.time_signature,
                            sequence_order: i.sequence_order,
                            lines: secLinesMap[i.section_id] || []
                        }));

                        const mappedCustom = customList.map(c => ({
                            id: `ca_${c.ca_id}`,
                            ca_id: c.ca_id,
                            is_custom: true,
                            item_type: c.arrangement_type,
                            display_type: c.arrangement_type === 'TRANSITION' ? 'TRANSITION' : 'CUSTOM PART',
                            title: c.ca_name,
                            song_title: c.song_title || '',
                            song_artist: c.song_artist || '',
                            bpm: c.default_bpm,
                            key: c.default_key,
                            time_sig: c.time_signature,
                            sequence_order: c.sequence_order,
                            lines: caLinesMap[c.ca_id] || []
                        }));

                        const items = [...mappedStd, ...mappedCustom].sort((a, b) => {
                            if (a.sequence_order !== b.sequence_order) return a.sequence_order - b.sequence_order;
                            return (a.is_custom ? 1 : 0) - (b.is_custom ? 1 : 0);
                        });

                        res.json({
                            success: true,
                            setlist_id: setlist.setlist_id,
                            setlist_name: setlist.setlist_name,
                            total_items: items.length,
                            items
                        });
                    });
                });
            });
        });
    });
});

// POST /api/admin/setlists/:id/items/move - Move Setlist Item (Standard or Custom) Up or Down
app.post('/api/admin/setlists/:id/items/move', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const setlistId = req.params.id;
    const { item_id, id, direction, item_type } = req.body;
    const targetId = parseInt(id || item_id);
    const targetType = (item_type === 'custom') ? 'custom' : 'standard';

    // 1. Fetch both setlist_items and normalized setlists_custom_arrangements
    const stdSql = 'SELECT item_id AS id, sequence_order, "standard" AS type FROM setlist_items WHERE setlist_id = ?';
    const caSql = `
        SELECT 
            ca_id AS id,
            sequence_order,
            ca_name,
            "custom" AS type
        FROM setlists_custom_arrangements
        WHERE setlist_id = ?
    `;

    db.query(stdSql, [setlistId], (err1, stdRows) => {
        db.query(caSql, [setlistId], (err2, caRows) => {
            if (err1 || err2) {
                return res.redirect(`/admin/setlists?setlistId=${setlistId}`);
            }

            const allRows = [...(stdRows || []), ...(caRows || [])].sort((a, b) => {
                if (a.sequence_order !== b.sequence_order) {
                    return a.sequence_order - b.sequence_order;
                }
                return (a.type === 'custom' ? 1 : 0) - (b.type === 'custom' ? 1 : 0);
            });

            if (allRows.length < 2) {
                return res.redirect(`/admin/setlists?setlistId=${setlistId}`);
            }

            const index = allRows.findIndex(r => r.id === targetId && r.type === targetType);
            if (index === -1) {
                return res.redirect(`/admin/setlists?setlistId=${setlistId}`);
            }

            let swapIndex = -1;
            if (direction === 'up' && index > 0) {
                swapIndex = index - 1;
            } else if (direction === 'down' && index < allRows.length - 1) {
                swapIndex = index + 1;
            }

            if (swapIndex === -1) {
                return res.redirect(`/admin/setlists?setlistId=${setlistId}`);
            }

            // Swap in-memory
            const temp = allRows[index];
            allRows[index] = allRows[swapIndex];
            allRows[swapIndex] = temp;

            // Re-index all items consecutively 1..N to maintain clean sequence
            let completed = 0;
            const total = allRows.length;
            const finishMove = () => {
                completed++;
                if (completed === total) {
                    syncSessionsUsingSetlist(setlistId, () => {
                        res.redirect(`/admin/setlists?success=${encodeURIComponent('Sequence order updated')}&setlistId=${setlistId}`);
                    });
                }
            };

            allRows.forEach((row, i) => {
                const newOrder = i + 1;
                if (row.type === 'custom') {
                    db.query(
                        'UPDATE setlists_custom_arrangements SET sequence_order = ? WHERE ca_id = ? AND setlist_id = ?',
                        [newOrder, row.id, setlistId],
                        finishMove
                    );
                } else {
                    db.query('UPDATE setlist_items SET sequence_order = ? WHERE item_id = ?', [newOrder, row.id], finishMove);
                }
            });
        });
    });
});

// ==========================================
// ADMIN: MANAGE SONGS DATABASE
// ==========================================

// GET /admin/songs - Manage Songs Database View (Aggregated with song_sequences & section_lines counts)
app.get('/admin/songs', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.redirect('/admin/login');
    }

    const songsSql = `
        SELECT 
            s.*,
            COUNT(DISTINCT seq.sequence_id) AS total_sequences,
            COUNT(CASE WHEN sl.lyrics_text IS NOT NULL AND TRIM(sl.lyrics_text) != '' THEN 1 END) AS lyrics_count,
            COUNT(CASE WHEN sl.chords_text IS NOT NULL AND TRIM(sl.chords_text) != '' THEN 1 END) AS chords_count
        FROM songs s
        LEFT JOIN song_sequences seq ON s.song_id = seq.song_id
        LEFT JOIN section_lines sl ON seq.sequence_id = sl.sequence_id
        GROUP BY s.song_id
        ORDER BY s.title ASC
    `;

    db.query(songsSql, (err, songs) => {
        const songList = (!err && songs) ? songs : [];

        db.query('SELECT COUNT(*) as memberCount FROM band_members', (mErr, mRes) => {
            const memberCount = (!mErr && mRes && mRes.length > 0) ? mRes[0].memberCount : 0;

            db.query('SELECT COUNT(*) as sessionCount FROM sessions', (sessErr, sessRes) => {
                const sessionCount = (!sessErr && sessRes && sessRes.length > 0) ? sessRes[0].sessionCount : 0;

                res.render('admin-songs', {
                    activeTab: 'songs',
                    songs: songList,
                    songCount: songList.length,
                    memberCount,
                    sessionCount,
                    success: req.query.success || null,
                    connectedClients: wss.clients.size
                });
            });
        });
    });
});

// POST /api/admin/songs/add - Add new Song (Includes time_signature & success redirect)
app.post('/api/admin/songs/add', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const { title, artist, default_bpm, default_key, time_signature } = req.body;
    if (!title) {
        return res.status(400).json({ error: 'Song title is required' });
    }

    const bpmVal = parseInt(default_bpm) || 120;
    const keyVal = default_key ? default_key.trim() : 'C';
    const artistVal = artist ? artist.trim() : 'Neon Vibes';
    const timeSigVal = (time_signature ? time_signature.trim() : '4/4');

    // Strict Time Signature validation: digits and exactly one slash (e.g. 4/4, 3/4, 6/8)
    const meterRegex = /^[0-9]{1,2}\/[0-9]{1,2}$/;
    if (!meterRegex.test(timeSigVal)) {
        return res.status(400).send('Invalid Time Signature format. Only digits and a single slash are allowed (e.g. 4/4, 3/4, 6/8).');
    }

    db.query(
        'INSERT INTO songs (title, artist, default_bpm, default_key, time_signature) VALUES (?, ?, ?, ?, ?)',
        [title.trim(), artistVal, bpmVal, keyVal, timeSigVal],
        (err, result) => {
            if (err) {
                console.error('Error adding song:', err);
                return res.status(500).json({ error: 'Database error' });
            }
            console.log(`Added song #${result.insertId}: ${title.trim()} (${bpmVal} BPM, ${keyVal}, ${timeSigVal})`);
            let warnMsg = '';
            if (bpmVal < 60) {
                warnMsg = ` (Tempo Warning: ${bpmVal} BPM is under 60 BPM)`;
            } else if (bpmVal > 180) {
                warnMsg = ` (Tempo Warning: ${bpmVal} BPM is over 180 BPM)`;
            }
            const msg = encodeURIComponent(`Track "${title.trim()}" added to database successfully!${warnMsg}`);
            res.redirect(`/admin/songs?success=${msg}`);
        }
    );
});

// POST /api/admin/songs/delete/:id - Delete Song (Cascades to song_sequences & section_lines via FK)
app.post('/api/admin/songs/delete/:id', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const songId = req.params.id;
    const findSql = `
        SELECT DISTINCT ss.session_id
        FROM session_setlists ss
        WHERE ss.setlist_id IN (
            SELECT DISTINCT si.setlist_id FROM setlist_items si JOIN song_sequences sq ON si.section_id = sq.sequence_id WHERE sq.song_id = ?
            UNION
            SELECT DISTINCT ca.setlist_id FROM setlists_custom_arrangements ca WHERE ca.song_id = ?
        )
        UNION
        SELECT DISTINCT sl.session_id FROM session_lines sl WHERE sl.song_id = ?
    `;
    db.query(findSql, [songId, songId, songId], (fErr, affectedSessions) => {
        db.query('DELETE FROM songs WHERE song_id = ?', [songId], (err, result) => {
            if (err) {
                console.error('Error deleting song:', err);
                return res.status(500).json({ error: 'Database error' });
            }
            if (affectedSessions && affectedSessions.length > 0) {
                affectedSessions.forEach(r => syncSessionLines(r.session_id));
            }
            res.redirect('/admin/songs?success=' + encodeURIComponent('Track deleted from songs database successfully!'));
        });
    });
});

// POST /api/admin/songs/edit/:id - Edit Song Metadata (Title, Artist, BPM, Key, Time Signature)
app.post('/api/admin/songs/edit/:id', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const songId = req.params.id;
    const { title, artist, default_bpm, default_key, time_signature } = req.body;
    if (!title || !title.trim()) {
        return res.status(400).json({ error: 'Song title is required' });
    }

    const bpmVal = parseInt(default_bpm) || 120;
    const keyVal = default_key ? default_key.trim() : 'C';
    const artistVal = artist ? artist.trim() : 'Neon Vibes';
    const timeSigVal = (time_signature ? time_signature.trim() : '4/4');

    // Strict Time Signature validation: digits and exactly one slash (e.g. 4/4, 3/4, 6/8)
    const meterRegex = /^[0-9]{1,2}\/[0-9]{1,2}$/;
    if (!meterRegex.test(timeSigVal)) {
        return res.status(400).send('Invalid Time Signature format. Only digits and a single slash are allowed (e.g. 4/4, 3/4, 6/8).');
    }

    db.query(
        'UPDATE songs SET title = ?, artist = ?, default_bpm = ?, default_key = ?, time_signature = ? WHERE song_id = ?',
        [title.trim(), artistVal, bpmVal, keyVal, timeSigVal, songId],
        (err, result) => {
            if (err) {
                console.error('Error updating song:', err);
                return res.status(500).json({ error: 'Database error' });
            }
            console.log(`Updated song #${songId}: ${title.trim()} (${bpmVal} BPM, ${keyVal}, ${timeSigVal})`);
            let warnMsg = '';
            if (bpmVal < 60) {
                warnMsg = ` (Tempo Warning: ${bpmVal} BPM is under 60 BPM)`;
            } else if (bpmVal > 180) {
                warnMsg = ` (Tempo Warning: ${bpmVal} BPM is over 180 BPM)`;
            }
            const msg = encodeURIComponent(`Track "${title.trim()}" details updated successfully!${warnMsg}`);

            syncSessionsUsingSong(songId, () => {
                // Return JSON if requested by AJAX / Fetch
                if (req.headers.accept && req.headers.accept.includes('application/json')) {
                    return res.json({
                        success: true,
                        message: `Track "${title.trim()}" details updated successfully!${warnMsg}`,
                        song: {
                            song_id: songId,
                            title: title.trim(),
                            artist: artistVal,
                            default_bpm: bpmVal,
                            default_key: keyVal,
                            time_signature: timeSigVal
                        }
                    });
                }

                res.redirect(`/admin/songs?success=${msg}`);
            });
        }
    );
});

// POST /api/admin/broadcast-alert - Send real-time broadcast message to all connected player monitors
app.post('/api/admin/broadcast-alert', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const { message, alertType } = req.body;
    if (!message || !message.trim()) {
        return res.status(400).json({ error: 'Message cannot be empty' });
    }

    const alertPayload = JSON.stringify({
        type: 'STAGE_ALERT_MESSAGE',
        message: message.trim(),
        alertType: alertType || 'info',
        sender: req.session.adminName || req.session.adminUser || 'Stage Director',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });

    let count = 0;
    wss.clients.forEach((client) => {
        if (client.readyState === 1) { // WebSocket.OPEN
            client.send(alertPayload);
            count++;
        }
    });

    console.log(`Live Stage Alert broadcasted to ${count} monitor(s): "${message.trim()}"`);
    return res.json({
        success: true,
        sentCount: count,
        message: message.trim(),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });
});

// GET /api/network-info - Returns live Wi-Fi SSID, LAN IP, Hostname, Local Domain and QR Code access URLs
app.get('/api/network-info', async (req, res) => {
    const curIp = getLocalIp();
    const curHost = os.hostname();
    const curSsid = getWifiSsid();
    const networkUrl = `http://${curIp}:${PORT}`;
    const localDomainUrl = `http://neonvibes.local:${PORT}`;
    const qrDataUrl = await getQrDataUrl(networkUrl);
    res.json({
        wifiSsid: curSsid,
        serverIp: curIp,
        serverHostname: curHost,
        port: PORT,
        networkUrl,
        localDomainUrl,
        hostnameUrl: `http://${curHost}:${PORT}`,
        qrDataUrl: qrDataUrl || ''
    });
});

// GET /api/qrcode - Returns offline binary PNG QR code for any requested URL or default network URL
app.get('/api/qrcode', async (req, res) => {
    try {
        const curIp = getLocalIp();
        const targetUrl = req.query.url || `http://${curIp}:${PORT}`;
        const qrData = await getQrDataUrl(targetUrl);
        if (!qrData) return res.status(500).send('Error generating QR Code');
        const imgBuffer = Buffer.from(qrData.split(',')[1], 'base64');
        res.setHeader('Content-Type', 'image/png');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.send(imgBuffer);
    } catch (e) {
        res.status(500).send(e.message);
    }
});

// ==========================================
// ADMIN: NORMALIZED SONG SEQUENCES & SECTION LINES
// ==========================================

// Helper to load song with its sequences and line-by-line items
function getSongSequencesAndLines(songId, callback) {
    db.query('SELECT * FROM songs WHERE song_id = ?', [songId], (err, songRows) => {
        if (err || !songRows || songRows.length === 0) {
            return callback(err || new Error('Song not found'), null);
        }

        const song = songRows[0];
        // Query song_sequences ordered by sequence_number ASC, sequence_id ASC
        db.query(
            'SELECT * FROM song_sequences WHERE song_id = ? ORDER BY sequence_number ASC, sequence_id ASC',
            [songId],
            (seqErr, sequences) => {
                const seqList = (!seqErr && sequences) ? sequences : [];

                // Query all section_lines for this song joined with sequences
                const linesSql = `
                    SELECT sl.*, seq.sequence_number, seq.section_type
                    FROM section_lines sl
                    JOIN song_sequences seq ON sl.sequence_id = seq.sequence_id
                    WHERE seq.song_id = ?
                    ORDER BY seq.sequence_number ASC, sl.order_number ASC, sl.line_id ASC
                `;
                db.query(linesSql, [songId], (lineErr, lines) => {
                    const lineList = (!lineErr && lines) ? lines : [];

                    // Embed lines into corresponding sequence
                    const sequencesWithLines = seqList.map(seq => ({
                        ...seq,
                        lines: lineList.filter(l => l.sequence_id === seq.sequence_id)
                    }));

                    const hasLyrics = lineList.some(l => l.lyrics_text && l.lyrics_text.trim() !== '');
                    const hasChords = lineList.some(l => l.chords_text && l.chords_text.trim() !== '');

                    callback(null, {
                        song,
                        sequences: sequencesWithLines,
                        allLines: lineList,
                        hasLyrics,
                        hasChords
                    });
                });
            }
        );
    });
}

// GET /admin/songs/:id/lyrics - Manage/Insert/Edit Lyrics View (Line-by-Line)
app.get('/admin/songs/:id/lyrics', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.redirect('/admin/login');
    }

    const songId = req.params.id;
    getSongSequencesAndLines(songId, (err, data) => {
        if (err || !data) {
            return res.redirect('/admin/songs');
        }

        const mode = req.query.mode || (data.hasLyrics ? 'edit' : 'insert');
        res.render('admin-song-lyrics', {
            activeTab: 'songs',
            song: data.song,
            sequences: data.sequences,
            hasLyrics: data.hasLyrics,
            hasChords: data.hasChords,
            mode,
            success: req.query.success || null
        });
    });
});

// GET /admin/songs/:id/chords - Manage/Insert/Edit Chords View (Line-by-Line)
app.get('/admin/songs/:id/chords', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.redirect('/admin/login');
    }

    const songId = req.params.id;
    getSongSequencesAndLines(songId, (err, data) => {
        if (err || !data) {
            return res.redirect('/admin/songs');
        }

        const mode = req.query.mode || (data.hasChords ? 'edit' : 'insert');
        res.render('admin-song-chords', {
            activeTab: 'songs',
            song: data.song,
            sequences: data.sequences,
            hasLyrics: data.hasLyrics,
            hasChords: data.hasChords,
            mode,
            success: req.query.success || null
        });
    });
});

// POST /api/admin/songs/:id/sequences/add - Add Section Sequence (song_sequences)
app.post('/api/admin/songs/:id/sequences/add', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const songId = req.params.id;
    const { section_type, sequence_number, return_to } = req.body;
    const secType = section_type ? section_type.trim() : 'Verse 1';
    const returnPath = return_to === 'chords' ? 'chords' : 'lyrics';

    const seqNum = parseInt(sequence_number);
    if (!isNaN(seqNum) && seqNum > 0) {
        insertSequence(seqNum);
    } else {
        db.query(
            'SELECT COALESCE(MAX(sequence_number), 0) AS maxSeq FROM song_sequences WHERE song_id = ?',
            [songId],
            (err, maxRes) => {
                const nextSeq = (!err && maxRes && maxRes[0]) ? (maxRes[0].maxSeq + 1) : 1;
                insertSequence(nextSeq);
            }
        );
    }

    function insertSequence(seqOrder) {
        db.query(
            'INSERT INTO song_sequences (song_id, section_type, sequence_number) VALUES (?, ?, ?)',
            [songId, secType, seqOrder],
            (err, result) => {
                if (err) {
                    console.error('Error adding sequence:', err);
                    return res.status(500).json({ error: 'Database error' });
                }
                console.log(`Added sequence #${result.insertId} (${secType}, Seq #${seqOrder}) for song #${songId}`);
                const msg = encodeURIComponent(`Section "${secType}" (Sequence #${seqOrder}) added!`);
                syncSessionsUsingSong(songId, () => {
                    res.redirect(`/admin/songs/${songId}/${returnPath}?success=${msg}`);
                });
            }
        );
    }
});

// POST /api/admin/songs/:id/sequences/edit/:sequenceId - Edit Section Sequence
app.post('/api/admin/songs/:id/sequences/edit/:sequenceId', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const songId = req.params.id;
    const sequenceId = req.params.sequenceId;
    const { section_type, sequence_number, return_to } = req.body;
    const returnPath = return_to === 'chords' ? 'chords' : 'lyrics';
    const secType = section_type ? section_type.trim() : 'Verse 1';
    const seqNum = parseInt(sequence_number) || 1;

    db.query(
        'UPDATE song_sequences SET section_type = ?, sequence_number = ? WHERE sequence_id = ? AND song_id = ?',
        [secType, seqNum, sequenceId, songId],
        (err, result) => {
            if (err) {
                console.error('Error updating sequence:', err);
                return res.status(500).json({ error: 'Database error' });
            }
            const msg = encodeURIComponent(`Section updated to "${secType}" (Sequence #${seqNum})!`);
            syncSessionsUsingSong(songId, () => {
                res.redirect(`/admin/songs/${songId}/${returnPath}?success=${msg}`);
            });
        }
    );
});

// POST /api/admin/songs/:id/sequences/delete/:sequenceId - Delete Section Sequence
app.post('/api/admin/songs/:id/sequences/delete/:sequenceId', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const songId = req.params.id;
    const sequenceId = req.params.sequenceId;
    const returnPath = req.body.return_to === 'chords' ? 'chords' : 'lyrics';

    db.query('DELETE FROM song_sequences WHERE sequence_id = ? AND song_id = ?', [sequenceId, songId], (err, result) => {
        if (err) {
            console.error('Error deleting sequence:', err);
            return res.status(500).json({ error: 'Database error' });
        }
        const msg = encodeURIComponent('Section and its lines deleted successfully!');
        syncSessionsUsingSong(songId, () => {
            res.redirect(`/admin/songs/${songId}/${returnPath}?success=${msg}`);
        });
    });
});

// POST /api/admin/songs/:id/sequences/:sequenceId/lines/add - Add Single Line to Sequence
app.post('/api/admin/songs/:id/sequences/:sequenceId/lines/add', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const songId = req.params.id;
    const sequenceId = req.params.sequenceId;
    const { order_number, lyrics_text, chords_text, return_to } = req.body;
    const returnPath = return_to === 'chords' ? 'chords' : 'lyrics';
    const lyricsVal = lyrics_text ? lyrics_text.trim() : '';
    const chordsVal = chords_text ? chords_text.trim() : '';

    const orderNum = parseInt(order_number);
    if (!isNaN(orderNum) && orderNum > 0) {
        insertLine(orderNum);
    } else {
        db.query(
            'SELECT COALESCE(MAX(order_number), 0) AS maxOrder FROM section_lines WHERE sequence_id = ?',
            [sequenceId],
            (err, maxRes) => {
                const nextOrder = (!err && maxRes && maxRes[0]) ? (maxRes[0].maxOrder + 1) : 1;
                insertLine(nextOrder);
            }
        );
    }

    function insertLine(order) {
        db.query(
            'INSERT INTO section_lines (sequence_id, order_number, lyrics_text, chords_text) VALUES (?, ?, ?, ?)',
            [sequenceId, order, lyricsVal, chordsVal],
            (err, result) => {
                if (err) {
                    console.error('Error adding line:', err);
                    return res.status(500).json({ error: 'Database error' });
                }
                console.log(`Added line #${result.insertId} (Order #${order}) to sequence #${sequenceId}`);
                const msg = encodeURIComponent(`Line #${order} added successfully!`);
                syncSessionsUsingSong(songId, () => {
                    res.redirect(`/admin/songs/${songId}/${returnPath}?success=${msg}`);
                });
            }
        );
    }
});

// POST /api/admin/songs/:id/sequences/:sequenceId/lines/bulk-add - Bulk Add Lines to Sequence
app.post('/api/admin/songs/:id/sequences/:sequenceId/lines/bulk-add', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const songId = req.params.id;
    const sequenceId = req.params.sequenceId;
    const { bulk_text, bulk_type, return_to } = req.body;
    const returnPath = return_to === 'chords' ? 'chords' : 'lyrics';

    if (!bulk_text || bulk_text.trim() === '') {
        return res.redirect(`/admin/songs/${songId}/${returnPath}`);
    }

    const rawLines = bulk_text.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
    if (rawLines.length === 0) {
        return res.redirect(`/admin/songs/${songId}/${returnPath}`);
    }

    db.query(
        'SELECT COALESCE(MAX(order_number), 0) AS maxOrder FROM section_lines WHERE sequence_id = ?',
        [sequenceId],
        (err, maxRes) => {
            let startOrder = (!err && maxRes && maxRes[0]) ? maxRes[0].maxOrder : 0;
            const values = rawLines.map((lineContent, i) => {
                const order = startOrder + i + 1;
                if (bulk_type === 'chords') {
                    return [sequenceId, order, '', lineContent];
                } else {
                    return [sequenceId, order, lineContent, ''];
                }
            });

            db.query(
                'INSERT INTO section_lines (sequence_id, order_number, lyrics_text, chords_text) VALUES ?',
                [values],
                (insertErr, result) => {
                    if (insertErr) {
                        console.error('Error bulk adding lines:', insertErr);
                        return res.status(500).json({ error: 'Database error' });
                    }
                    console.log(`Bulk added ${values.length} lines to sequence #${sequenceId}`);
                    const msg = encodeURIComponent(`${values.length} lines added line-by-line successfully!`);
                    syncSessionsUsingSong(songId, () => {
                        res.redirect(`/admin/songs/${songId}/${returnPath}?success=${msg}`);
                    });
                }
            );
        }
    );
});

// POST /api/admin/songs/:id/lines/edit/:lineId - Update Single Line
app.post('/api/admin/songs/:id/lines/edit/:lineId', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const songId = req.params.id;
    const lineId = req.params.lineId;
    const { order_number, lyrics_text, chords_text, return_to } = req.body;
    const returnPath = return_to === 'chords' ? 'chords' : 'lyrics';

    db.query(
        'UPDATE section_lines SET order_number = ?, lyrics_text = ?, chords_text = ? WHERE line_id = ?',
        [parseInt(order_number) || 1, lyrics_text ? lyrics_text.trim() : '', chords_text ? chords_text.trim() : '', lineId],
        (err, result) => {
            if (err) {
                console.error('Error updating line:', err);
                return res.status(500).json({ error: 'Database error' });
            }
            const msg = encodeURIComponent(`Line #${order_number || 1} updated!`);
            syncSessionsUsingSong(songId, () => {
                res.redirect(`/admin/songs/${songId}/${returnPath}?success=${msg}`);
            });
        }
    );
});

// POST /api/admin/songs/:id/sequences/:sequenceId/lines/batch-update - Batch Update Multiple Lines in a Section
app.post('/api/admin/songs/:id/sequences/:sequenceId/lines/batch-update', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        if (req.xhr || req.headers.accept?.includes('json') || req.is('json')) {
            return res.status(403).json({ success: false, error: 'Unauthorized' });
        }
        return res.status(403).redirect('/admin/login');
    }

    const songId = req.params.id;
    const sequenceId = parseInt(req.params.sequenceId);
    const isAjax = req.xhr || req.headers.accept?.includes('json') || req.is('json');

    let lines = [];
    if (Array.isArray(req.body.lines)) {
        lines = req.body.lines;
    } else if (req.body.line_id) {
        const lineIds = Array.isArray(req.body.line_id) ? req.body.line_id : [req.body.line_id];
        const orderNums = Array.isArray(req.body.order_number) ? req.body.order_number : [req.body.order_number];
        const lyrics = Array.isArray(req.body.lyrics_text) ? req.body.lyrics_text : [req.body.lyrics_text];
        const chords = Array.isArray(req.body.chords_text) ? req.body.chords_text : [req.body.chords_text];

        lines = lineIds.map((lid, idx) => ({
            line_id: lid,
            order_number: orderNums[idx],
            lyrics_text: lyrics[idx],
            chords_text: chords[idx]
        }));
    }

    const returnPath = req.body.return_to === 'chords' ? 'chords' : 'lyrics';

    if (!lines || lines.length === 0) {
        if (isAjax) return res.json({ success: true, updatedCount: 0, message: 'No lines to update' });
        return res.redirect(`/admin/songs/${songId}/${returnPath}`);
    }

    const validLines = lines.filter(l => l && l.line_id);
    if (validLines.length === 0) {
        if (isAjax) return res.json({ success: true, updatedCount: 0, message: 'No valid lines' });
        return res.redirect(`/admin/songs/${songId}/${returnPath}`);
    }

    let completed = 0;
    let hasError = false;

    validLines.forEach(item => {
        const lineId = parseInt(item.line_id);
        const orderNum = parseInt(item.order_number) || 1;
        const lyricsText = (item.lyrics_text !== undefined && item.lyrics_text !== null) ? String(item.lyrics_text).trim() : '';
        const chordsText = (item.chords_text !== undefined && item.chords_text !== null) ? String(item.chords_text).trim() : '';

        db.query(
            'UPDATE section_lines SET order_number = ?, lyrics_text = ?, chords_text = ? WHERE line_id = ? AND sequence_id = ?',
            [orderNum, lyricsText, chordsText, lineId, sequenceId],
            (err, result) => {
                if (err && !hasError) {
                    hasError = true;
                    console.error('Error batch updating line:', err);
                    if (isAjax) {
                        return res.status(500).json({ success: false, error: 'Database update failed' });
                    }
                    return res.status(500).send('Database error');
                }
                completed++;
                if (completed === validLines.length && !hasError) {
                    console.log(`Batch updated ${validLines.length} lines for song #${songId}, sequence #${sequenceId}`);
                    syncSessionsUsingSong(songId, () => {
                        if (isAjax) {
                            return res.json({
                                success: true,
                                updatedCount: validLines.length,
                                message: `Successfully saved ${validLines.length} lines in this section!`
                            });
                        }
                        const msg = encodeURIComponent(`Saved ${validLines.length} lines in this section successfully!`);
                        res.redirect(`/admin/songs/${songId}/${returnPath}?success=${msg}`);
                    });
                }
            }
        );
    });
});

// POST /api/admin/songs/:id/lines/delete/:lineId - Delete Single Line
app.post('/api/admin/songs/:id/lines/delete/:lineId', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const songId = req.params.id;
    const lineId = req.params.lineId;
    const returnPath = req.body.return_to === 'chords' ? 'chords' : 'lyrics';

    db.query('DELETE FROM section_lines WHERE line_id = ?', [lineId], (err, result) => {
        if (err) {
            console.error('Error deleting line:', err);
            return res.status(500).json({ error: 'Database error' });
        }
        const msg = encodeURIComponent('Line removed successfully!');
        syncSessionsUsingSong(songId, () => {
            res.redirect(`/admin/songs/${songId}/${returnPath}?success=${msg}`);
        });
    });
});

// 5. Admin Logout
app.get('/admin/logout', (req, res) => {
    req.session.destroy(() => {
        res.redirect('/');
    });
});

// ==========================================
// ADMIN: SETTINGS & HARDWARE MANAGEMENT
// ==========================================
app.get('/admin/settings', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.redirect('/admin/login');
    }

    res.render('admin-settings', {
        activeTab: 'settings',
        midiStatus: getMidiStatus(),
        success: req.query.success || null,
        error: req.query.error || null
    });
});

app.post('/admin/settings/midi', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const inPort = req.body.inPort || '';
    const rawOut = req.body.outPort || req.body['outPorts[]'] || req.body.outPorts || [];
    let outPorts = [];
    if (Array.isArray(rawOut)) {
        outPorts = rawOut.map(p => String(p).trim()).filter(Boolean);
    } else if (rawOut && typeof rawOut === 'string' && rawOut.trim()) {
        outPorts = [rawOut.trim()];
    }

    applyMidiConfig(inPort, outPorts, true);

    if (req.xhr || (req.headers.accept && req.headers.accept.includes('json'))) {
        return res.json({ success: true, status: getMidiStatus() });
    }

    res.redirect('/admin/settings?success=MIDI+ports+configured+and+applied+successfully!');
});

app.get('/api/admin/midi/refresh', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }
    const status = rescanMidiHardware();
    res.json({ success: true, status });
});

app.post('/api/admin/midi/test', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    let sentCount = 0;
    midiOutputs.forEach(({ name, port }) => {
        try {
            port.send('noteon', { note: 60, velocity: 127, channel: 0 });
            setTimeout(() => {
                try { port.send('noteoff', { note: 60, velocity: 0, channel: 0 }); } catch (e) {}
            }, 300);
            sentCount++;
        } catch (e) {
            console.error(`Test send to ${name} failed:`, e.message);
        }
    });

    if (sentCount === 0) {
        return res.json({ success: false, error: 'No active MIDI outputs available to test!' });
    }

    res.json({ success: true, sentCount });
});

// 6. Player / Teleprompter Screen and Session Dashboard for individual band members
const renderPlayer = (req, res) => {
    const param = req.params.role || req.query.role;
    if (!param) {
        return res.redirect('/');
    }

    // Look up member from database by member_id OR role slug
    const isNum = !isNaN(param);
    const sql = isNum
        ? 'SELECT * FROM band_members WHERE member_id = ?'
        : 'SELECT * FROM band_members WHERE LOWER(REPLACE(instrument_role, " ", "-")) = ? OR LOWER(instrument_role) = ?';
    const params = isNum ? [parseInt(param, 10)] : [param.toLowerCase(), param.toLowerCase()];

    db.query(sql, params, (err, rows) => {
        let member = (!err && rows && rows.length > 0) ? rows[0] : null;
        const roleTitle = member ? member.instrument_role : (isNaN(param) ? param : 'Band Member');
        const memberName = member ? member.member_name : '';

        // Check if a specific session is selected
        let targetSessionId = req.params.sessionId || req.query.sessionId || req.query.session_id;

        // Helper to load session teleprompter or fall back to dashboard
        const processPlayerView = (sessionIdToLoad) => {
            if (sessionIdToLoad) {
                const sessId = parseInt(sessionIdToLoad, 10);

                // 1. Fetch Session info
                db.query('SELECT * FROM sessions WHERE session_id = ?', [sessId], (sErr, sRows) => {
                    const session = (!sErr && sRows && sRows.length > 0) ? sRows[0] : null;

                    // 2. Fetch Setlists for this session in set_order ASC with Song timing details
                    const setlistsSql = `
                        SELECT 
                            ss.session_setlist_id,
                            ss.session_id,
                            ss.set_order,
                            s.setlist_id,
                            s.setlist_name,
                            COALESCE(
                                ss.time_signature,
                                s.time_signature,
                                (SELECT so.time_signature FROM session_lines sl JOIN songs so ON sl.song_id = so.song_id WHERE sl.session_id = ss.session_id AND sl.setlist_id = ss.setlist_id LIMIT 1),
                                '4/4'
                            ) AS time_signature,
                            COALESCE(
                                (SELECT so.default_bpm FROM session_lines sl JOIN songs so ON sl.song_id = so.song_id WHERE sl.session_id = ss.session_id AND sl.setlist_id = ss.setlist_id LIMIT 1),
                                95
                            ) AS default_bpm,
                            COALESCE(
                                (SELECT so.default_key FROM session_lines sl JOIN songs so ON sl.song_id = so.song_id WHERE sl.session_id = ss.session_id AND sl.setlist_id = ss.setlist_id LIMIT 1),
                                'C'
                            ) AS default_key,
                            COALESCE(
                                (SELECT sl.song_title FROM session_lines sl WHERE sl.session_id = ss.session_id AND sl.setlist_id = ss.setlist_id LIMIT 1),
                                s.setlist_name
                            ) AS song_title
                        FROM session_setlists ss
                        JOIN setlists s ON ss.setlist_id = s.setlist_id
                        WHERE ss.session_id = ?
                        ORDER BY ss.set_order ASC
                    `;

                    db.query(setlistsSql, [sessId], (setErr, setlistRows) => {
                        const setlists = setlistRows || [];
                        const currentSetlist = setlists.length > 0 ? setlists[0] : null;
                        const nextSetlist = setlists.length > 1 ? setlists[1] : null;

                        // Synchronize server Ableton state with active session setlist meter
                        if (currentSetlist) {
                            abletonLiveState.currentSetlist = currentSetlist;
                            abletonLiveState.nextSetlist = nextSetlist;
                            const timeSig = (currentSetlist.time_signature && typeof currentSetlist.time_signature === 'string')
                                ? currentSetlist.time_signature.trim()
                                : '4/4';
                            abletonLiveState.timeSignature = timeSig;
                            const parts = timeSig.split('/');
                            const num = parseInt(parts[0], 10);
                            const den = parseInt(parts[1], 10) || 4;
                            abletonLiveState.beatsPerBar = (num > 0 && num <= 16) ? num : 4;
                            abletonLiveState.timeSignatureDenominator = (den > 0) ? den : 4;
                            if (currentSetlist.default_bpm) {
                                abletonLiveState.bpm = Math.round(parseFloat(currentSetlist.default_bpm)) || abletonLiveState.bpm;
                            }
                            console.log(`⏱️ Initialized Active Setlist Meter: "${currentSetlist.setlist_name}", Time Signature: ${timeSig} (${abletonLiveState.beatsPerBar} beats/bar, den: ${abletonLiveState.timeSignatureDenominator})`);
                        }

                        // Check if session_lines has records; if 0, auto-sync from setlists first
                        db.query('SELECT COUNT(*) as lineCount FROM session_lines WHERE session_id = ?', [sessId], (cntErr, cntRes) => {
                            const hasLines = (!cntErr && cntRes && cntRes.length > 0 && cntRes[0].lineCount > 0);

                            const fetchAndRenderLines = () => {
                                // 3. Fetch Session Lines (lyrics, chords, ableton_position) strictly ordered by line_order ASC from DB
                                const linesSql = `
                                    SELECT 
                                        session_line_id,
                                        session_id,
                                        session_setlist_id,
                                        setlist_id,
                                        set_order,
                                        item_order,
                                        line_order,
                                        song_id,
                                        song_title,
                                        section_name,
                                        artist,
                                        chords_text,
                                        lyrics_text,
                                        ableton_position,
                                        notes
                                    FROM session_lines
                                    WHERE session_id = ?
                                    ORDER BY line_order ASC, session_line_id ASC
                                `;

                                db.query(linesSql, [sessId], (linesErr, lineRows) => {
                                    const lines = lineRows || [];

                                    // Cache active STOP cues for this session
                                    sessionStopCues = lines.filter(l => (l.lyrics_text || '').trim().toUpperCase() === 'STOP' && l.ableton_position && l.ableton_position.trim()).map(l => {
                                        const clean = l.ableton_position.trim();
                                        const parts = clean.split('.');
                                        const b = parseInt(parts[0], 10) || 1;
                                        const bt = parts.length > 1 ? (parseInt(parts[1], 10) || 1) : 1;
                                        return {
                                            position: clean,
                                            bar: b,
                                            beat: bt,
                                            lineId: l.session_line_id,
                                            sessionId: l.session_id
                                        };
                                    });
                                    console.log(`🛑 [Auto-Stop Engine] Session ${sessId} cached ${sessionStopCues.length} STOP cue(s):`, sessionStopCues.map(c => `Bar ${c.bar}.${c.beat}`));
                                    refreshSessionTimelineRanges(sessId);

                                    // Initial chord & lyrics preview from the first valid line (excluding STOP cues)
                                    let initialChord = '--';
                                    let initialLyrics = 'Standby for Ableton cues...';
                                    let initialNextLyrics = '';
                                    let initialNextChord = '';
                                    let initialSection = 'Intro';
                                    let initialSongTitle = currentSetlist ? (currentSetlist.song_title || currentSetlist.setlist_name) : 'Live Track';

                                    const visibleLines = lines.filter(l => (l.lyrics_text || '').trim().toUpperCase() !== 'STOP');
                                    if (visibleLines.length > 0) {
                                        const firstLine = visibleLines.find(l => (l.chords_text && l.chords_text.trim()) || (l.lyrics_text && l.lyrics_text.trim())) || visibleLines[0];
                                        initialChord = firstLine.chords_text || '--';
                                        initialLyrics = firstLine.lyrics_text || (firstLine.section_name ? `[${firstLine.section_name}] Instrumental` : 'Intro');
                                        initialSection = firstLine.section_name || 'Intro';
                                        initialSongTitle = firstLine.song_title || initialSongTitle;

                                        const firstIdx = visibleLines.indexOf(firstLine);
                                        if (firstIdx >= 0 && firstIdx + 1 < visibleLines.length) {
                                            initialNextChord = visibleLines[firstIdx + 1].chords_text || '';
                                            initialNextLyrics = visibleLines[firstIdx + 1].lyrics_text || (visibleLines[firstIdx + 1].section_name ? `[${visibleLines[firstIdx + 1].section_name}]` : '');
                                        }
                                    }

                                    res.render('player', {
                                        role: roleTitle,
                                        memberName: memberName,
                                        member: member,
                                        session: session,
                                        setlists: setlists,
                                        currentSetlist: currentSetlist,
                                        nextSetlist: nextSetlist,
                                        sessionLines: lines,
                                        initialChord: initialChord,
                                        initialLyrics: initialLyrics,
                                        initialNextChord: initialNextChord,
                                        initialNextLyrics: initialNextLyrics,
                                        initialSection: initialSection,
                                        initialSongTitle: initialSongTitle,
                                        initialTimeSignature: currentSetlist ? currentSetlist.time_signature : '4/4',
                                        initialBpm: currentSetlist ? currentSetlist.default_bpm : 95,
                                        initialKey: currentSetlist ? currentSetlist.default_key : 'C'
                                    });
                                });
                            };

                            if (!hasLines && setlists.length > 0) {
                                syncSessionLines(sessId, (syncErr) => {
                                    if (syncErr) console.error('Error auto-syncing session lines in renderPlayer:', syncErr);
                                    fetchAndRenderLines();
                                });
                            } else {
                                fetchAndRenderLines();
                            }
                        });
                    });
                });
            } else {
                // Render Player Dashboard listing all available sessions in the database
                const sessionsSql = `
                    SELECT 
                        s.session_id,
                        s.session_name,
                        s.event_date,
                    s.venue,
                    s.status,
                    s.notes,
                    COUNT(DISTINCT ss.session_setlist_id) AS setlists_count,
                    COUNT(DISTINCT sl.session_line_id) AS lines_count
                FROM sessions s
                LEFT JOIN session_setlists ss ON s.session_id = ss.session_id
                LEFT JOIN session_lines sl ON s.session_id = sl.session_id
                GROUP BY s.session_id
                ORDER BY 
                    CASE WHEN s.status = 'ACTIVE' THEN 0 ELSE 1 END,
                    s.session_id DESC
            `;

            db.query(sessionsSql, (sessErr, sessionRows) => {
                res.render('player-dashboard', {
                    role: roleTitle,
                    memberName: memberName,
                    member: member,
                    sessions: sessionRows || []
                });
            });
        }
    };

        if (!targetSessionId && req.path && req.path.endsWith('/teleprompter')) {
            db.query('SELECT session_id FROM sessions ORDER BY CASE WHEN status = "ACTIVE" THEN 0 ELSE 1 END, session_id DESC LIMIT 1', (autoErr, autoRows) => {
                const autoSessionId = (!autoErr && autoRows && autoRows.length > 0) ? autoRows[0].session_id : null;
                processPlayerView(autoSessionId);
            });
        } else {
            processPlayerView(targetSessionId);
        }
    });
};

// GET /api/sessions/:id/lines - Public endpoint to fetch ordered session lines from database
app.get('/api/sessions/:id/lines', (req, res) => {
    const sessionId = parseInt(req.params.id, 10);
    if (!sessionId) {
        return res.status(400).json({ success: false, error: 'Session ID is required' });
    }

    const linesSql = `
        SELECT 
            session_line_id,
            session_id,
            session_setlist_id,
            setlist_id,
            set_order,
            item_order,
            line_order,
            song_id,
            song_title,
            section_name,
            artist,
            chords_text,
            lyrics_text,
            ableton_position,
            notes
        FROM session_lines
        WHERE session_id = ?
        ORDER BY line_order ASC, session_line_id ASC
    `;

    db.query(linesSql, [sessionId], (err, rows) => {
        if (err) {
            console.error('Error fetching session lines API:', err);
            return res.status(500).json({ success: false, error: 'Failed to fetch session lines' });
        }
        res.json({
            success: true,
            sessionId: sessionId,
            total_lines: (rows || []).length,
            lines: rows || []
        });
    });
});

app.get('/player', (req, res) => res.redirect('/'));
app.get('/player/:role', renderPlayer);
app.get('/player/:role/dashboard', renderPlayer);
app.get('/player/:role/session/:sessionId', renderPlayer);
app.get('/player/:role/teleprompter', renderPlayer);

// ==========================================
// ABLETON LIVE TELEMETRY STATE & SYNC API
// ==========================================

const abletonLiveState = {
    playing: false,
    bpm: 95,
    bar: 1,
    beat: 1,
    position: '1.1',
    timeSignature: '4/4',
    beatsPerBar: 4,
    timeSignatureDenominator: 4,
    currentSetlist: null,
    nextSetlist: null,
    activeSong: null,
    chord: '--',
    lyrics: 'Standby for Ableton Live cues...',
    nextChord: '',
    nextLyrics: '',
    metronomeMuted: false,
    metronomeVolume: 102
};

// Track the last selected rehearsal cue/line position
// Used so that pressing Stop parks the playhead back at the start of that line,
// and pressing Play resumes from that line's position!
let lastCuePosition = '1.1';
let lastCueLineId = null;

// Track active session STOP cues to automatically halt Ableton playback
let sessionStopCues = [];
let lastTriggeredStopCue = null;

function refreshSessionStopCues(sessionId = null) {
    const sql = sessionId
        ? "SELECT session_line_id, session_id, ableton_position, lyrics_text FROM session_lines WHERE session_id = ? AND UPPER(TRIM(lyrics_text)) = 'STOP' AND ableton_position IS NOT NULL AND ableton_position != ''"
        : "SELECT session_line_id, session_id, ableton_position, lyrics_text FROM session_lines WHERE UPPER(TRIM(lyrics_text)) = 'STOP' AND ableton_position IS NOT NULL AND ableton_position != ''";
    const params = sessionId ? [sessionId] : [];
    db.query(sql, params, (err, rows) => {
        if (!err && rows) {
            sessionStopCues = rows.map(l => {
                const clean = l.ableton_position.trim();
                const parts = clean.split('.');
                const b = parseInt(parts[0], 10) || 1;
                const bt = parts.length > 1 ? (parseInt(parts[1], 10) || 1) : 1;
                return {
                    position: clean,
                    bar: b,
                    beat: bt,
                    lineId: l.session_line_id,
                    sessionId: l.session_id
                };
            });
            console.log(`🛑 [Auto-Stop Engine] Cached ${sessionStopCues.length} active STOP cue(s):`, sessionStopCues.map(c => `Bar ${c.bar}.${c.beat}`));
        }
    });
}
refreshSessionStopCues();

// Ableton Multi-Song Arrangement Timeline Ranges
// Maps sequential songs/setlists on the Ableton timeline (e.g. Song 1 in 4/4 from Bar 1-97, Song 2 in 6/8 from Bar 98+)
let sessionTimelineRanges = [];
let currentActiveSessionId = null;

function buildTimelineRanges(rows) {
    if (!rows || rows.length === 0) return [];

    let lastEndBar = 0;

    // First pass: resolve startBar and endBar for each setlist
    const resolvedRows = rows.map((r, idx) => {
        const sig = r.time_signature || '4/4';
        const parts = sig.split('/');
        const num = parseInt(parts[0], 10) || 4;
        const den = parseInt(parts[1], 10) || 4;
        const sixteenthsPerBeat = Math.max(1, Math.round(4 * (4 / den)));
        const sixteenthsPerBar = num * sixteenthsPerBeat;

        // If it's the very first song in the arrangement, Ableton timeline always starts at Bar 1
        let startBar;
        if (idx === 0) {
            startBar = 1;
        } else {
            startBar = r.min_bar ? Math.max(1, r.min_bar) : (lastEndBar + 1);
        }

        // Find the next setlist that has a known min_bar to determine where this setlist ends
        let nextStartBar = null;
        for (let j = idx + 1; j < rows.length; j++) {
            if (rows[j].min_bar) {
                nextStartBar = Math.max(startBar + 1, rows[j].min_bar);
                break;
            }
        }

        let endBar;
        if (nextStartBar) {
            endBar = nextStartBar - 1;
        } else {
            endBar = (r.max_bar && r.max_bar >= startBar) ? r.max_bar : (startBar + 32);
        }

        lastEndBar = endBar;

        return {
            ...r,
            sig,
            num,
            den,
            sixteenthsPerBeat,
            sixteenthsPerBar,
            startBar,
            endBar
        };
    });

    // Second pass: compute cumulative sixteenths across continuous arrangement timeline
    let currentSixteenths = 0;
    const ranges = resolvedRows.map((r, idx) => {
        // If there was an untimed gap before this song (e.g. startBar > lastEndBar + 1)
        if (idx > 0 && r.startBar > resolvedRows[idx - 1].endBar + 1) {
            const gapBars = r.startBar - (resolvedRows[idx - 1].endBar + 1);
            // Default 4/4 (16 sixteenths per bar) for untimed gaps
            currentSixteenths += gapBars * 16;
        }

        const rangeStartSixteenths = currentSixteenths;
        const barCount = (r.endBar - r.startBar + 1);
        currentSixteenths += (barCount * r.sixteenthsPerBar);

        return {
            session_setlist_id: r.session_setlist_id,
            setlist_id: r.setlist_id,
            set_order: r.set_order,
            time_signature: r.sig,
            num: r.num,
            den: r.den,
            sixteenthsPerBeat: r.sixteenthsPerBeat,
            sixteenthsPerBar: r.sixteenthsPerBar,
            startBar: r.startBar,
            endBar: r.endBar,
            barCount,
            rangeStartSixteenths
        };
    });

    return ranges;
}

function queryRangesForSession(sessionId) {
    const sql = `SELECT 
        ss.session_setlist_id,
        ss.setlist_id,
        ss.set_order,
        ss.time_signature,
        MIN(CAST(SUBSTRING_INDEX(sl.ableton_position, '.', 1) AS UNSIGNED)) as min_bar,
        MAX(CAST(SUBSTRING_INDEX(sl.ableton_position, '.', 1) AS UNSIGNED)) as max_bar
    FROM session_setlists ss
    LEFT JOIN session_lines sl ON ss.session_setlist_id = sl.session_setlist_id 
        AND sl.ableton_position IS NOT NULL AND sl.ableton_position != ''
    WHERE ss.session_id = ?
    GROUP BY ss.session_setlist_id
    ORDER BY ss.set_order ASC`;

    db.query(sql, [sessionId], (err, rows) => {
        if (!err && rows && rows.length > 0) {
            sessionTimelineRanges = buildTimelineRanges(rows);
            console.log('🗺️ [Timeline Engine] Active Session Arrangement Ranges:', sessionTimelineRanges.map(r => `Set ${r.set_order} (${r.time_signature}): Bars ${r.startBar}-${r.endBar} @ SPP ${r.rangeStartSixteenths}`));
        }
    });
}

function refreshSessionTimelineRanges(sessionId = null) {
    if (sessionId) {
        currentActiveSessionId = sessionId;
        queryRangesForSession(sessionId);
    } else if (currentActiveSessionId) {
        queryRangesForSession(currentActiveSessionId);
    } else {
        db.query('SELECT session_id FROM sessions ORDER BY session_id DESC LIMIT 1', (err, rows) => {
            if (!err && rows && rows.length > 0) {
                currentActiveSessionId = rows[0].session_id;
                queryRangesForSession(currentActiveSessionId);
            }
        });
    }
}
refreshSessionTimelineRanges();

function calculateAbletonSpp(bar, beat) {
    if (!sessionTimelineRanges || sessionTimelineRanges.length === 0) {
        const den = abletonLiveState.timeSignatureDenominator || 4;
        const sixteenthsPerBeat = Math.max(1, Math.round(4 * (4 / den)));
        const beatsPerBar = abletonLiveState.beatsPerBar || 4;
        return ((bar - 1) * beatsPerBar + (beat - 1)) * sixteenthsPerBeat;
    }

    let targetRange = sessionTimelineRanges.find(r => bar >= r.startBar && bar <= r.endBar);
    if (!targetRange) {
        if (bar >= sessionTimelineRanges[sessionTimelineRanges.length - 1].startBar) {
            targetRange = sessionTimelineRanges[sessionTimelineRanges.length - 1];
        } else {
            targetRange = sessionTimelineRanges[0];
        }
    }

    // Automatically align active state time signature with the target song range
    if (targetRange && targetRange.time_signature) {
        abletonLiveState.timeSignature = targetRange.time_signature;
        abletonLiveState.beatsPerBar = targetRange.num || 4;
        abletonLiveState.timeSignatureDenominator = targetRange.den || 4;
    }

    const elapsedBars = Math.max(0, bar - targetRange.startBar);
    const sixteenths = targetRange.rangeStartSixteenths 
        + (elapsedBars * targetRange.sixteenthsPerBar) 
        + ((beat - 1) * targetRange.sixteenthsPerBeat);
    return sixteenths;
}

function convertSppToPosition(sixteenths) {
    if (!sessionTimelineRanges || sessionTimelineRanges.length === 0) {
        const den = abletonLiveState.timeSignatureDenominator || 4;
        const sixteenthsPerBeat = Math.max(1, Math.round(4 * (4 / den)));
        const totalBeats = Math.floor(sixteenths / sixteenthsPerBeat);
        const beatsPerBar = abletonLiveState.beatsPerBar || 4;
        return {
            bar: Math.floor(totalBeats / beatsPerBar) + 1,
            beat: (totalBeats % beatsPerBar) + 1,
            meter: abletonLiveState.timeSignature,
            num: beatsPerBar,
            den: den
        };
    }

    let targetRange = sessionTimelineRanges[0];
    for (let i = sessionTimelineRanges.length - 1; i >= 0; i--) {
        if (sixteenths >= sessionTimelineRanges[i].rangeStartSixteenths) {
            targetRange = sessionTimelineRanges[i];
            break;
        }
    }

    const elapsedSixteenths = sixteenths - targetRange.rangeStartSixteenths;
    const elapsedBars = Math.floor(elapsedSixteenths / targetRange.sixteenthsPerBar);
    const remainderSixteenths = elapsedSixteenths % targetRange.sixteenthsPerBar;
    const beat = Math.floor(remainderSixteenths / targetRange.sixteenthsPerBeat) + 1;
    const bar = targetRange.startBar + elapsedBars;

    return {
        bar,
        beat,
        meter: targetRange.time_signature,
        num: targetRange.num,
        den: targetRange.den
    };
}

// Automatically check if current playback position matches an active session STOP cue
function checkAndTriggerAutoStop(bar, beat) {
    if (!abletonLiveState.playing) return;
    const match = sessionStopCues.find(c => c.bar === bar && c.beat === beat);
    if (match) {
        const cueKey = `${bar}.${beat}`;
        if (lastTriggeredStopCue !== cueKey) {
            lastTriggeredStopCue = cueKey;
            console.log(`🛑 [Auto-Stop Triggered] Ableton playhead hit STOP cue at Bar ${bar}, Beat ${beat}! Automatically pausing Ableton playback...`);
            controlAbletonTransport('PAUSE', { triggeredBy: 'AutoStopCue', isStopLine: true });
        }
    } else {
        lastTriggeredStopCue = null;
    }
}

// Helper: Broadcast payload to all connected WebSockets
function broadcastToAllClients(payload) {
    const jsonStr = JSON.stringify(payload);
    wss.clients.forEach((client) => {
        if (client.readyState === 1) { // WebSocket.OPEN
            client.send(jsonStr);
        }
    });
}

// Teleprompter Live State & Manual/External Sync Endpoint
app.get('/api/teleprompter/state', (req, res) => {
    res.json(abletonLiveState);
});

app.post('/api/teleprompter/sync', (req, res) => {
    const {
        bar,
        beat,
        position,
        bpm,
        timeSignature,
        playing,
        currentSetlist,
        nextSetlist,
        chord,
        lyrics,
        nextChord,
        nextLyrics,
        songTitle
    } = req.body;

    if (bar !== undefined) abletonLiveState.bar = parseInt(bar, 10) || 1;
    if (beat !== undefined) abletonLiveState.beat = parseInt(beat, 10) || 1;
    if (position !== undefined) {
        abletonLiveState.position = position;
    } else if (bar !== undefined && beat !== undefined) {
        abletonLiveState.position = `${abletonLiveState.bar}.${abletonLiveState.beat}`;
    }
    if (bpm !== undefined) abletonLiveState.bpm = Math.round(parseFloat(bpm) || 95);
    if (timeSignature !== undefined) {
        abletonLiveState.timeSignature = timeSignature;
        const parts = String(timeSignature).split('/');
        const num = parseInt(parts[0], 10);
        const den = parseInt(parts[1], 10) || 4;
        abletonLiveState.beatsPerBar = (num > 0 && num <= 16) ? num : 4;
        abletonLiveState.timeSignatureDenominator = (den > 0) ? den : 4;
    }
    if (playing !== undefined) abletonLiveState.playing = Boolean(playing);
    if (currentSetlist !== undefined) abletonLiveState.currentSetlist = currentSetlist;
    if (nextSetlist !== undefined) abletonLiveState.nextSetlist = nextSetlist;
    if (chord !== undefined) abletonLiveState.chord = chord;
    if (lyrics !== undefined) abletonLiveState.lyrics = lyrics;
    if (nextChord !== undefined) abletonLiveState.nextChord = nextChord;
    if (nextLyrics !== undefined) abletonLiveState.nextLyrics = nextLyrics;
    if (songTitle !== undefined) {
        if (!abletonLiveState.activeSong) abletonLiveState.activeSong = {};
        abletonLiveState.activeSong.title = songTitle;
    }

    const broadcastPayload = {
        type: 'ABLETON_SYNC',
        ...abletonLiveState
    };

    broadcastToAllClients(broadcastPayload);
    res.json({ success: true, state: abletonLiveState, clientsCount: wss.clients.size });
});

// Admin API - Simulate MIDI Note broadcast for testing
app.post('/api/admin/simulate-midi', (req, res) => {
    if (!req.session || !req.session.isAdmin) {
        return res.status(403).json({ error: 'Unauthorized' });
    }

    const { note, velocity, songTitle, chord, lyrics } = req.body;
    const payload = {
        note: parseInt(note) || 60,
        velocity: parseInt(velocity) || 100,
        simulated: true,
        chord: chord || 'C Major',
        lyrics: lyrics || 'Chorus: Lead Vocal Line',
        song: { title: songTitle || 'Neon Vibes Stage Live' }
    };

    broadcastToAllClients(payload);
    res.json({ success: true, clientsNotified: wss.clients.size });
});

// Player / Keyboardist Playhead Seek Endpoint
app.post('/api/player/seek-position', (req, res) => {
    const { position, role, lineId, timeSignature } = req.body;
    const roleLower = String(role || '').toLowerCase();
    const isKeyboardist = roleLower.includes('keyboard') || roleLower.includes('keys');

    // Only allow Keyboardist or Admin to seek Ableton playhead
    if (!isKeyboardist && !req.session?.isAdmin) {
        return res.status(403).json({ success: false, error: 'Only Keyboardist can control Ableton playhead position' });
    }

    const mStatus = getMidiStatus();
    if (!mStatus.configured || !mStatus.connected) {
        return res.status(400).json({ success: false, blocked: true, error: 'MIDI Ports are not configured or connected. Please configure in Admin Settings.' });
    }

    if (!position) {
        return res.status(400).json({ success: false, error: 'Missing position' });
    }

    const result = seekAbletonPlayhead(position, {
        triggeredBy: role || (req.session?.isAdmin ? 'Admin' : 'Keyboardist'),
        lineId: lineId,
        timeSignature: timeSignature
    });

    if (!result) {
        return res.status(400).json({ success: false, error: 'Invalid position format or MIDI not configured' });
    }

    res.json({ success: true, ...result });
});

// Player / Keyboardist Transport (Play / Pause) Endpoint
app.post('/api/player/transport-control', (req, res) => {
    const { action, role, cuePosition, cueLineId } = req.body;
    const roleLower = String(role || '').toLowerCase();
    const isKeyboardist = roleLower.includes('keyboard') || roleLower.includes('keys');

    // Only allow Keyboardist or Admin to control transport
    if (!isKeyboardist && !req.session?.isAdmin) {
        return res.status(403).json({ success: false, error: 'Only Keyboardist can control Ableton transport' });
    }

    const mStatus = getMidiStatus();
    if (!mStatus.configured || !mStatus.connected) {
        return res.status(400).json({
            success: false,
            blocked: true,
            error: 'MIDI Ports are not configured or connected. Please configure in Admin Settings before running.'
        });
    }

    if (!action) {
        return res.status(400).json({ success: false, error: 'Missing transport action' });
    }

    const result = controlAbletonTransport(action, {
        triggeredBy: role || (req.session?.isAdmin ? 'Admin' : 'Keyboardist'),
        cuePosition: cuePosition || null,
        cueLineId: cueLineId || null
    });

    res.json({ success: true, ...result });
});

// Metronome Track Audio Control Endpoint (Mute & Volume Fader)
app.post('/api/player/metronome-control', (req, res) => {
    const { action, muted, volume, role } = req.body;
    const roleLower = String(role || '').toLowerCase();
    const isKeyboardist = roleLower.includes('keyboard') || roleLower.includes('keys');

    // Only allow Keyboardist or Admin to control metronome audio
    if (!isKeyboardist && !req.session?.isAdmin) {
        return res.status(403).json({ success: false, error: 'Only Keyboardist can control metronome audio' });
    }

    if (!action) {
        return res.status(400).json({ success: false, error: 'Missing metronome action' });
    }

    const result = controlMetronomeAudio(action, { muted, volume }, {
        triggeredBy: role || (req.session?.isAdmin ? 'Admin' : 'Keyboardist')
    });

    res.json({ success: true, ...result });
});

// ==========================================
// MIDI & WEBSOCKET ENGINE (ABLETON LIVE SYNC)
// ==========================================

let playWatchdogTimer = null;
let lastMidiClockReceivedTime = 0;

/**
 * Send UDP Command to Ableton Live Remote Script (NeonVibes) on 127.0.0.1:9099
 * Only sends when MIDI output is configured and active, ensuring hardware/port isolation
 */
function sendUdpToAbleton(payload) {
    const mStatus = getMidiStatus();
    if (!mStatus.configured || !mStatus.connected || !midiOutputs || midiOutputs.length === 0) {
        return;
    }
    try {
        const client = dgram.createSocket('udp4');
        const buf = Buffer.from(JSON.stringify(payload));
        client.send(buf, 9099, '127.0.0.1', (err) => {
            try { client.close(); } catch (e) {}
        });
    } catch (err) {
        console.error('Error sending UDP to Ableton Remote Script:', err.message);
    }
}

/**
 * Move Ableton Live Playhead to a specific position (Bar.Beat) via MIDI Song Position Pointer (SPP)
 */
function seekAbletonPlayhead(posString, options = {}) {
    const mStatus = getMidiStatus();
    if (!mStatus.configured || !mStatus.connected) {
        console.warn(`⚠️ [Seek Blocked] Position "${posString}" rejected: MIDI ports are not configured or connected.`);
        return false;
    }

    if (!posString || typeof posString !== 'string') return false;

    const clean = posString.trim();
    const parts = clean.split('.');
    const bar = parseInt(parts[0], 10);
    if (isNaN(bar) || bar < 1) return false;

    let beat = 1;
    if (parts.length > 1) {
        const b = parseInt(parts[1], 10);
        beat = (!isNaN(b) && b > 0) ? b : 1;
    }

    if (options.timeSignature) {
        const timeSig = String(options.timeSignature).trim();
        const partsSig = timeSig.split('/');
        const num = parseInt(partsSig[0], 10);
        const den = parseInt(partsSig[1], 10) || 4;
        abletonLiveState.timeSignature = timeSig;
        abletonLiveState.beatsPerBar = (num > 0 && num <= 16) ? num : 4;
        abletonLiveState.timeSignatureDenominator = (den > 0) ? den : 4;
    }

    const sixteenths = calculateAbletonSpp(bar, beat);
    const quarterBeats = Math.floor(sixteenths / 4);

    console.log(`🚀 [Keyboardist Cue Click] Seeking Ableton Live Playhead -> Bar ${bar}, Beat ${beat} (Position: ${bar}.${beat}, SPP sixteenths: ${sixteenths})`);

    // If this seek was triggered by a user clicking a line, remember it as the active cue position
    if (!options.isParkAfterPause) {
        lastCuePosition = `${bar}.${beat}`;
        lastCueLineId = options.lineId || null;
    }

    // 1. Send MIDI Song Position Pointer (0xF2) to all active outputs
    let sentCount = 0;
    const mappedNote = Math.min(127, Math.max(0, bar)); // Note number corresponding to Bar for Locator MIDI mapping (Ctrl+M)

    midiOutputs.forEach(({ name, port }) => {
        try {
            // A. Send Standard MIDI Song Position Pointer (SPP)
            port.send('position', { value: sixteenths });

            // B. Also send MIDI Note pulse (allows direct Ableton Locator / Cue MIDI mapping via Ctrl+M with Remote: ON)
            port.send('noteon', { note: mappedNote, velocity: 127, channel: 0 });
            setTimeout(() => {
                try {
                    port.send('noteoff', { note: mappedNote, velocity: 0, channel: 0 });
                } catch (e) {}
            }, 50);

            sentCount++;
        } catch (mErr) {
            console.error(`Error sending MIDI SPP/Note to ${name}:`, mErr.message);
        }
    });

    // Send UDP to NeonVibes Remote Script for direct Ableton LOM control!
    sendUdpToAbleton({
        bar,
        beat,
        beatTime: quarterBeats
    });

    // 2. Update server state immediately
    abletonLiveState.bar = bar;
    abletonLiveState.beat = beat;
    abletonLiveState.position = `${bar}.${beat}`;

    // 3. Broadcast to all connected clients
    broadcastToAllClients({
        type: 'ABLETON_SYNC',
        ...abletonLiveState,
        action: 'PLAYHEAD_SEEK',
        seekPosition: `${bar}.${beat}`,
        seekLineId: options.lineId || lastCueLineId || null,
        triggeredBy: options.triggeredBy || 'Keyboardist'
    });

    return { success: true, bar, beat, position: `${bar}.${beat}`, sixteenths, sentCount };
}

/**
 * Control Ableton Live Transport (Play / Pause / Stop / Reset to top)
 * Controlled only by Keyboardist
 */
function controlAbletonTransport(action, options = {}) {
    const mStatus = getMidiStatus();
    if (!mStatus.configured || !mStatus.connected) {
        console.warn(`⚠️ [Transport Blocked] Action "${action}" rejected: MIDI ports are not configured or connected.`);
        return { success: false, blocked: true, error: 'MIDI Ports are not configured or connected. Please configure in Admin Settings before running.' };
    }

    const act = String(action || '').toUpperCase();
    console.log(`🎹 [Keyboardist Transport Action] Controlling Ableton -> ${act}`);

    if (options.cuePosition) {
        lastCuePosition = String(options.cuePosition).trim();
        if (options.cueLineId) lastCueLineId = options.cueLineId;
    }

    if (act === 'PLAY' || act === 'START' || act === 'CONTINUE') {
        abletonLiveState.playing = true;

        let quarterBeats = null;
        let cueBar = 1;
        let cueBeat = 1;
        if (lastCuePosition) {
            const parts = lastCuePosition.split('.');
            cueBar = parseInt(parts[0], 10) || 1;
            cueBeat = parseInt(parts[1], 10) || 1;
            const sixteenths = calculateAbletonSpp(cueBar, cueBeat);
            quarterBeats = Math.floor(sixteenths / 4);

            // 1. Send MIDI SPP to ensure MIDI clock syncs to the cue point
            midiOutputs.forEach(({ name, port }) => {
                try { port.send('position', { value: sixteenths }); } catch (e) {}
            });

            // 2. Update local state
            abletonLiveState.bar = cueBar;
            abletonLiveState.beat = cueBeat;
            abletonLiveState.position = lastCuePosition;
        }

        // 3. Send MIDI Continue and Start to all active MIDI ports
        // Also send Note pulse so Ableton's MIDI IN indicator blinks!
        let sentCount = 0;
        midiOutputs.forEach(({ name, port }) => {
            try {
                port.send('continue');
                sentCount++;
            } catch (e) {
                try { port.send('start'); sentCount++; } catch (e2) {}
            }
            try {
                port.send('noteon', { note: 127, velocity: 127, channel: 0 });
                setTimeout(() => {
                    try { port.send('noteoff', { note: 127, velocity: 0, channel: 0 }); } catch (e) {}
                }, 50);
            } catch (e) {}
        });

        console.log(`🎹 [MIDI Transport] Sent MIDI Continue & Note pulse to ${sentCount} active output port(s)`);

        // Send UDP to NeonVibes Remote Script so Ableton starts playing at the cue position!
        sendUdpToAbleton({
            action: 'PLAY',
            bar: cueBar,
            beat: cueBeat,
            beatTime: quarterBeats !== null ? quarterBeats : undefined
        });

        // 4. Watchdog: If no incoming MIDI Clock is received from Ableton within 2.5s, revert playing state
        if (playWatchdogTimer) clearTimeout(playWatchdogTimer);
        const playStartTime = Date.now();
        playWatchdogTimer = setTimeout(() => {
            if (abletonLiveState.playing && lastMidiClockReceivedTime < playStartTime) {
                console.warn('⚠️ [MIDI Watchdog] No incoming MIDI Clock from Ableton on configured input port after PLAY. Stopping state.');
                abletonLiveState.playing = false;
                broadcastToAllClients({
                    type: 'ABLETON_SYNC',
                    ...abletonLiveState,
                    action: 'TRANSPORT_CHANGE',
                    playing: false
                });
                broadcastToAllClients({
                    type: 'MIDI_STATUS_WARNING',
                    message: 'No MIDI Clock received from Ableton! Please check your selected MIDI IN & OUT ports.'
                });
            }
        }, 2500);

        // 5. Broadcast updated transport state to all connected devices
        broadcastToAllClients({
            type: 'ABLETON_SYNC',
            ...abletonLiveState,
            action: 'PLAYHEAD_SEEK',
            seekPosition: lastCuePosition || abletonLiveState.position,
            seekLineId: lastCueLineId,
            playing: true,
            triggeredBy: options.triggeredBy || 'Keyboardist'
        });

        return { success: true, action: 'PLAY', playing: true };

    } else if (act === 'RESET_TO_TOP' || act === 'RESET') {
        if (playWatchdogTimer) clearTimeout(playWatchdogTimer);
        abletonLiveState.playing = false;
        lastCuePosition = '1.1';
        lastCueLineId = null;

        // 1. Send MIDI Stop to all active MIDI ports
        midiOutputs.forEach(({ name, port }) => {
            try { port.send('stop'); } catch (e) {}
            try { port.send('position', { value: 0 }); } catch (e) {}
            try {
                port.send('noteon', { note: 125, velocity: 127, channel: 0 });
                setTimeout(() => {
                    try { port.send('noteoff', { note: 125, velocity: 0, channel: 0 }); } catch (e) {}
                }, 50);
            } catch (e) {}
        });

        // Send UDP to NeonVibes Remote Script so Ableton resets to 0.0
        sendUdpToAbleton({
            action: 'RESET_TO_TOP',
            beatTime: 0.0
        });

        // 2. Update server state
        abletonLiveState.bar = 1;
        abletonLiveState.beat = 1;
        abletonLiveState.position = '1.1';

        // 3. Broadcast reset to all connected clients
        broadcastToAllClients({
            type: 'ABLETON_SYNC',
            ...abletonLiveState,
            action: 'RESET_TO_TOP',
            playing: false,
            position: '1.1',
            bar: 1,
            beat: 1,
            triggeredBy: options.triggeredBy || 'Keyboardist'
        });

        return { success: true, action: 'RESET_TO_TOP', playing: false, position: '1.1' };

    } else if (act === 'PAUSE' || act === 'STOP') {
        if (playWatchdogTimer) clearTimeout(playWatchdogTimer);
        // If already stopped, suppress sending duplicate stop/pause signals to Ableton
        if (!abletonLiveState.playing) {
            console.log('⏸️ [Transport] Ableton is already paused/stopped. Suppressing duplicate pause signal.');
            return { success: true, action: 'PAUSE', playing: false, suppressed: true };
        }

        abletonLiveState.playing = false;

        // 1. Send MIDI Stop & Note pulse to all active MIDI ports
        midiOutputs.forEach(({ name, port }) => {
            try {
                port.send('stop');
                port.send('noteon', { note: 126, velocity: 127, channel: 0 });
                setTimeout(() => {
                    try { port.send('noteoff', { note: 126, velocity: 0, channel: 0 }); } catch (e) {}
                }, 50);
            } catch (e) {}
        });

        // Send UDP to NeonVibes Remote Script so Ableton pauses and parks at cue beat!
        sendUdpToAbleton({ action: 'PAUSE' });

        // 2. Rewind playhead to lastCuePosition so position display and Ableton park at that line!
        // When play is clicked again, it will play from this line!
        // If stopped by an Auto-Stop cue at the end of a song, keep position right at that stop cue.
        if (options.isStopLine) {
            lastCuePosition = `${abletonLiveState.bar}.${abletonLiveState.beat}`;
            lastCueLineId = null;
        } else if (lastCuePosition) {
            seekAbletonPlayhead(lastCuePosition, {
                triggeredBy: options.triggeredBy || 'Keyboardist',
                lineId: lastCueLineId,
                isParkAfterPause: true
            });
        }

        // 4. Broadcast updated transport state to all connected devices
        broadcastToAllClients({
            type: 'ABLETON_SYNC',
            ...abletonLiveState,
            action: 'TRANSPORT_CHANGE',
            playing: false,
            position: lastCuePosition || abletonLiveState.position,
            triggeredBy: options.triggeredBy || 'Keyboardist'
        });

        return { success: true, action: 'PAUSE', playing: false };
    }

    return { success: true, action: act, playing: abletonLiveState.playing };
}

/**
 * Control Ableton Live Metronome Track Audio (Mute / Unmute & Volume Fader)
 * Sends MIDI CC #20 for Mute, MIDI CC #21 for Volume to all open MIDI outputs
 * Also sends UDP commands to NeonVibes Remote Script for direct Ableton track integration
 */
function controlMetronomeAudio(action, payload = {}, options = {}) {
    const act = String(action || '').toUpperCase();
    console.log(`🎛️ [Metronome Audio Control] ${act}:`, payload);

    if (act === 'METRONOME_MUTE') {
        const isMuted = Boolean(payload.muted);
        abletonLiveState.metronomeMuted = isMuted;

        // 1. Send MIDI CC #20 (127 = Muted, 0 = Unmuted) and Note #20 for Ableton MIDI Mapping
        midiOutputs.forEach(({ name, port }) => {
            try {
                port.send('cc', { controller: 20, value: isMuted ? 127 : 0, channel: 0 });
                port.send('noteon', { note: 20, velocity: isMuted ? 127 : 0, channel: 0 });
                setTimeout(() => {
                    try { port.send('noteoff', { note: 20, velocity: 0, channel: 0 }); } catch (e) {}
                }, 50);
            } catch (mErr) {
                console.error(`Error sending MIDI Mute to ${name}:`, mErr.message);
            }
        });

        // Send UDP to NeonVibes Remote Script for direct Ableton Track Mute
        sendUdpToAbleton({
            action: 'METRONOME_MUTE',
            muted: isMuted
        });

        // 2. Broadcast updated metronome state to all connected devices
        broadcastToAllClients({
            type: 'ABLETON_SYNC',
            ...abletonLiveState,
            action: 'METRONOME_MUTE',
            metronomeMuted: isMuted,
            triggeredBy: options.triggeredBy || 'Keyboardist'
        });

        return { success: true, action: 'METRONOME_MUTE', metronomeMuted: isMuted };

    } else if (act === 'METRONOME_VOLUME') {
        const vol = Math.min(127, Math.max(0, parseInt(payload.volume, 10) || 0));
        abletonLiveState.metronomeVolume = vol;

        // 1. Send MIDI CC #21 (Value 0-127) for Ableton MIDI Mapping
        midiOutputs.forEach(({ name, port }) => {
            try {
                port.send('cc', { controller: 21, value: vol, channel: 0 });
            } catch (mErr) {
                console.error(`Error sending MIDI Volume to ${name}:`, mErr.message);
            }
        });

        // Send UDP to NeonVibes Remote Script for direct Ableton Track Volume
        sendUdpToAbleton({
            action: 'METRONOME_VOLUME',
            volume: vol
        });

        // 2. Broadcast updated volume to all connected devices
        broadcastToAllClients({
            type: 'ABLETON_SYNC',
            ...abletonLiveState,
            action: 'METRONOME_VOLUME',
            metronomeVolume: vol,
            triggeredBy: options.triggeredBy || 'Keyboardist'
        });

        return { success: true, action: 'METRONOME_VOLUME', metronomeVolume: vol };
    }

    return { success: false, error: 'Unknown metronome action' };
}

wss.on('connection', (ws) => {
    console.log(`Client Connected via WebSockets! (Total: ${wss.clients.size})`);

    // Immediately send current Ableton state to newly connected client
    ws.send(JSON.stringify({
        type: 'ABLETON_INIT_STATE',
        ...abletonLiveState
    }));

    // Send MIDI configuration & connection status to client
    ws.send(JSON.stringify({
        type: 'MIDI_STATUS',
        ...getMidiStatus()
    }));

    ws.on('message', (message) => {
        try {
            const parsed = JSON.parse(message.toString());
            // Client requesting state refresh
            if (parsed.action === 'GET_ABLETON_STATE') {
                ws.send(JSON.stringify({
                    type: 'ABLETON_SYNC',
                    ...abletonLiveState
                }));
            }
            // Setlist Switch / Time Signature Change from teleprompter
            if (parsed.action === 'SWITCH_ACTIVE_SETLIST' || parsed.action === 'SETLIST_TIME_SIGNATURE_CHANGE') {
                const timeSig = (parsed.timeSignature && typeof parsed.timeSignature === 'string') ? parsed.timeSignature.trim() : '4/4';
                abletonLiveState.timeSignature = timeSig;
                const parts = timeSig.split('/');
                const num = parseInt(parts[0], 10);
                const den = parseInt(parts[1], 10) || 4;
                abletonLiveState.beatsPerBar = (num > 0 && num <= 16) ? num : 4;
                abletonLiveState.timeSignatureDenominator = (den > 0) ? den : 4;
                if (parsed.bpm) abletonLiveState.bpm = Math.round(parseFloat(parsed.bpm)) || abletonLiveState.bpm;
                if (parsed.currentSetlist) abletonLiveState.currentSetlist = parsed.currentSetlist;
                if (parsed.nextSetlist) abletonLiveState.nextSetlist = parsed.nextSetlist;

                // If a seekPosition was provided with the switch, update position immediately to avoid broadcasting stale cue position
                if (parsed.seekPosition && typeof parsed.seekPosition === 'string') {
                    const cleanSeek = parsed.seekPosition.trim();
                    const partsSeek = cleanSeek.split('.');
                    const b = parseInt(partsSeek[0], 10);
                    const bt = partsSeek.length > 1 ? (parseInt(partsSeek[1], 10) || 1) : 1;
                    if (!isNaN(b) && b > 0) {
                        abletonLiveState.bar = b;
                        abletonLiveState.beat = bt;
                        abletonLiveState.position = `${b}.${bt}`;
                        lastCuePosition = `${b}.${bt}`;
                    }
                }

                console.log(`⏱️ Active Setlist Switched -> "${parsed.setlistName || (parsed.currentSetlist && parsed.currentSetlist.setlist_name) || ''}", Meter: ${timeSig} (${abletonLiveState.beatsPerBar} beats/bar, den: ${abletonLiveState.timeSignatureDenominator}), Position: ${abletonLiveState.position}`);

                // Broadcast updated state to all connected devices in the band
                broadcastToAllClients({
                    type: 'ABLETON_SYNC',
                    ...abletonLiveState,
                    action: 'SWITCH_ACTIVE_SETLIST'
                });
            }
            // Keyboardist clicking a line to jump Ableton's playhead
            if (parsed.action === 'SEEK_ABLETON_POSITION' && parsed.position) {
                const roleLower = String(parsed.role || '').toLowerCase();
                const isKeyboardist = roleLower.includes('keyboard') || roleLower.includes('keys');
                if (isKeyboardist) {
                    const mStatus = getMidiStatus();
                    if (!mStatus.configured || !mStatus.connected) {
                        ws.send(JSON.stringify({
                            type: 'MIDI_STATUS_WARNING',
                            message: 'MIDI Ports are not configured! Please configure in Admin Settings before running.'
                        }));
                    } else {
                        seekAbletonPlayhead(parsed.position, {
                            triggeredBy: parsed.role || 'Keyboardist',
                            lineId: parsed.lineId,
                            timeSignature: parsed.timeSignature
                        });
                    }
                } else {
                    console.warn(`⚠️ [Seek Ignored] Role "${parsed.role}" is not authorized to move Ableton playhead`);
                }
            }
            // Keyboardist clicking Play / Pause button
            if (parsed.action === 'ABLETON_TRANSPORT_CONTROL' && parsed.transportAction) {
                const roleLower = String(parsed.role || '').toLowerCase();
                const isKeyboardist = roleLower.includes('keyboard') || roleLower.includes('keys');
                if (isKeyboardist) {
                    const mStatus = getMidiStatus();
                    if (!mStatus.configured || !mStatus.connected) {
                        ws.send(JSON.stringify({
                            type: 'MIDI_STATUS_WARNING',
                            message: 'MIDI Ports are not configured! Please configure in Admin Settings before running.'
                        }));
                    } else {
                        controlAbletonTransport(parsed.transportAction, {
                            triggeredBy: parsed.role || 'Keyboardist',
                            cuePosition: parsed.cuePosition || null,
                            cueLineId: parsed.cueLineId || null
                        });
                    }
                } else {
                    console.warn(`⚠️ [Transport Ignored] Non-keyboardist (${parsed.role}) attempted to control Ableton transport`);
                }
            }
            // Keyboardist clicking Metronome Mute or adjusting Volume slider
            if (parsed.action === 'METRONOME_MUTE' || parsed.action === 'METRONOME_VOLUME') {
                const roleLower = String(parsed.role || '').toLowerCase();
                const isKeyboardist = roleLower.includes('keyboard') || roleLower.includes('keys');
                if (isKeyboardist) {
                    controlMetronomeAudio(parsed.action, parsed, {
                        triggeredBy: parsed.role || 'Keyboardist'
                    });
                } else {
                    console.warn(`⚠️ [Metronome Audio Ignored] Non-keyboardist (${parsed.role}) attempted to control metronome audio`);
                }
            }
        } catch (e) {
            console.log('Received raw client message:', message.toString());
        }
    });

    ws.on('close', () => {
        console.log(`Client Disconnected (Total: ${wss.clients.size})`);
    });
});

// MIDI Clock & Transport tracking variables
let midiClockCount = 0;
let lastBeatTimestamp = 0;
let recentBeatIntervals = [];

function attachMidiInputListeners(inputInstance) {
    if (!inputInstance) return;

    // 1. Ableton Transport Start
    inputInstance.on('start', () => {
        console.log('Ableton Transport: START');
        abletonLiveState.playing = true;
        midiClockCount = 0;
        abletonLiveState.bar = 1;
        abletonLiveState.beat = 1;
        abletonLiveState.position = '1.1';
        lastBeatTimestamp = Date.now();
        lastMidiClockReceivedTime = Date.now();

        broadcastToAllClients({
            type: 'ABLETON_SYNC',
            ...abletonLiveState
        });
    });

    // 2. Ableton Transport Continue
    inputInstance.on('continue', () => {
        console.log('Ableton Transport: CONTINUE');
        abletonLiveState.playing = true;
        lastBeatTimestamp = Date.now();
        lastMidiClockReceivedTime = Date.now();

        broadcastToAllClients({
            type: 'ABLETON_SYNC',
            ...abletonLiveState
        });
    });

    // 3. Ableton Transport Stop
    inputInstance.on('stop', () => {
        console.log('Ableton Transport: STOP');
        abletonLiveState.playing = false;

        broadcastToAllClients({
            type: 'ABLETON_SYNC',
            ...abletonLiveState
        });
    });

    // 4. Ableton Song Position Pointer (SPP)
    inputInstance.on('position', (msg) => {
        if (msg && typeof msg.value === 'number') {
            const sixteenths = msg.value;
            const pos = convertSppToPosition(sixteenths);

            abletonLiveState.bar = pos.bar;
            abletonLiveState.beat = pos.beat;
            abletonLiveState.position = `${pos.bar}.${pos.beat}`;
            if (pos.meter && pos.meter !== abletonLiveState.timeSignature) {
                abletonLiveState.timeSignature = pos.meter;
                abletonLiveState.beatsPerBar = pos.num || 4;
                abletonLiveState.timeSignatureDenominator = pos.den || 4;
            }

            console.log(`Ableton SPP: Position ${abletonLiveState.position} (Bar ${abletonLiveState.bar}, Beat ${abletonLiveState.beat}, meter ${abletonLiveState.timeSignature})`);

            if (abletonLiveState.playing) {
                checkAndTriggerAutoStop(abletonLiveState.bar, abletonLiveState.beat);
            }

            broadcastToAllClients({
                type: 'ABLETON_SYNC',
                ...abletonLiveState
            });
        }
    });

    // 5. Ableton MIDI Clock (24 pulses per quarter note)
    inputInstance.on('clock', () => {
        lastMidiClockReceivedTime = Date.now();
        midiClockCount++;

        const den = abletonLiveState.timeSignatureDenominator || 4;
        const pulsesPerBeat = Math.max(6, Math.round(24 * (4 / den)));

        if (midiClockCount >= pulsesPerBeat) {
            midiClockCount = 0;
            const now = Date.now();

            // Calculate BPM from interval between beats
            if (lastBeatTimestamp > 0) {
                const interval = now - lastBeatTimestamp;
                if (interval > 100 && interval < 3000) {
                    recentBeatIntervals.push(interval);
                    if (recentBeatIntervals.length > 4) recentBeatIntervals.shift();
                    const avgInterval = recentBeatIntervals.reduce((a, b) => a + b, 0) / recentBeatIntervals.length;
                    const beatRatio = 4 / den;
                    const calculatedBpm = Math.round((60000 / avgInterval) * beatRatio);
                    if (calculatedBpm >= 40 && calculatedBpm <= 280) {
                        abletonLiveState.bpm = calculatedBpm;
                    }
                }
            }
            lastBeatTimestamp = now;

            // Advance beat & bar
            if (abletonLiveState.playing) {
                const beatsPerBar = abletonLiveState.beatsPerBar || 4;
                abletonLiveState.beat = (abletonLiveState.beat % beatsPerBar) + 1;
                if (abletonLiveState.beat === 1) {
                    abletonLiveState.bar += 1;

                    // Automatically check if arrangement timeline transitioned into another song/meter
                    if (sessionTimelineRanges && sessionTimelineRanges.length > 0) {
                        const currentRange = sessionTimelineRanges.find(r => abletonLiveState.bar >= r.startBar && abletonLiveState.bar <= r.endBar);
                        if (currentRange && currentRange.time_signature !== abletonLiveState.timeSignature) {
                            console.log(`⏱️ [Arrangement Timeline Transition] Ableton crossed into Set ${currentRange.set_order} (${currentRange.time_signature}) at Bar ${abletonLiveState.bar}`);
                            abletonLiveState.timeSignature = currentRange.time_signature;
                            abletonLiveState.beatsPerBar = currentRange.num || 4;
                            abletonLiveState.timeSignatureDenominator = currentRange.den || 4;
                        }
                    }
                }
                abletonLiveState.position = `${abletonLiveState.bar}.${abletonLiveState.beat}`;

                // Check and trigger auto-stop if playhead reaches a STOP cue
                checkAndTriggerAutoStop(abletonLiveState.bar, abletonLiveState.beat);
            }

            // Broadcast Metronome beat pulse to all connected player monitors
            broadcastToAllClients({
                type: 'ABLETON_BEAT',
                bar: abletonLiveState.bar,
                beat: abletonLiveState.beat,
                position: abletonLiveState.position,
                bpm: abletonLiveState.bpm,
                timeSignature: abletonLiveState.timeSignature,
                playing: abletonLiveState.playing
            });
        }
    });

    // 6. Ableton Note On events (Triggering lyrics, chords, or section cues)
    inputInstance.on('noteon', (msg) => {
        console.log(`Ableton Note On: ${msg.note}, Velocity: ${msg.velocity}`);

        // Default chord mapping fallback
        const chordMap = {
            60: 'C Major', 61: 'C# Major', 62: 'D Major', 63: 'Eb Major',
            64: 'E Major', 65: 'F Major', 66: 'F# Major', 67: 'G Major',
            68: 'Ab Major', 69: 'A Minor', 70: 'Bb Major', 71: 'B Minor'
        };

        const detectedChord = chordMap[msg.note] || `Note ${msg.note}`;
        abletonLiveState.chord = detectedChord;

        broadcastToAllClients({
            type: 'MIDI_NOTE_ON',
            note: msg.note,
            velocity: msg.velocity,
            chord: detectedChord,
            position: abletonLiveState.position,
            bar: abletonLiveState.bar,
            beat: abletonLiveState.beat,
            bpm: abletonLiveState.bpm
        });
    });
}

/**
 * Fully close open MIDI port handles to release WinMM locks (e.g. deleted loopMIDI virtual ports),
 * query the fresh device lists from the operating system, and reconnect only still-available ports.
 */
function rescanMidiHardware() {
    console.log('🔄 [MIDI Rescan] Fully closing open MIDI handles to release OS / WinMM port locks...');
    // 1. Close open input
    if (input) {
        try {
            input.removeAllListeners();
            input.close();
        } catch (e) {
            console.warn('Error closing input on rescan:', e.message);
        }
        input = null;
    }

    // 2. Close open outputs
    if (midiOutputs && midiOutputs.length > 0) {
        midiOutputs.forEach(({ name, port }) => {
            try {
                port.close();
            } catch (e) {
                console.warn(`Error closing output ${name} on rescan:`, e.message);
            }
        });
        midiOutputs = [];
    }

    // 3. Query OS for fresh hardware & virtual port lists
    let availableInputs = [];
    let availableOutputs = [];
    try { availableInputs = easymidi.getInputs(); } catch (e) { availableInputs = []; }
    try { availableOutputs = easymidi.getOutputs(); } catch (e) { availableOutputs = []; }

    console.log(`🔄 [MIDI Rescan] Detected inputs: [${availableInputs.join(', ')}], outputs: [${availableOutputs.join(', ')}]`);

    // 4. Reopen configured input ONLY if still in available list
    if (midiConfig.configured && midiConfig.inPort && availableInputs.includes(midiConfig.inPort)) {
        try {
            input = new easymidi.Input(midiConfig.inPort);
            attachMidiInputListeners(input);
            console.log(`🎹 [MIDI Rescan] Re-connected to MIDI Input: ${midiConfig.inPort}`);
        } catch (e) {
            console.error(`Error reopening MIDI Input "${midiConfig.inPort}":`, e.message);
        }
    }

    // 5. Reopen configured outputs ONLY if still in available list
    if (midiConfig.configured && Array.isArray(midiConfig.outPorts)) {
        midiConfig.outPorts.forEach(portName => {
            if (availableOutputs.includes(portName)) {
                try {
                    const out = new easymidi.Output(portName);
                    midiOutputs.push({ name: portName, port: out });
                    console.log(`🎹 [MIDI Rescan] Re-opened MIDI Output: ${portName}`);
                } catch (e) {
                    console.error(`Error reopening MIDI Output "${portName}":`, e.message);
                }
            }
        });
    }

    // 6. Broadcast updated status
    const status = getMidiStatus();
    broadcastToAllClients({
        type: 'MIDI_STATUS',
        ...status
    });

    return status;
}

/**
 * Dynamically Apply & Switch Active MIDI Hardware Configuration
 */
function applyMidiConfig(newInPort, newOutPorts, isConfigured = true) {
    // 1. Close existing input
    if (input) {
        try {
            input.removeAllListeners();
            input.close();
            console.log('Closed previous MIDI input');
        } catch (e) {
            console.warn('Error closing MIDI input:', e.message);
        }
        input = null;
    }

    // 2. Close existing outputs
    if (midiOutputs && midiOutputs.length > 0) {
        midiOutputs.forEach(({ name, port }) => {
            try {
                port.close();
                console.log(`Closed previous MIDI output: ${name}`);
            } catch (e) {
                console.warn(`Error closing MIDI output ${name}:`, e.message);
            }
        });
        midiOutputs = [];
    }

    // 3. Update in-memory state and save to config file
    midiConfig.configured = Boolean(isConfigured);
    midiConfig.inPort = String(newInPort || '').trim();
    midiConfig.outPorts = Array.isArray(newOutPorts) ? newOutPorts.map(p => String(p).trim()).filter(Boolean) : (newOutPorts ? [String(newOutPorts).trim()] : []);
    saveMidiConfigFile();

    // 4. Open new Input if available
    let availableInputs = [];
    let availableOutputs = [];
    try { availableInputs = easymidi.getInputs(); } catch (e) {}
    try { availableOutputs = easymidi.getOutputs(); } catch (e) {}

    if (midiConfig.configured && midiConfig.inPort && availableInputs.includes(midiConfig.inPort)) {
        try {
            input = new easymidi.Input(midiConfig.inPort);
            attachMidiInputListeners(input);
            console.log(`🎹 [MIDI Config] Connected & listening to MIDI Input: ${midiConfig.inPort}`);
        } catch (e) {
            console.error(`Error opening MIDI Input "${midiConfig.inPort}":`, e.message);
        }
    } else if (midiConfig.configured && midiConfig.inPort) {
        console.warn(`⚠️ Configured MIDI Input "${midiConfig.inPort}" is not currently found in available inputs:`, availableInputs);
    }

    // 5. Open new Outputs if available
    if (midiConfig.configured && Array.isArray(midiConfig.outPorts)) {
        midiConfig.outPorts.forEach(portName => {
            if (availableOutputs.includes(portName)) {
                try {
                    const out = new easymidi.Output(portName);
                    midiOutputs.push({ name: portName, port: out });
                    console.log(`🎹 [MIDI Config] Opened MIDI Output: ${portName}`);
                } catch (e) {
                    console.error(`Error opening MIDI Output "${portName}":`, e.message);
                }
            } else {
                console.warn(`⚠️ Configured MIDI Output "${portName}" is not currently found in available outputs.`);
            }
        });
    }

    // 6. Broadcast status to all WebSocket clients (including Keyboardist Teleprompter & Admin)
    const status = getMidiStatus();
    broadcastToAllClients({
        type: 'MIDI_STATUS',
        ...status
    });

    return status;
}

// Initialize MIDI Hardware from saved configuration
loadMidiConfigFile();
if (midiConfig.configured) {
    applyMidiConfig(midiConfig.inPort, midiConfig.outPorts, true);
} else {
    console.log('⚠️ [MIDI Engine] MIDI ports are not configured yet. Please configure in Admin Settings.');
}

// ==========================================
// SERVER INITIALIZATION
// ==========================================
const PORT = 3000;
const localIp = getLocalIp();
const localUrl = `http://localhost:${PORT}`;
const networkUrl = `http://${localIp}:${PORT}`;

app.locals.localIp = localIp;
app.locals.networkUrl = networkUrl;

server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
        console.error(`\nError: Port ${PORT} is already in use by another process (EADDRINUSE)!`);
        console.error(`To free up the port, run this command in PowerShell:`);
        console.error(`   Stop-Process -Id (Get-NetTCPConnection -LocalPort ${PORT}).OwningProcess -Force\n`);
    } else {
        console.error('Server error:', err);
    }
});

module.exports = {
    app,
    server,
    db,
    syncSessionLines,
    syncSessionsUsingSong,
    syncSessionsUsingSetlist
};

if (require.main === module) {
    // Bind to 0.0.0.0 so other devices on the same Wi-Fi can connect
    server.listen(PORT, '0.0.0.0', () => {
        console.log(`\n======================================================`);
        console.log(`NEON VIBES - LIVE LYRICS & CHORDS TELEPROMPTER SYSTEM`);
        console.log(`This Computer (Local):  ${localUrl}`);
        console.log(`Mobile (Local Name):    http://neonvibes.local:${PORT}`);
        console.log(`Mobile (Wi-Fi Direct):  ${networkUrl}`);
        console.log(`======================================================\n`);
        console.log(`Don't Close Terminal window !!!`);
        console.log(`======================================================\n`);

        // Command to automatically open browser on Windows / Mac / Linux
        let startCommand;
        switch (process.platform) {
            case 'darwin': // macOS
                startCommand = `open "${localUrl}"`;
                break;
            case 'win32':  // Windows
                startCommand = `start "" "${localUrl}"`;
                break;
            default:     // Linux
                startCommand = `xdg-open "${localUrl}"`;
                break;
        }

        exec(startCommand, (err) => {
            if (err) {
                console.log('Could not open browser automatically.');
            } else {
                console.log('Web browser opened automatically!');
            }
        });
    });
}