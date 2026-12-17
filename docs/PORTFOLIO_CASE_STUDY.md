# Portfolio case study: SoundPlan

## Project summary

SoundPlan is a web application for early-stage live sound system planning. It turns venue and equipment inputs into a structured PA proposal: speaker locations, approximate level and coverage, delay zones, line-array settings, mixer capability checks, cable schedules and power estimates.

## Problem

A small event or venue team often has to collect the same planning information in different places: room dimensions, audience size, available loudspeakers, mixer I/O, cable inventory and delay settings. SoundPlan brings these concerns into one workflow and gives the user a visual model alongside the technical report.

## Engineering decisions

1. **Keep the calculation domain independent.** Acoustic calculations and equipment data are TypeScript modules that can be tested without rendering a page or creating a WebGL context.
2. **Use React for new UI and lifecycle management.** The React shell mounts the interactive venue scene and provides a clear path for migrating older report panels into components.
3. **Use Three.js for spatial communication.** The user can orbit and zoom around an open-top venue model, inspect the room layout and toggle the nominal coverage overlays.
4. **Migrate incrementally.** Existing specialist forms, mixer tooling and tabular reports remain in a typed compatibility surface while the core calculation code and new visual feature use the modern stack.
5. **Support different experience levels.** Easy mode guides new users through familiar event and venue choices, while Advanced mode exposes the detailed engineering inputs. Both modes feed the same domain engine, avoiding divergent calculation behaviour.
6. **Use motion to clarify interaction.** The 3D scene animates gently, controls respond to hover/focus, and view/mode changes use short transitions. The interface also respects `prefers-reduced-motion`.
7. **Keep user data local-first.** Named project snapshots can be saved in the browser and exported as JSON. Cloud accounts are not introduced before there is a real collaboration or sync requirement.

## Demonstrated skills

- Domain modelling and TypeScript contracts.
- Numerical calculations and unit-aware engineering estimates.
- React component lifecycle and integration with an imperative WebGL renderer.
- Three-dimensional transforms, camera controls, raycasting, pointer capture, geometry and materials.
- Interactive speaker repositioning with engine recalculation and project persistence.
- Browser persistence, JSON interchange and graceful fallbacks.
- Unit tests, linting, formatting and continuous integration.

## Verification

The domain regression suite currently contains 15 checks. It covers inverse-square distance falloff, delay alignment, event presets, powered speakers, mixer capability warnings, cable schedule consistency, custom mixer sanitisation, line-array falloff and splay constraints, manual speaker override recalculation, and repeatable timing/room-mode estimates.

## Limitations to state honestly in a portfolio interview

- The 3D coverage wedges are a visual guide, not an SPL prediction engine.
- The acoustic domain uses simplified models and needs measurement-based verification for real deployments.
- The main planner markup remains in a compatibility layer; the migration to React is intentionally incremental.
- Project persistence is local to the browser. There is no multi-user backend or cloud sync.
- PDF export is handled by the browser print dialog rather than a server-side document service.

## Next technical milestones

- Convert the remaining tab panels to typed React components and add component-level tests.
- Add Playwright end-to-end tests for input, project import/export and 3D controls.
- Introduce schema-based validation for versioned project files.
- Add a true manufacturer-backed prediction workflow only with licensed/verified loudspeaker data.
- Add a secure backend only if collaboration and cloud sync become product requirements.


### Inventory-aware system planning

Added a typed inventory model that records stock by equipment model, compares it with the calculated recommendation, allocates only available units, reports shortages/surplus, and persists stock with projects. Inventory-limited quantities feed into line-array balance, subwoofer arrangement, amplifier/power estimates, cable planning and the visual venue. Tests cover normalization, mono fallback, balanced arrays, cardioid fallback, monitor mix/cabinet separation and unrestricted mode.
