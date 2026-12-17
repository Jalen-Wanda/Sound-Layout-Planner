# Engineering notes and model assumptions

This document is intended to make the project's technical reasoning inspectable in a portfolio review. Formula implementations should be cross-checked against the source before being treated as design authority.

## Sound pressure level versus distance

The core point-source estimate uses the free-field inverse-distance relation:

\[
L_2 = L_1 - 20\log_{10}\left(\frac{r_2}{r_1}\right)
\]

Doubling the distance reduces the direct sound estimate by approximately 6.02 dB. This assumes ideal free-field propagation and does not model room reflections, air absorption, barriers, ground effects or loudspeaker directivity in full detail.

## Speed of sound and delay alignment

The speed-of-sound estimate is temperature dependent. The arrival time for a path of length \(d\) is estimated as:

\[
t = \frac{d}{c} \times 1000\text{ ms}
\]

For multiple zones, electronic delay offsets are chosen to align arrivals at a representative listening/aim point with a small intentional offset. In practice, measure the actual system with suitable audio analysis; processor latency, DSP filters, loudspeaker processing and exact geometry all matter.

## Line-array approximation

The line-array module estimates a transition between a near-field region with a shallower level falloff and a far-field inverse-distance region. It also produces cabinet splay/aim estimates. Real array prediction depends on cabinet-specific phase response, waveguide design, frequency, rigging geometry, inter-cabinet coupling, manufacturer data and environment. The current model is a planning approximation, not a substitute for manufacturer prediction software.

## Cable loss

Cable estimates depend on run length, conductor cross-section, load impedance and copper resistance assumptions. Check real cable construction, connector condition, amplifier stability, installation practice and applicable electrical standards. Signal cable and mains cabling must be treated as separate systems.

## 3D coverage visualisation

The Three.js coverage sectors are explanatory visual overlays derived from each loudspeaker's nominal horizontal coverage angle and aim point. They are not acoustic ray tracing, SPL prediction or a calibrated coverage map. Their purpose is to make proposed placements legible and interactive.

## Validation strategy

- Unit tests cover core domain calculations and invariants.
- Strict TypeScript types make domain inputs and outputs explicit.
- Import sanitisation clamps and whitelists custom mixer data.
- Browser workflows should additionally be checked with real equipment data, measurement software and experienced system technicians.


## Inventory-aware deployment assumptions

The planner separates recommended quantities from physical quantities available for a deployment. When inventory limits are enabled, only available tops, balanced line-array hangs and subwoofers are allocated to the physical 2D/3D layouts. A single top may be used as a centred mono main; partial left/right delay rows and unbalanced line-array hangs are not displayed as complete stereo deployments. If available subwoofer stock cannot form a requested cardioid group, the engine falls back to a forward-facing cluster and warns the user.

Monitor mixes are auxiliary outputs; monitor cabinets are physical loudspeakers. The default physical requirement is one cabinet per requested monitor mix, with an Advanced-mode field to change the cabinet count. Additional cabinets can share an available aux mix. This is a simple deployment assumption; actual stage-monitor patching depends on the performers, splitters, active/passive design, monitor controller and console routing. Amplifier availability is checked against the recalculated passive-speaker load and the allocated amp count is represented by a simplified equipment rack in the 3D scene. Mixer availability controls whether the FOH console is shown. These are planning cues rather than detailed rack elevations or model-specific compatibility checks.
