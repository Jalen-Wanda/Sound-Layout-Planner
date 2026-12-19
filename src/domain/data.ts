import type { SoundData } from './types';

// Generic example equipment values. Always confirm specifications against the manufacturer's manuals.
export const DATA: SoundData = {
    // sens: dB SPL at 1 W / 1 m. watts: continuous (RMS) rating. h: horizontal coverage, degrees.
    speakers: {
      p8:   { name: '8" passive top',   size: 8,  sens: 92, watts: 150, ohms: 8, h: 100, active: false },
      a8:   { name: '8" powered top',   size: 8,  sens: 92, watts: 250, ohms: 8, h: 100, active: true },
      p10:  { name: '10" passive top',  size: 10, sens: 94, watts: 250, ohms: 8, h: 90, active: false },
      a10:  { name: '10" powered top',  size: 10, sens: 94, watts: 400, ohms: 8, h: 90, active: true },
      p12:  { name: '12" passive top',  size: 12, sens: 97, watts: 350, ohms: 8, h: 90, active: false },
      a12:  { name: '12" powered top',  size: 12, sens: 97, watts: 500, ohms: 8, h: 90, active: true },
      p15:  { name: '15" passive top',  size: 15, sens: 99, watts: 500, ohms: 8, h: 60, active: false },
      a15:  { name: '15" powered top',  size: 15, sens: 99, watts: 700, ohms: 8, h: 60, active: true }
    },
    // Line array boxes. boxH: cabinet height (m). maxSplay: degrees between boxes. weight: kg.
    arrays: {
      la6:  { name: 'Compact 2 x 6.5" element', sens: 98,  watts: 250, ohms: 16, h: 100, boxH: 0.22, maxSplay: 10, weight: 14, active: false },
      la8:  { name: 'Medium 2 x 8" element',    sens: 100, watts: 450, ohms: 16, h: 90,  boxH: 0.27, maxSplay: 10, weight: 24, active: false },
      la10: { name: 'Large 2 x 10" element',    sens: 102, watts: 700, ohms: 16, h: 90,  boxH: 0.34, maxSplay: 8,  weight: 40, active: false },
      aa6:  { name: 'Powered compact 2 x 6.5" element', sens: 98, watts: 300, ohms: 16, h: 100, boxH: 0.23, maxSplay: 10, weight: 16, active: true },
      aa8:  { name: 'Powered 2 x 8" element',   sens: 100, watts: 500, ohms: 16, h: 90,  boxH: 0.28, maxSplay: 10, weight: 27, active: true },
      aa10: { name: 'Powered large 2 x 10" element', sens: 102, watts: 800, ohms: 16, h: 90, boxH: 0.35, maxSplay: 8, weight: 43, active: true }
    },
    subs: {
      s12: { name: '12" passive sub', size: 12, sens: 93, watts: 400, ohms: 8, active: false },
      a12: { name: '12" powered sub', size: 12, sens: 93, watts: 600, ohms: 8, active: true },
      s15: { name: '15" passive sub', size: 15, sens: 95, watts: 500, ohms: 8, active: false },
      a15: { name: '15" powered sub', size: 15, sens: 95, watts: 700, ohms: 8, active: true },
      s18: { name: '18" passive sub', size: 18, sens: 98, watts: 800, ohms: 8, active: false },
      a18: { name: '18" powered sub', size: 18, sens: 98, watts: 800, ohms: 8, active: true },
      s21: { name: '21" passive sub', size: 21, sens: 99, watts: 1200, ohms: 8, active: false },
      a21: { name: '21" powered sub', size: 21, sens: 99, watts: 1500, ohms: 8, active: true }
    },
    // w8 / w4: watts per channel into 8 and 4 ohms. gain: voltage gain in dB.
    amps: {
      small:  { name: '2 x 300 W amp',  w8: 300, w4: 500,  gain: 32 },
      medium: { name: '2 x 600 W amp',  w8: 600, w4: 950,  gain: 32 },
      large:  { name: '2 x 1000 W amp', w8: 1000, w4: 1600, gain: 35 }
    },
    // Example mixers. Users can add their own in the Mixer tab.
    // phantom: 'each' | 'global' | 'none'. eqBands: 3 = simple tone controls, 4+ = parametric.
    mixers: {
      m8:  { name: '8-channel analogue',  mics: 4,  lines: 4,  aux: 1,  matrix: 0, dca: 0, phantom: 'global', eqBands: 3,
             gate: false, comp: false, fx: 1, outDelay: false, outEq: false, scenes: false, remote: false, usb: false, stagebox: false, latency: 0 },
      m16: { name: '16-channel analogue', mics: 12, lines: 4,  aux: 4,  matrix: 0, dca: 0, phantom: 'global', eqBands: 3,
             gate: false, comp: false, fx: 1, outDelay: false, outEq: false, scenes: false, remote: false, usb: true,  stagebox: false, latency: 0 },
      d32: { name: '32-channel digital',  mics: 32, lines: 0,  aux: 16, matrix: 6, dca: 8, phantom: 'each',   eqBands: 4,
             gate: true,  comp: true,  fx: 8, outDelay: true,  outEq: true,  scenes: true,  remote: true,  usb: true,  stagebox: true,  latency: 1 }
    },
    // target: average level at the back (dBA). headroom: room for peaks (dB).
    events: {
      speech:  { name: 'Speech / conference', target: 75,  headroom: 10, subs: false,
                 inputs: ['lectern', 'handheld', 'laptop'] },
      worship: { name: 'Church / worship',    target: 85,  headroom: 10, subs: true,
                 inputs: ['lead', 'bvox', 'keys', 'acoustic', 'bass', 'kick', 'snare', 'overhead', 'laptop'] },
      band:    { name: 'Live band',           target: 92,  headroom: 10, subs: true,
                 inputs: ['lead', 'bvox', 'guitar', 'keys', 'bass', 'kick', 'snare', 'overhead'] },
      dj:      { name: 'DJ / party',          target: 95,  headroom: 8,  subs: true,
                 inputs: ['dj', 'handheld'] }
    },
    // Starting points only. Always finish by ear.
    // src: 'mic' | 'di' (instrument through a DI box) | 'stereo' (two line channels) | 'wireless'
    // comp: [ratio, attack ms, release ms]. gate: [attack ms, release ms].
    channels: {
      lectern:  { name: 'Lectern mic',          src: 'mic',      hpf: 120, phantom: true,  comp: [3,10,150], gate: null,     eq: 'Cut 2–3 dB around 300 Hz', tone: 'Low slightly down' },
      handheld: { name: 'Wireless handheld',    src: 'wireless', hpf: 100, phantom: false, comp: [3,10,150], gate: null,     eq: 'Small lift at 3–5 kHz if dull', tone: 'High slightly up if dull' },
      lead:     { name: 'Lead vocal',           src: 'mic',      hpf: 100, phantom: false, comp: [3,8,120],  gate: null,     eq: 'Cut 250–400 Hz if muddy', tone: 'Mid slightly down if muddy' },
      bvox:     { name: 'Backing vocal',        src: 'mic',      hpf: 120, phantom: false, comp: [3,10,150], gate: null,     eq: 'Sit slightly under the lead', tone: 'Low slightly down' },
      laptop:   { name: 'Laptop / playback',    src: 'stereo',   hpf: 30,  phantom: false, comp: null,       gate: null,     eq: 'Flat', tone: 'Flat' },
      dj:       { name: 'DJ mixer',             src: 'stereo',   hpf: 30,  phantom: false, comp: null,       gate: null,     eq: 'Flat', tone: 'Flat' },
      keys:     { name: 'Keyboard',             src: 'di',       hpf: 40,  phantom: false, comp: null,       gate: null,     eq: 'Cut lows if it masks the bass', tone: 'Low slightly down' },
      acoustic: { name: 'Acoustic guitar',      src: 'di',       hpf: 90,  phantom: true,  comp: [2,20,200], gate: null,     eq: 'Cut 150–250 Hz if boomy', tone: 'Low down if boomy' },
      guitar:   { name: 'Electric guitar amp',  src: 'mic',      hpf: 90,  phantom: false, comp: null,       gate: null,     eq: 'Cut 3 kHz if harsh', tone: 'Mid slightly down if harsh' },
      bass:     { name: 'Bass guitar',          src: 'di',       hpf: 35,  phantom: true,  comp: [4,25,150], gate: null,     eq: 'Shape 80 Hz and 800 Hz', tone: 'Adjust low to taste' },
      kick:     { name: 'Kick drum',            src: 'mic',      hpf: 30,  phantom: false, comp: [4,20,100], gate: [1,120],  eq: 'Cut 400 Hz, lift 3 kHz', tone: 'Mid down, high slightly up' },
      snare:    { name: 'Snare drum',           src: 'mic',      hpf: 100, phantom: false, comp: [3,10,120], gate: [1,150],  eq: 'Sweep to find and cut ringing', tone: 'Mid to taste' },
      tom:      { name: 'Tom',                  src: 'mic',      hpf: 60,  phantom: false, comp: null,       gate: [2,250],  eq: 'Cut 400–600 Hz', tone: 'Mid down' },
      overhead: { name: 'Overhead (condenser)', src: 'mic',      hpf: 250, phantom: true,  comp: null,       gate: null,     eq: 'Flat', tone: 'Low down' }
    },
    // Average absorption of the room's surfaces (0 = hard mirror, 1 = fully absorbent).
    surfaces: {
      hard:    { name: 'Hard (tile, glass, brick)',  alpha: 0.08 },
      mixed:   { name: 'Mixed (some curtains, seats)', alpha: 0.18 },
      damped:  { name: 'Damped (carpet, drapes, full seats)', alpha: 0.32 }
    }
  };

export default DATA;
