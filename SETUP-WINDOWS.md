# Running SoundPlan on Windows

## Why Windows says `npm` is not recognized

`npm` is installed together with Node.js. This message normally means Node.js is missing, or Windows has not added its installation folder to the `PATH` environment variable. It does **not** mean the SoundPlan source code is broken.

## One-time setup

1. Open the official Node.js download page: <https://nodejs.org/en/download/>.
2. Download the recommended **LTS** Windows installer (`.msi`). SoundPlan requires Node.js `22.12.0` or newer (recommended), or Node.js `20.19.x`.
3. Run the installer. Keep the options to install npm and add Node.js to `PATH` enabled.
4. Finish the installation, then close every open Command Prompt / PowerShell / VS Code terminal window. Open a fresh terminal so Windows reloads `PATH`.
5. Run these commands:

   ```powershell
   node -v
   npm -v
   ```

   Both commands should print a version number.

## Fixing `EBADPLATFORM` for `inotify@1.4.6` on Windows

The current SoundPlan `package.json` does **not** depend on `inotify`. That package is Linux-only. This error usually means npm is reading an old `package-lock.json` or dependencies left over from an earlier project copy, or the command is being run from a different folder.

Make sure the terminal is in the extracted SoundPlan folder (the same folder that contains this project's `package.json`). Then run these commands in PowerShell:

```powershell
Remove-Item -Recurse -Force .\node_modules -ErrorAction SilentlyContinue
Remove-Item -Force .\package-lock.json -ErrorAction SilentlyContinue
npm cache verify
npm install
```

You can also double-click `FIX-NPM-WINDOWS.bat`. It checks that you are in the SoundPlan project, removes the old local dependency tree and lockfile, and reinstalls only the dependencies declared by this project's `package.json`.

Do not add `inotify` to the SoundPlan dependencies and do not try to install it on Windows. If the error persists after the clean reinstall, run `npm prefix` and confirm it points to the folder containing this SoundPlan `package.json`.

## Start SoundPlan with one double-click

Double-click `START-SOUNDPLAN-WINDOWS.bat` in this folder. It checks for Node.js and npm, installs the project's dependencies on the first run, and starts the local development server. Keep the terminal window open while using SoundPlan. Open the local address printed in the terminal (usually `http://localhost:5173`).

## Start it manually

Open a terminal in the folder containing `package.json` and run:

```powershell
npm install
npm run dev
```

For the portfolio quality checks:

```powershell
npm run typecheck
npm test
npm run lint
npm run build
```

## If Node.js is installed but npm still is not found

- Restart the terminal or VS Code after installing Node.js.
- In Windows, open **Settings → System → About → Advanced system settings → Environment Variables** and check that the Node.js install folder (usually `C:\Program Files\nodejs\`) is listed in the system or user `Path`.
- Re-run the official Node.js installer and choose **Repair** if the folder or npm installation is missing.
- Avoid downloading `npm` from unofficial websites.

SoundPlan is also deployable to Vercel or Netlify after its dependencies have been installed and the production build succeeds. The deployment build command is `npm run build`, and the output folder is `dist`.
