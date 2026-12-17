# SoundPlan

**SoundPlan** is a browser-based live-audio PA system design tool. It estimates a practical loudspeaker layout, basic coverage, delay alignment, mixer capability, line-array configuration, amplifier/power requirements and cable schedules.

The project has been upgraded to a modern, typed frontend stack while preserving the existing planning workflow.

## Technology

- **TypeScript** for the acoustic calculation domain, typed application controller and React UI.
- **React 19** for the application shell and component lifecycle.
- **Vite 7** for the development server and production build.
- **Three.js** for the interactive 3D venue, speaker cabinets, coverage sectors, stage, audience field and FOH model.
- **Vitest** for regression tests of the engineering calculation modules.
- **ESLint + Prettier** for code quality and consistent formatting.

## Run locally (Windows)

Requirements: Node.js `22.12+` (recommended) or `20.19.x`, plus npm. If Windows reports that `npm` is not recognized, Node.js is either not installed or its install folder is not on `PATH`. Follow [SETUP-WINDOWS.md](SETUP-WINDOWS.md), then open a **new** terminal. You can also double-click `START-SOUNDPLAN-WINDOWS.bat`; it checks the environment, installs dependencies on first run, and starts the app.

```powershell
node -v
npm -v
npm install
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173`).

## Windows install troubleshooting: `inotify@1.4.6`

The shipped `package.json` does not list `inotify`; it is a Linux-only package and is not needed by SoundPlan. If npm reports `EBADPLATFORM` for `inotify` on Windows, remove an old lockfile and dependency folder from a previous project copy before reinstalling. Run these commands in the SoundPlan folder:

```powershell
Remove-Item -Recurse -Force .\node_modules -ErrorAction SilentlyContinue
Remove-Item -Force .\package-lock.json -ErrorAction SilentlyContinue
npm cache verify
npm install
```

Or run `FIX-NPM-WINDOWS.bat`. See [SETUP-WINDOWS.md](SETUP-WINDOWS.md) for details.

## Equipment inventory (2.2.0)

The **My equipment** tab lets users record available quantities for each top-speaker, line-array, subwoofer, amplifier and mixer model, plus stage-monitor cabinets. Inventory can be stored locally and is embedded in named project snapshots and JSON exports. Turn on **Use my inventory to limit this plan** to compare recommended quantities with available stock. The 2D and 3D layouts, cable schedule, amplifier calculations and stage-monitor cabinet allocation then use the deployable inventory; shortage and surplus metrics remain visible alongside the full recommendation.

Monitor mixes (mixer aux sends) and physical monitor cabinets are separate quantities. By default, SoundPlan plans one monitor cabinet per mix, but Advanced mode lets users adjust the physical cabinet deployment count. When more cabinets than mixes are deployed, the cable schedule shows additional cabinets sharing available aux mixes. This is a planning assumption, not a requirement that every monitor mix must have exactly one wedge.

Inventory is limited to the model selected in the current plan. Enter quantities for the models you own, then select the relevant model in Advanced mode. Easy mode automatically favours the stocked model with the highest quantity for each equipment category; Advanced mode allows manual model selection and detailed specifications.

## Vercel TypeScript build fix (2.1.2)

This release fixes the two TypeScript errors reported by Vercel in `src/components/VenueScene.tsx`:

- Scene cleanup now narrows Three.js drawable types before disposing their geometry and one-or-many materials.
- The cable-flow animation now updates the line geometry's `lineDistance` attribute. `LineDashedMaterial` has no `dashOffset` property, so the old animation code did not type-check.

The package manifest pins the transitive `esbuild` version to `0.28.2` and approves that exact install script for its platform-specific binary setup. It also narrows the supported Node engine range to Node 20.19.x or Node 22.12+ below Node 23. These changes address the build error and the install-script / Node-version warnings visible in the supplied deployment log; the unrelated `cache-dir` environment warning is not a TypeScript compilation error.

After replacing the files in GitHub, push a new commit to `main` and redeploy on Vercel. The configured build command remains `npm run build`, with `dist` as the output directory.

## Quality checks

```bash
npm run typecheck   # TypeScript project and test type checks
npm test            # Vitest regression suite
npm run lint        # ESLint
npm run format:check
npm run build       # TypeScript build checks + production Vite bundle
npm run preview     # Preview the production bundle locally
```

## Main features

- PA plan calculations with configurable room dimensions, audience, event, equipment and environmental inputs.
- Point-source and line-array planning, including array splay and delay zone estimates.
- Cable runs, cable kit counts and speaker cable gauge estimates.
- Mixer capability comparison and a custom mixer wizard.
- Easy mode for first-time users, with guided event, venue and audience choices that generate a sensible starter plan. Advanced mode retains the full engineering inputs and detail tabs.
- Beginner-friendly pre-show checklist with clear warnings, plus the full technical warning and placement report in Advanced mode.
- Motion design: animated 3D orbit and speaker accents, pulsing coverage rings, moving signal-cable dashes, view transitions, hover feedback and subtle interface motion. The app respects the operating system’s reduced-motion preference.
- Interactive Three.js venue model with orbit, zoom, lighting, audience markers, draggable speaker cabinets, recalculated delays, coverage sectors and signal cable paths.
- Top-down 2D floor plan and a coverage visibility switch.
- Browser-local named project snapshots, JSON import/export and print-to-PDF through the browser print dialog.
- Equipment inventory by model for tops, line-array boxes, subs, amplifiers, mixers and monitor cabinets; live available/allocated/shortage/surplus comparison; inventory-limited 2D/3D layouts; and inventory saved with every project.
- Automatic form recovery in the current browser.

## Project structure

```text
src/
  components/       React-owned interactive 3D scene
  domain/           Typed calculation engine and equipment data
  legacy/           Typed controller and transitional planner markup
  App.tsx           React application shell
  main.tsx          Vite entry point
tests/              Vitest regression tests
docs/               Architecture and engineering notes
```

### Why there is a compatibility layer

The original planner already contained working specialist forms, reports, line-array tables, mixer tooling and cable schedules. Those DOM-driven screens are retained in `src/legacy/` and controlled by a typed TypeScript module. React owns the app lifecycle and the Three.js feature. This is an intentional incremental migration: it avoids rewriting stable calculations and report screens just to change frameworks. New UI should be built as React components; remaining legacy panels can be migrated one feature at a time.

## Projects and privacy

Named projects and custom mixers are saved in the browser's `localStorage`. They do not automatically sync between devices or browsers. Use **Export JSON** to create a portable project file and **Import JSON** on another device. **Print / PDF** opens the browser print dialog; choose “Save as PDF”.

There is no account system or cloud database in this version. A backend such as Supabase or a custom API should only be added when account-based access, multi-device sync, collaboration or shared project storage is required. Never put privileged service keys in browser code.

## Deployment

The app is a static Vite site. The production output is `dist/`.

### Vercel

1. Push the repository to GitHub.
2. Import the repository in Vercel.
3. Use the Vite preset (or set the build command to `npm run build`).
4. Set the output directory to `dist`.

### Netlify

1. Connect the GitHub repository in Netlify.
2. Set the build command to `npm run build`.
3. Set the publish directory to `dist`.

A GitHub Actions workflow runs type checks, tests, lint and build for pushes and pull requests.

## Engineering disclaimer

SoundPlan is an educational and early-stage planning aid. Its coverage visualisation and acoustic calculations are simplified estimates, not a substitute for manufacturer prediction software, measured system tuning, rigging documentation, electrical design or competent on-site engineering. Always verify equipment limits, safe listening levels, structural loads, circuit capacity, polarity, delays and limiter settings before a live event.
