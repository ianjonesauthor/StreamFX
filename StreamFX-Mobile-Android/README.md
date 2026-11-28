# StreamFX Mobile for Android — Test source v0.1.0

This is a lightweight Android companion for an **already-running StreamFX PC server**. It does not install Node.js on Android and does not change or restart `server.js`.

## Features
- Enter the PC's LAN IPv4 address and connect to port 3000.
- Remember the last server address on the phone.
- Display the existing StreamFX dashboard inside an Android WebView.
- JavaScript, DOM storage and WebSocket support for the existing Socket.IO dashboard.
- Change Server control.

## Requirements
- StreamFX is already running on the Windows PC (`npm start`).
- Phone and PC are connected to the same Wi-Fi/LAN.
- Windows Firewall permits inbound TCP 3000 on the Private profile from the local subnet.
- The server listens on a network interface. Node's `http.listen(3000)` with no host normally listens on all interfaces.

## Connect
1. On Windows, open Command Prompt and run `ipconfig`.
2. Find the IPv4 Address for the active Wi-Fi or Ethernet adapter (example: `192.168.1.100`).
3. Enter `http://192.168.1.100:3000` in the app, replacing the example with your PC's actual address.
4. Tap **Connect to StreamFX**.

Do not enter `localhost` or `127.0.0.1` on the phone; those addresses refer to the phone itself.

## Build a test APK
1. Install Android Studio on a computer.
2. Open this `StreamFX-Mobile-Android` folder as an existing project.
3. Allow Android Studio to install Android SDK Platform 35 and sync Gradle.
4. Select **Build > Build Bundle(s) / APK(s) > Build APK(s)**.
5. The debug APK will be created at `app/build/outputs/apk/debug/app-debug.apk`.
6. Transfer it to the Android phone and install it. Android may ask you to permit installation from that file manager.

## Important limitations
- This first test version is a **phone dashboard/remote**. The PC remains the StreamFX server.
- It uses HTTP on the local network because the current server uses HTTP. Do not expose port 3000 to the public internet.
- The app does not request TikTok credentials or the Nuance API key.
- Test only on a trusted private network. The existing server's Socket.IO CORS configuration is permissive; avoid untrusted networks.

## Optional: build the APK using GitHub Actions
The ZIP includes a GitHub Actions workflow at the archive root: `.github/workflows/build-android.yml`. To use it with your existing StreamFX repository, upload both the `StreamFX-Mobile-Android` folder and the root `.github` folder into the root of your repository, then commit them. Open the repository's **Actions** tab, select **Build StreamFX Mobile APK**, and run it. When it finishes, download the `StreamFX-Mobile-debug-apk` artifact from the workflow run.

This uses GitHub Actions to compile the test APK; it does not require Codex. The workflow only builds the Android app and does not edit or run your PC's `server.js`.
