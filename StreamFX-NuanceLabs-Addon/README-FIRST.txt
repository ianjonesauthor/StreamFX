STREAMFX NUANCELABS ADD-ON — CORRECTED INSTALLER

1. Extract this package.
2. Copy install-nuance-addon.js, README-FIRST.txt, and the nuance-addon folder
   into your main StreamFX folder, beside server.js and index.html.
3. Open Git Bash in the main StreamFX folder.
4. Run:
   node install-nuance-addon.js

This installer recognises the uploaded StreamFX server.js and dashboard structure
and accepts Windows CRLF or Unix LF line endings. It creates backups of server.js
and index.html before writing changes.

Do not run it from inside the extracted package subfolder.
The NuanceLabs session API configuration in this first-pass add-on has not yet
been independently verified against the current NuanceLabs API documentation.
