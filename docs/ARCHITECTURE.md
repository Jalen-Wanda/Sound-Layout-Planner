# Architecture

## Boundaries

### Domain (`src/domain`)

The domain layer contains the equipment catalogue, typed input/output contracts and deterministic calculations. It has no dependency on React or Three.js and can be unit-tested independently.

- `engine.ts`: core venue and PA planning calculations.
- `array.ts`: line-array transition, level and aiming estimates.
- `cables.ts`: cable schedule and cable-kit calculations.
- `mixers.ts`: mixer schema, sanitisation, persistence and capability checks.
- `inventory.ts`: inventory model, sanitisation, allocation and availability assessment.
- `floorplan.ts`: 2D SVG drawing of the top-down placement plan.
- `data.ts`: equipment and event catalogue.
- `types.ts`: shared contracts.

### Presentation

`App.tsx` provides the React root and mounts the retained planner surface. `VenueScene.tsx` owns the WebGL renderer, camera, OrbitControls, scene graph and Three.js resource lifecycle. It subscribes to typed browser custom events emitted by the planner controller.

### Compatibility surface (`src/legacy`)

`legacy.html` contains the guided Easy mode and the original specialist form used by Advanced mode. `app.ts` is a typed controller that reads either workflow, invokes the same domain functions, updates report tables and emits `soundplan:scene-update` and `soundplan:coverage` events. Easy mode translates a small set of familiar choices (event, venue size, indoor/outdoor, audience) into a starter `PlanInput`; it does not have a separate or less-tested calculation engine. The selected mode is remembered locally.

## Data flow

1. The user changes an Advanced input or applies the guided choices in Easy mode.
2. The controller validates the form and creates a `PlanInput`.
3. The domain engine returns a `PlanResult`.
4. The controller builds the cable schedule and updates report panels.
5. The controller emits the latest input and result to the Three.js scene.
6. The 3D scene rebuilds its renderable objects and updates the camera framing.
7. When a speaker is dragged, the scene emits its new floor position. The controller stores the override and reruns the engine, so delay estimates, the 2D plan and scene coverage are refreshed together.

## State and persistence

- Unsaved form fields are auto-recovered in browser `localStorage`.
- Named project snapshots are stored separately under `soundplan-projects-v1`.
- User-created mixer definitions are stored under `soundplan-mixers`.
- JSON exports are portable, version-tagged project snapshots.

A cloud repository is deliberately not included: local-first project storage avoids collecting personal data and avoids adding a backend that the current single-user workflow does not need.

## Extension points

- Migrate each legacy report panel into a dedicated React component.
- Add runtime validation (for example Zod) at JSON import boundaries before accepting more complex project schemas.
- Add IndexedDB when project libraries become large or binary assets are stored.
- Add a backend only for authenticated collaboration and cross-device sync.
- Add Playwright end-to-end tests for full browser workflows and WebGL interaction.


## Equipment inventory (2.2.0)

`src/domain/inventory.ts` normalizes user stock counts and composes an inventory-aware plan from the engine's unrestricted recommendation. The recommendation remains available for comparison; the physical result is limited to the selected model's stock. Paired mains, delays and line-array hangs are kept balanced where possible. A single top is represented as a centred mono main. Subwoofer quantities are capped and incomplete cardioid groups fall back to a conventional forward-facing cluster. Monitor cabinet stock is kept separate from monitor-mix aux sends.

Inventory state is stored separately in browser local storage for convenient reuse, and serialized into each named project snapshot and portable project JSON. The legacy application controller applies the same inventory-aware result to the 2D plan, Three.js scene, cable list and technical summaries.
