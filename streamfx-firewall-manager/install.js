'use strict';

// StreamFX Firewall Manager installer. Run from the StreamFX project root:
// node addons-or-tools/streamfx-firewall-manager/install.js

const fs = require('fs');
const path = require('path');

const root = process.cwd();
const serverPath = path.join(root, 'server.js');
const indexPath = path.join(root, 'index.html');
const scriptsSource = path.join(__dirname, 'scripts');
const scriptsTarget = path.join(root, 'scripts');

if (!fs.existsSync(serverPath) || !fs.existsSync(indexPath)) {
  console.error('Run this installer from the StreamFX project root (the folder containing server.js and index.html).');
  process.exit(1);
}

let server = fs.readFileSync(serverPath, 'utf8');
let index = fs.readFileSync(indexPath, 'utf8');
const serverMarker = '// GitHub Auto-Sync API Endpoint';
const htmlMarker = '        <!-- MAIN CONNECTION CARD -->';
const scriptMarker = "        function previewAudioElement(selectId) {";

if (server.includes("// STREAMFX FIREWALL MANAGER" ) || index.includes('id="streamfxFirewallCard"')) {
  console.error('Firewall Manager appears to be installed already. No files were changed.');
  process.exit(1);
}
for (const [name, content, marker] of [
  ['server.js', server, serverMarker], ['index.html', index, htmlMarker]
]) {
  if (!content.includes(marker)) {
    console.error(`Could not find the expected insertion point in ${name}. No files were changed.`);
    process.exit(1);
  }
}
if (!index.includes(scriptMarker)) {
  console.error('Could not find the expected JavaScript insertion point in index.html. No files were changed.');
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
fs.copyFileSync(serverPath, `${serverPath}.backup-${stamp}`);
fs.copyFileSync(indexPath, `${indexPath}.backup-${stamp}`);
fs.mkdirSync(scriptsTarget, { recursive: true });
fs.copyFileSync(path.join(scriptsSource, 'streamfx-firewall.ps1'), path.join(scriptsTarget, 'streamfx-firewall.ps1'));

server = server.replace(
  "const { exec } = require('child_process');",
  "const { exec, spawn } = require('child_process');"
);
const serverBlock = `// STREAMFX FIREWALL MANAGER
// Administrative firewall changes are only callable from this PC (loopback).
const firewallScriptPath = path.join(__dirname, 'scripts', 'streamfx-firewall.ps1');
function isLoopbackRequest(req) {
    const address = (req.socket && req.socket.remoteAddress) || '';
    return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
}
function requireLocalFirewallAccess(req, res, next) {
    if (process.platform !== 'win32') return res.status(501).json({ success: false, message: 'Windows Firewall management is only available on the Windows StreamFX host.' });
    if (!isLoopbackRequest(req)) return res.status(403).json({ success: false, message: 'Firewall management is only available directly on the StreamFX PC.' });
    next();
}
function runFirewallAction(action, res) {
    if (!fs.existsSync(firewallScriptPath)) return res.status(500).json({ success: false, message: 'Firewall helper script is missing.' });
    const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', firewallScriptPath, '-Action', action], { windowsHide: true });
    let stdout = '';
    let stderr = '';
    const timeout = setTimeout(() => { child.kill(); res.status(504).json({ success: false, message: 'Firewall operation timed out.' }); }, 120000);
    child.stdout.on('data', chunk => { stdout += chunk.toString(); });
    child.stderr.on('data', chunk => { stderr += chunk.toString(); });
    child.on('error', error => { clearTimeout(timeout); if (!res.headersSent) res.status(500).json({ success: false, message: error.message }); });
    child.on('close', code => {
        clearTimeout(timeout);
        if (res.headersSent) return;
        if (action === 'Status') {
            try { return res.json(JSON.parse(stdout.trim())); }
            catch (_) { return res.status(500).json({ success: false, message: stderr || 'Could not read firewall status.' }); }
        }
        if (code === 0) return res.json({ success: true, message: action === 'Install' ? 'Firewall permission applied.' : 'StreamFX firewall permission removed.' });
        const cancelled = code === 1223;
        return res.status(cancelled ? 409 : 500).json({ success: false, cancelled, message: cancelled ? 'Windows administrator approval was cancelled.' : (stderr.trim() || 'Firewall operation failed.') });
    });
}
app.get('/api/network/firewall/status', requireLocalFirewallAccess, (req, res) => runFirewallAction('Status', res));
app.post('/api/network/firewall/allow', requireLocalFirewallAccess, (req, res) => runFirewallAction('Install', res));
app.delete('/api/network/firewall/allow', requireLocalFirewallAccess, (req, res) => runFirewallAction('Remove', res));

`;
server = server.replace(serverMarker, serverBlock + serverMarker);

const card = `        <!-- STREAMFX FIREWALL MANAGER -->
        <div class="card" id="streamfxFirewallCard" style="border: 1px solid var(--bright-blue);">
            <h3 style="color: var(--bright-blue);">WINDOWS FIREWALL ACCESS</h3>
            <p style="font-size: 12px; color: #94a3b8; margin: 0 0 8px 0; text-align: center;">Manage local-network access to StreamFX on TCP port 3000. Windows will ask for administrator approval when changing the rule.</p>
            <div id="firewallStatus" style="font-size: 12px; color: var(--bright-gold); text-align: center; margin: 8px 0;">Checking firewall rule...</div>
            <div class="controls">
                <button type="button" class="btn-dark-blue" onclick="refreshFirewallStatus()">CHECK STATUS</button>
                <button type="button" class="btn-blue" onclick="manageFirewall('allow')">ALLOW ACCESS</button>
            </div>
            <button type="button" class="btn-red" onclick="manageFirewall('remove')">REMOVE FIREWALL RULE</button>
            <small style="display:block; text-align:center;">Private profile · Local subnet only · TCP 3000</small>
        </div>

`;
index = index.replace(htmlMarker, card + htmlMarker);
const clientFunctions = `        async function refreshFirewallStatus() {
            const status = document.getElementById('firewallStatus');
            status.textContent = 'Checking Windows Firewall...';
            try {
                const response = await fetch('/api/network/firewall/status', { cache: 'no-store' });
                const data = await response.json();
                if (!response.ok || !data.success) throw new Error(data.message || data.error || 'Status check failed.');
                status.style.color = data.enabled ? '#60a5fa' : '#fbbf24';
                status.textContent = data.enabled ? 'ACCESS ALLOWED · Private network · Local subnet · TCP 3000' : (data.installed ? 'Rule exists but is not correctly enabled.' : 'No StreamFX firewall rule found.');
            } catch (error) {
                status.style.color = '#ef4444';
                status.textContent = error.message;
            }
        }

        async function manageFirewall(action) {
            const status = document.getElementById('firewallStatus');
            const install = action === 'allow';
            if (!confirm(install ? 'Request Windows administrator approval to allow StreamFX on your Private network only?' : 'Request Windows administrator approval to remove the StreamFX firewall rule?')) return;
            status.style.color = '#fbbf24';
            status.textContent = 'Waiting for Windows administrator approval...';
            try {
                const response = await fetch('/api/network/firewall/allow', { method: install ? 'POST' : 'DELETE' });
                const data = await response.json();
                if (!response.ok || !data.success) throw new Error(data.message || 'Firewall operation failed.');
                status.style.color = '#60a5fa';
                status.textContent = data.message;
                await refreshFirewallStatus();
            } catch (error) {
                status.style.color = '#ef4444';
                status.textContent = error.message;
            }
        }

`;
index = index.replace(scriptMarker, clientFunctions + scriptMarker);
index = index.replace(
  "        window.addEventListener('DOMContentLoaded', async () => {",
  "        window.addEventListener('DOMContentLoaded', async () => {\n            refreshFirewallStatus();"
);

fs.writeFileSync(serverPath, server, 'utf8');
fs.writeFileSync(indexPath, index, 'utf8');
console.log('StreamFX Firewall Manager installed. Backups were created beside server.js and index.html.');
console.log('Restart StreamFX, open the dashboard on the Windows PC, then use CHECK STATUS / ALLOW ACCESS.');
