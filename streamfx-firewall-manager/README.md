# StreamFX Firewall Manager

Adds a Windows Firewall access card to the existing StreamFX dashboard.

## What it configures

- Inbound TCP port `3000`
- Windows Firewall `Private` profile only
- Remote address restricted to `LocalSubnet`
- A named rule: `StreamFX Local Network TCP 3000`
- Status check without elevation
- Add/remove operations using the standard Windows UAC administrator prompt

## Install

1. Back up your StreamFX folder.
2. Extract this package.
3. Open PowerShell or Command Prompt in the StreamFX project root (the folder containing `server.js` and `index.html`).
4. Run the installer with Node.js:

   ```powershell
   node .\streamfx-firewall-manager\install.js
   ```

   If you extracted the package elsewhere, use the full path to `install.js`.
5. Restart StreamFX with `npm start`.
6. Open the StreamFX dashboard on the Windows PC itself and use **CHECK STATUS** then **ALLOW ACCESS**.
7. Approve the Windows UAC prompt. The firewall rule is not created unless you approve it.

The installer creates timestamped backups of `server.js` and `index.html` before modifying them. It stops without changing either file if expected insertion markers are not found.

## Security notes

- Firewall management API endpoints accept requests only from loopback on the StreamFX PC.
- The rule is limited to Private networks, TCP/3000, and the local subnet. It does not open the port to Public networks or the whole internet.
- Removing the rule removes only the specifically named StreamFX rule.
- The firewall rule does not change the Node server's listen address. For another device to connect, StreamFX must separately be configured to listen on the PC's LAN interface, and the PC and phone must be on the same trusted network.
- This feature does not provide authentication for the rest of the existing StreamFX dashboard or Socket.IO endpoints. Do not expose StreamFX directly to the internet.
- Windows only. On non-Windows hosts the dashboard reports that firewall management is unavailable.

## Uninstall

Use **REMOVE FIREWALL RULE** in the dashboard and approve the UAC prompt. To remove the dashboard/API integration, restore the timestamped `server.js` and `index.html` backups created by the installer, then restart StreamFX. Remove `scripts/streamfx-firewall.ps1` if it is no longer needed.
