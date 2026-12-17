# SoundPlan 2.2.0 — Equipment inventory

- Added a My equipment workspace with quantities per speaker, line-array, subwoofer, amplifier and mixer model, plus stage-monitor cabinet stock.
- Added an opt-in inventory limit that allocates only available selected-model stock and reports shortages/surplus against the unrestricted recommendation.
- Kept stereo mains, delay rows and line-array hangs balanced; a single top can be allocated as a centred mono main.
- Limited subwoofer deployments to available stock and added a safe conventional-layout fallback if stock cannot make a complete cardioid group.
- Added physical monitor-cabinet quantities separately from mixer aux/monitor mixes, with a default of one cabinet per mix and an Advanced-mode quantity override.
- Displayed allocated monitor cabinets in the Three.js venue and 2D floor plan; cable planning follows physical cabinet count and maps extra cabinets to existing aux mixes.
- Saved inventory in browser storage and each named project / JSON export.
- Added Vitest regression tests for inventory normalization and allocation edge cases.
