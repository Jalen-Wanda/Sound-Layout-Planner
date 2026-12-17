import { DATA } from '../domain/data';
import { Engine } from '../domain/engine';
import { FloorPlan } from '../domain/floorplan';
import { build as buildCables } from '../domain/cables';
import {
  MIXER_WIZARD_STEPS,
  loadMixers,
  storeMixers,
  cleanMixer,
  mixerCapabilities,
  escapeHtml,
} from '../domain/mixers';
import type { Mixer } from '../domain/types';
import type { PlanInput } from '../domain/types';
import { applyInventory, emptyInventory, normalizeInventory } from '../domain/inventory';
import type { EquipmentInventory, InventoryAwarePlan } from '../domain/inventory';

interface ProjectSnapshot {
  id: string;
  name: string;
  savedAt: string;
  state: Record<string, string | boolean>;
  mixers: Record<string, Mixer>;
  speakerOverrides: Record<string, { x: number; y: number }>;
  inventory?: EquipmentInventory;
}

interface DomElement extends HTMLElement {
  value: string;
  checked: boolean;
  type: string;
  min: string;
  max: string;
  labels: NodeListOf<HTMLLabelElement> | null;
  open: boolean;
  select(): void;
  checkValidity(): boolean;
  disabled: boolean;
}

const Mixers = {
  STEPS: MIXER_WIZARD_STEPS,
  load: loadMixers,
  store: storeMixers,
  clean: cleanMixer,
  capabilities: mixerCapabilities,
  esc: escapeHtml,
};
const Cables = { build: buildCables };

export function bootPlanner(): void {
  const $ = (id: string): DomElement => {
    const element = document.getElementById(id);
    if (!element) throw new Error(`SoundPlan is missing required element #${id}`);
    return element as DomElement;
  };
  const esc = Mixers.esc;
  const KEY = 'soundplan-v2';
  const builtin = { ...DATA.mixers };
  let custom: Record<string, Mixer> = {};
  let speakerOverrides: Record<string, { x: number; y: number }> = {};
  for (const [k, v] of Object.entries(Mixers.load())) { const m = Mixers.clean(v); if (m && k.startsWith('u')) custom[k] = m; }

  const selects: Record<string, string> = { event: 'events', surface: 'surfaces', speakerKey: 'speakers', subKey: 'subs', ampKey: 'amps', mixerKey: 'mixers' };
  const defaults: Record<string, string> = { event: 'band', surface: 'mixed', speakerKey: 'p12', subKey: 's18', ampKey: 'medium', mixerKey: 'm16' };
  const gearFields = ['sens', 'watts', 'ohms', 'h'] as const;
  const arrayFields = ['sens', 'watts', 'ohms', 'h', 'boxH', 'maxSplay', 'weight'] as const;
  const options = (obj: Record<string, { name: string }>) => Object.entries(obj).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join('');
  const allMixers = (): Record<string, Mixer> => ({ ...builtin, ...custom });
  const dataCollection = (key: string): Record<string, { name: string }> =>
    (DATA as unknown as Record<string, Record<string, { name: string }>>)[key];

  const INVENTORY_KEY = 'soundplan-equipment-inventory-v1';
  let inventoryState = emptyInventory(DATA, allMixers());
  try {
    inventoryState = normalizeInventory(JSON.parse(localStorage.getItem(INVENTORY_KEY) ?? 'null'), DATA, allMixers());
  } catch { /* Invalid or unavailable saved inventory starts empty. */ }

  const inventoryGroups = [
    { key: 'speakers' as const, title: 'Top speakers', note: 'Point-source cabinets used as mains, delays and fills.', items: DATA.speakers },
    { key: 'arrays' as const, title: 'Line-array boxes', note: 'Total physical box count across both hangs.', items: DATA.arrays },
    { key: 'subs' as const, title: 'Subwoofers', note: 'Physical low-frequency cabinets.', items: DATA.subs },
    { key: 'amps' as const, title: 'Amplifiers', note: 'Amplifier units available for passive systems.', items: DATA.amps },
    { key: 'mixers' as const, title: 'Mixing consoles', note: 'Include any custom mixers you have added.', items: allMixers() },
  ];
  const renderInventoryEditor = () => {
    const groups = inventoryGroups.map((group) => {
      const items = group.key === 'mixers' ? allMixers() : group.items;
      const rows = Object.entries(items).map(([key, item]) => {
        const count = inventoryState[group.key][key] ?? 0;
        return `<label class="inventory-item"><span><b>${esc(item.name)}</b><small>Available units</small></span><input type="number" min="0" max="500" step="1" inputmode="numeric" aria-label="${esc(item.name)} available units" data-inventory-group="${group.key}" data-inventory-key="${esc(key)}" value="${count}"></label>`;
      }).join('');
      return `<section class="inventory-card"><div class="inventory-card-heading"><div><h3>${group.title}</h3><p>${group.note}</p></div><span>${Object.keys(items).length} models</span></div><div class="inventory-item-list">${rows}</div></section>`;
    }).join('');
    $('inventoryEditor').innerHTML = `${groups}<section class="inventory-card inventory-monitor-card"><div class="inventory-card-heading"><div><h3>Stage monitors</h3><p>Wedge or powered monitor cabinets available for performers.</p></div><span class="inventory-unit-icon">◎</span></div><label class="inventory-item"><span><b>Monitor cabinets</b><small>Available units</small></span><input id="inventoryMonitors" type="number" min="0" max="500" step="1" inputmode="numeric" aria-label="Stage monitor cabinets available" value="${inventoryState.monitors}"></label></section>`;
  };
  const readInventoryFromUi = (): EquipmentInventory => {
    const current = normalizeInventory(inventoryState, DATA, allMixers());
    document.querySelectorAll<HTMLInputElement>('[data-inventory-group][data-inventory-key]').forEach((field) => {
      const group = field.dataset.inventoryGroup as keyof Pick<EquipmentInventory, 'speakers' | 'arrays' | 'subs' | 'amps' | 'mixers'>;
      const key = field.dataset.inventoryKey;
      if (key && current[group]) current[group][key] = Math.max(0, Math.min(500, Math.floor(Number(field.value) || 0)));
    });
    const monitorField = document.getElementById('inventoryMonitors') as HTMLInputElement | null;
    current.monitors = Math.max(0, Math.min(500, Math.floor(Number(monitorField?.value) || 0)));
    current.enabled = $('useInventory').checked;
    inventoryState = current;
    return current;
  };
  const storeInventory = () => {
    inventoryState = readInventoryFromUi();
    try { localStorage.setItem(INVENTORY_KEY, JSON.stringify(inventoryState)); } catch { /* Project export remains available if local storage is full. */ }
  };
  const restoreInventory = (value: unknown) => {
    inventoryState = normalizeInventory(value, DATA, allMixers());
    $('useInventory').checked = inventoryState.enabled;
    renderInventoryEditor();
    try { localStorage.setItem(INVENTORY_KEY, JSON.stringify(inventoryState)); } catch { /* Storage is optional. */ }
  };
  renderInventoryEditor();
  $('useInventory').checked = inventoryState.enabled;

  for (const [id, group] of Object.entries(selects)) {
    $(id).innerHTML = options(id === 'mixerKey' ? allMixers() : dataCollection(group));
    $(id).value = defaults[id];
  }
  const fillGear = () => gearFields.forEach(f => { $(f).value = String(DATA.speakers[$('speakerKey').value]![f]); });

  $('arrayKey').innerHTML = options(DATA.arrays);
  $('arrayKey').value = 'la8';
  const fillArray = () => arrayFields.forEach(f => { $('a_' + f).value = String(DATA.arrays[$('arrayKey').value]![f]); });

  // Input list: one number box per source type.
  $('counts').innerHTML = Object.entries(DATA.channels).map(([k, c]) => `<label>${c.name}<input id="n_${k}" type="number" min="0" max="24" value="0"></label>`).join('');
  function presetInputs() {
    const ev = DATA.events[$('event').value]!;
    Object.keys(DATA.channels).forEach(k => { $('n_' + k).value = String(ev.inputs.includes(k) ? 1 : 0); });
    $('monitors').value = String(({ speech: 0, worship: 4, band: 4, dj: 1 } as Record<string, number>)[$('event').value] ?? 2);
    $('monitorCabinets').value = $('monitors').value;
    $('backline').value = String(({ worship: 3, band: 3 } as Record<string, number>)[$('event').value] ?? 0);
  }
  fillGear(); fillArray(); presetInputs();

  function save() {
    const state: Record<string, string | boolean> = {};
    document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('#form input, #form select, #bpm').forEach(el => state[el.id] = el.type === 'checkbox' ? (el as HTMLInputElement).checked : el.value);
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      localStorage.setItem('soundplan-speaker-overrides-v1', JSON.stringify(speakerOverrides));
      storeInventory();
    } catch { /* Browser storage or pasted data can be unavailable or invalid. */ }
  }
  function restore() {
    try {
      const state = (JSON.parse(localStorage.getItem(KEY) ?? '{}') || {}) as Record<string, string | boolean>;
      for (const [id, v] of Object.entries(state)) {
        const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
        if (el) el instanceof HTMLInputElement && el.type === 'checkbox' ? el.checked = Boolean(v) : el.value = String(v);
      }
      if (!Object.prototype.hasOwnProperty.call(state, 'monitorCabinets')) {
        $('monitorCabinets').value = $('monitors').value;
      }
      if (!allMixers()[$('mixerKey').value]) $('mixerKey').value = defaults.mixerKey;
      const rawOverrides: unknown = JSON.parse(localStorage.getItem('soundplan-speaker-overrides-v1') ?? '{}');
      if (rawOverrides && typeof rawOverrides === 'object') {
        speakerOverrides = {};
        Object.entries(rawOverrides as Record<string, unknown>).forEach(([id, value]) => {
          if (!value || typeof value !== 'object') return;
          const point = value as { x?: unknown; y?: unknown };
          if (typeof point.x === 'number' && Number.isFinite(point.x) && typeof point.y === 'number' && Number.isFinite(point.y)) speakerOverrides[id] = { x: point.x, y: point.y };
        });
      }
    } catch { /* Browser storage or pasted data can be unavailable or invalid. */ }
  }

  // Named project snapshots complement the automatic form-state recovery above.
  const PROJECTS_KEY = 'soundplan-projects-v1';
  const collectProjectState = (): Record<string, string | boolean> => {
    const state: Record<string, string | boolean> = {};
    document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('#form input, #form select, #bpm').forEach(el => {
      state[el.id] = el instanceof HTMLInputElement && el.type === 'checkbox' ? el.checked : el.value;
    });
    return state;
  };
  const readProjects = (): Record<string, ProjectSnapshot> => {
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(PROJECTS_KEY) ?? '{}');
      if (!parsed || typeof parsed !== 'object') return {};
      return parsed as Record<string, ProjectSnapshot>;
    } catch { return {}; }
  };
  const setProjectStatus = (message: string) => { $('projectStatus').textContent = message; };
  const refreshProjectList = () => {
    const select = document.getElementById('savedProjects') as HTMLSelectElement;
    const selected = select.value;
    select.innerHTML = '<option value="">Saved projects</option>';
    Object.values(readProjects()).sort((a, b) => b.savedAt.localeCompare(a.savedAt)).forEach(project => {
      const option = document.createElement('option');
      option.value = project.id;
      option.textContent = project.name;
      select.appendChild(option);
    });
    if ([...select.options].some(option => option.value === selected)) select.value = selected;
  };
  const saveProjectSnapshot = () => {
    const name = ($('projectName').value || 'Untitled PA plan').trim().slice(0, 60);
    const snapshot: ProjectSnapshot = {
      id: `sp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      savedAt: new Date().toISOString(),
      state: collectProjectState(),
      mixers: custom,
      speakerOverrides,
      inventory: readInventoryFromUi(),
    };
    const projects = readProjects();
    projects[snapshot.id] = snapshot;
    try {
      localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
      refreshProjectList();
      (document.getElementById('savedProjects') as HTMLSelectElement).value = snapshot.id;
      setProjectStatus(`“${name}” saved on this device.`);
    } catch { setProjectStatus('Browser storage is full or unavailable. Export the project JSON instead.'); }
  };
  const applyProjectSnapshot = (snapshot: ProjectSnapshot) => {
    const fields = document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('#form input, #form select, #bpm');
    const known = new Map(Array.from(fields).map(field => [field.id, field]));
    Object.entries(snapshot.state).forEach(([id, value]) => {
      const field = known.get(id);
      if (!field) return;
      if (field instanceof HTMLInputElement && field.type === 'checkbox') field.checked = value === true;
      else field.value = String(value);
    });
    if (!Object.prototype.hasOwnProperty.call(snapshot.state, 'monitorCabinets')) {
      $('monitorCabinets').value = $('monitors').value;
    }
    speakerOverrides = {};
    if (snapshot.speakerOverrides && typeof snapshot.speakerOverrides === 'object') {
      Object.entries(snapshot.speakerOverrides).forEach(([id, value]) => {
        if (Number.isFinite(value?.x) && Number.isFinite(value?.y)) speakerOverrides[id] = { x: value.x, y: value.y };
      });
    }
    localStorage.setItem('soundplan-speaker-overrides-v1', JSON.stringify(speakerOverrides));
    if (snapshot.mixers && typeof snapshot.mixers === 'object') {
      custom = {};
      Object.entries(snapshot.mixers).forEach(([key, value]) => {
        const cleaned = Mixers.clean(value);
        if (key.startsWith('u') && cleaned) custom[key] = cleaned;
      });
      Mixers.store(custom);
      $('mixerKey').innerHTML = options(allMixers());
      if (!allMixers()[$('mixerKey').value]) $('mixerKey').value = defaults.mixerKey;
    }
    if (snapshot.inventory) restoreInventory(snapshot.inventory);
    else {
      inventoryState = normalizeInventory(inventoryState, DATA, allMixers());
      renderInventoryEditor();
      $('useInventory').checked = inventoryState.enabled;
    }
    $('projectName').value = snapshot.name;
    update();
    setProjectStatus(`“${snapshot.name}” loaded.`);
  };
  const downloadJson = (snapshot: ProjectSnapshot) => {
    const blob = new Blob([JSON.stringify({ format: 'soundplan-project', version: 1, ...snapshot }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${snapshot.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'soundplan-project'}.json`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  };
  const exportCurrentProject = () => {
    downloadJson({ id: `export-${Date.now()}`, name: ($('projectName').value || 'SoundPlan project').trim(), savedAt: new Date().toISOString(), state: collectProjectState(), mixers: custom, speakerOverrides, inventory: readInventoryFromUi() });
    setProjectStatus('Project JSON exported. Keep it with your project files.');
  };
  const importProjectFile = async (file: File) => {
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== 'object') throw new Error('not an object');
      const candidate = parsed as Partial<ProjectSnapshot> & { format?: string };
      if (candidate.format !== 'soundplan-project' || !candidate.state || typeof candidate.state !== 'object') throw new Error('unsupported format');
      const snapshot: ProjectSnapshot = {
        id: `import-${Date.now()}`,
        name: String(candidate.name || 'Imported PA plan').slice(0, 60),
        savedAt: new Date().toISOString(),
        state: candidate.state as Record<string, string | boolean>,
        mixers: candidate.mixers && typeof candidate.mixers === 'object' ? candidate.mixers : {},
        speakerOverrides: candidate.speakerOverrides && typeof candidate.speakerOverrides === 'object' ? candidate.speakerOverrides : {},
        inventory: candidate.inventory && typeof candidate.inventory === 'object' ? candidate.inventory : undefined,
      };
      applyProjectSnapshot(snapshot);
      setProjectStatus('Project imported. Save it to add it to this device’s project list.');
    } catch { setProjectStatus('That file is not a valid SoundPlan project JSON.'); }
  };

  $('saveProject').addEventListener('click', saveProjectSnapshot);
  $('resetSpeakers').addEventListener('click', () => {
    speakerOverrides = {};
    update();
    setProjectStatus('Speaker positions restored to the calculated layout.');
  });
  $('loadProject').addEventListener('click', () => {
    const selected = (document.getElementById('savedProjects') as HTMLSelectElement).value;
    const snapshot = readProjects()[selected];
    if (snapshot) applyProjectSnapshot(snapshot); else setProjectStatus('Choose a saved project first.');
  });
  $('deleteProject').addEventListener('click', () => {
    const select = document.getElementById('savedProjects') as HTMLSelectElement;
    const selected = select.value;
    if (!selected) return setProjectStatus('Choose a saved project to delete.');
    const projects = readProjects();
    delete projects[selected];
    localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
    refreshProjectList();
    setProjectStatus('Saved project deleted from this device.');
  });
  $('exportProject').addEventListener('click', exportCurrentProject);
  $('importProject').addEventListener('click', () => (document.getElementById('projectFile') as HTMLInputElement).click());
  $('projectFile').addEventListener('change', event => {
    const file = (event.currentTarget as HTMLInputElement).files?.[0];
    if (file) void importProjectFile(file);
    (event.currentTarget as HTMLInputElement).value = '';
  });
  $('printProject').addEventListener('click', () => window.print());
  refreshProjectList();

  const list = (id: string, items: string[]) => $(id).innerHTML = items.map(t => `<li>${t}</li>`).join('');
  const rows = (id: string, data: Array<Array<string | number>>) => $(id).innerHTML = data.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('');
  let cableText = '';

  const renderInventorySummary = (assessment: InventoryAwarePlan['inventory']) => {
    $('inventoryStateBadge').textContent = assessment.enabled ? (assessment.warnings.length ? 'Shortage found' : 'Inventory applied') : 'Not applied';
    $('inventoryStateBadge').className = `inventory-state-badge ${assessment.enabled ? (assessment.warnings.length ? 'is-short' : 'is-ready') : ''}`;
    $('inventorySummaryNote').textContent = assessment.enabled
      ? assessment.warnings.length
        ? 'Your 2D and 3D layouts are limited to available gear. Resolve the shortages below or adjust the equipment selection.'
        : 'Your listed inventory covers the current equipment plan. Surplus quantities remain unallocated.'
      : 'Inventory limits are off. The venue shows the full recommendation; enter stock quantities and enable limits to see what you can actually deploy.';
    $('inventorySummary').innerHTML = assessment.metrics.map((metric) => {
      const detail = assessment.enabled
        ? `${metric.available} available · ${metric.shortage ? `${metric.shortage} short` : `${metric.surplus} spare`}`
        : `${metric.available} in inventory · limits off`;
      const amount = assessment.enabled ? `${metric.allocated} / ${metric.recommended}` : `${metric.recommended}`;
      const status = assessment.enabled && metric.shortage ? 'is-short' : assessment.enabled ? 'is-ready' : '';
      return `<article class="inventory-metric ${status}"><span>${esc(metric.label)}</span><strong>${amount}</strong><small>${esc(metric.model)} · ${detail}</small></article>`;
    }).join('');
  };

  function update() {
    const outdoor = $('outdoor').value === 'yes';
    const isArray = $('mains').value === 'array';
    $('arrayFields').hidden = $('arrayTab').hidden = !isArray;
    $('topsLabel').firstChild!.textContent = isArray ? 'Delay and fill speakers' : 'Top speakers';
    if (!isArray && $('arrayTab').getAttribute('aria-selected') === 'true') show('plan');
    $('surfaceRow').hidden = $('heightRow').hidden = $('modesBox').hidden = outdoor;
    const invalid = Array.from(document.querySelectorAll<HTMLInputElement>('#form input[type=number]')).find(el => !el.closest('[hidden]') && !el.checkValidity());
    $('error').hidden = !invalid;
    $('results').hidden = !!invalid;
    if (invalid) {
      $('error').textContent = `${invalid.labels?.[0]?.textContent?.trim() ?? invalid.id}: enter a value from ${invalid.min} to ${invalid.max}.`;
      return;
    }
    const num = (id: string): number => Number($(id).value);
    const speaker = { ...DATA.speakers[$('speakerKey').value]! };
    gearFields.forEach(f => speaker[f] = num(f));
    const mixer = allMixers()[$('mixerKey').value]!;
    const counts: Record<string, number> = {};
    Object.keys(DATA.channels).forEach(key => { const count = Math.floor(num('n_' + key)); if (count > 0) counts[key] = count; });
    let array: PlanInput['array'] = null;
    if (isArray) {
      const box = { ...DATA.arrays[$('arrayKey').value]! };
      arrayFields.forEach(f => box[f] = num('a_' + f));
      array = { box, n: Math.floor(num('boxes')), top: num('hang'), perChannel: Math.floor(num('perChannel')) };
    }
    const input: PlanInput = {
      array, speakerOverrides,
      width: num('width'), depth: num('depth'), height: num('height'), temp: num('temp'), audience: num('audience'),
      outdoor, seated: $('seated').checked, cardioid: $('cardioid').checked,
      backline: num('backline'), monitors: Math.floor(num('monitors')),
      monitorCabinets: Math.floor(num('monitorCabinets')), counts,
      event: $('event').value, surface: $('surface').value,
      speaker, sub: DATA.subs[$('subKey').value]!, amp: DATA.amps[$('ampKey').value]!, mixer
    };
    const recommendedPlan = Engine.plan(input, DATA);
    const appliedInventory = applyInventory(
      input,
      recommendedPlan,
      readInventoryFromUi(),
      {
        speaker: $('speakerKey').value,
        array: $('arrayKey').value,
        sub: $('subKey').value,
        amp: $('ampKey').value,
        mixer: $('mixerKey').value,
      },
      DATA,
    );
    const sceneInput = appliedInventory.input;
    const r = appliedInventory.result;
    const cab = Cables.build(sceneInput, r);
    FloorPlan.draw($('plan') as unknown as SVGSVGElement, input, r);
    window.dispatchEvent(new CustomEvent('soundplan:scene-update', { detail: { input: sceneInput, result: r } }));
    renderInventorySummary(r.inventory);
    $('venueDimensions').textContent = `${input.width} × ${input.depth} m`;
    $('sceneSpeakerCount').textContent = String(r.speakers.length + r.monitorCabinets);
    $('sceneAudience').textContent = input.audience.toLocaleString();
    $('sceneCaption').textContent = $('plan3d').hidden ? 'TOP-DOWN · TO-SCALE PLACEMENT' : (input.outdoor ? 'ISOMETRIC · OPEN-AIR PLACEMENT' : 'ISOMETRIC · INDOOR PLACEMENT');

    const tops = r.speakers.filter(s => s.type !== 'sub' && !s.array).length;
    const easySpeakerText = isArray
      ? `${r.allocatedArrayBoxesPerSide * 2} line-array boxes allocated (${r.recommendations.arrayBoxesTotal} recommended)`
      : `${tops} top speaker${tops === 1 ? '' : 's'} allocated${r.speakers.some(s => s.type === 'delay') ? ' plus delay coverage' : ''}`;
    $('easySpeakerSummary').textContent = easySpeakerText;
    $('easySubSummary').textContent = r.subCount
      ? `${r.subCount} subwoofer${r.subCount === 1 ? '' : 's'} allocated${r.inventory.enabled ? ` · ${r.recommendations.subwoofers} recommended` : ''}`
      : (r.recommendations.subwoofers ? 'No subwoofers allocated from inventory' : 'No subwoofers needed for this event');
    $('easyMonitorSummary').textContent = `${r.monitorCabinets} monitor cabinet${r.monitorCabinets === 1 ? '' : 's'} allocated` + (r.inventory.enabled ? ` · ${r.recommendations.monitorCabinets} planned` : '');
    $('easyNextSummary').textContent = r.warnings.some(w => w.level === 'bad') ? 'Review the items to fix' : 'Ready for a sound check';
    const easyWarningRows = r.warnings.length
      ? r.warnings.map(w => `<li><b>${w.level === 'bad' ? 'Fix' : w.level === 'warn' ? 'Check' : 'Note'}:</b> ${esc(w.text)}</li>`)
      : ['<li>No automatic planning issues were found. Still complete a real sound check before the event.</li>'];
    $('easyWarnings').innerHTML = easyWarningRows.join('');
    const summaryRows: Array<[string | number, string]> = [
      ...(isArray ? [[r.allocatedArrayBoxesPerSide * 2, r.inventory.enabled ? `array boxes allocated (${r.recommendations.arrayBoxesTotal} recommended)` : 'array boxes'] as [string | number, string]] : []),
      [tops, isArray ? 'delays and fills' : 'top speakers'],
      [r.subCount, 'subs'],
      [r.monitorCabinets, 'monitor cabinets'],
      [r.amps, 'amplifiers'],
      [r.channelsUsed, 'input channels'],
      [cab.list.length, 'cables'],
      [r.backLevel + ' dB', r.inventory.enabled && r.inventory.warnings.length ? `model estimate · inventory shortages present (need ${r.peak})` : `peak available at back (need ${r.peak})`],
    ];
    $('summary').innerHTML = summaryRows.map(([value, label]) => `<div><b>${value}</b><span>${label}</span></div>`).join('');
    const inventoryInlineStatus = $('inventoryInlineStatus');
    inventoryInlineStatus.hidden = !r.inventory.enabled;
    inventoryInlineStatus.className = `inventory-inline-status ${r.inventory.warnings.length ? 'is-short' : 'is-ready'}`;
    inventoryInlineStatus.innerHTML = r.inventory.warnings.length
      ? `<span><b>Inventory limits applied.</b> ${r.inventory.warnings.length} equipment shortage(s) need attention. The scene shows allocated stock only.</span><button type="button" id="openInventoryFromPlan">Review equipment ↗</button>`
      : `<span><b>Inventory applied.</b> All selected equipment quantities cover this plan. The scene shows allocated stock.</span><button type="button" id="openInventoryFromPlan">View equipment ↗</button>`;
    const inventoryPlanButton = document.getElementById('openInventoryFromPlan');
    inventoryPlanButton?.addEventListener('click', () => show('inventory'));

    list('warnings', r.warnings.length ? r.warnings.map(x => `<span class="tag ${x.level}">${{ bad: 'Fix', warn: 'Check', info: 'Note' }[x.level]}</span> ${x.text}`) : ['No problems found with these figures.']);

    const arrayPlacement = r.speakers.find(s => s.array);
    const mainPlacement = r.speakers.find(s => s.type === 'main');
    const place = [
      ...(isArray ? [
        `Arrays: ${r.allocatedArrayBoxesPerSide > 0 ? 'one each side' : 'not allocated from inventory'}, positioned about ${arrayPlacement?.x ?? input.width / 2} m from the centre line. Top of each available array at ${r.array!.top} m.`,
        `Set the top box ${r.array!.flat}° below horizontal. Box by box angles are in the Line array tab.`
      ] : [
        `Mains: ${r.speakers.some(s => s.type === 'main') ? 'on stands or poles' : 'no main speaker is allocated'} at about ${r.mainHeight} m; the available main position is ${mainPlacement?.x ?? 'not available'} m across the venue.`,
        `Turn each main in toward the audience and tilt it down about ${Math.max(0, r.tilt)}°.`
      ]),
      `Monitor cabinets: ${r.monitorCabinets} physical wedge(s) allocated across ${r.monitors} monitor mix(es).`,
      `Mix position: ${r.mix.y} m back on the centre line.`
    ];
    if (r.rows) place.push('Delay speakers: turn them down until they only fill in, so the sound still seems to come from the stage.');
    if (r.subCount) place.push(r.cardioid
      ? 'Subs: cardioid layout at the front centre. Rear cabinets (SR) sit 1 m behind, facing the stage, with polarity inverted and the delay shown in Timing.'
      : 'Subs: together on the floor at the front centre. Splitting them left and right leaves bass gaps.');
    if (r.room) place.push(`Room: reverb about ${r.room.rt60} s. Beyond about ${r.room.critical} m from a speaker you hear more room than speaker.`);
    list('placement', place);

    if (isArray) {
      const a = r.array!;
      FloorPlan.side($('side') as unknown as SVGSVGElement, input, r);
      list('arrayFacts', [
        `Array length ${a.length} m. Each side weighs about ${a.weight} kg including an allowance of 25 kg for the frame.`,
        `Line behaviour (about 3 dB drop per doubling of distance) lasts to roughly ${a.transition} m at 2 kHz, then about 6 dB.`,
        `Coverage is designed from ${a.near} m to ${a.far} m.`,
        a.suggest ? `To reach the back without delay speakers, use at least ${a.suggest} of these boxes per side.` : 'Even 16 of these boxes per side would not reach the back at this level, so keep the delay speakers.'
      ]);
      rows('splays', a.boxes.map(b => [b.no, `${b.angle}°`, b.splay === null ? 'bottom box' : `${b.splay}°`, b.hits <= input.depth ? `${b.hits.toFixed(1)} m` : 'past the back', `${(Math.ceil(b.no / a.perCh))}`]));
      rows('levels', a.levels.map(l => [`${l.x} m`, `${l.db} dB`]));
    }

    // Timing
    rows('delays', r.zones.map(z => [z.name, z.ids.join(', '), `<b>${z.delayMs.toFixed(2)} ms</b>`, `${z.metres} m`, z.invert ? 'Invert' : 'Normal']));
    const path = mixer.latency + (!mixer.outDelay && r.needsDelay ? 2 : 0);
    list('latency', [
      `Speed of sound at ${input.temp} °C: ${Engine.speedOfSound(input.temp).toFixed(1)} m/s. Recheck delays if the temperature changes a lot.`,
      `Electronic latency is about ${path.toFixed(1)} ms (mixer ${mixer.latency} ms${path > mixer.latency ? ', processor about 2 ms' : ''}). It applies to all outputs equally, so it does not change the delays above.`,
      `Keep in-ear monitor latency under about 5 ms. Wireless mics and plug-ins add to it.`,
      'Verify: play a click through two zones and listen at the aim point for one sharp sound, not two. A measurement mic with analysis software is better. Processor presets can add their own delay, so check them.'
    ]);
    const bpm = Math.min(240, Math.max(40, Number($('bpm').value) || 100));
    const t = Engine.tempo(bpm);
    list('fx', [`Echo / delay: ${t.quarter} ms (quarter note), ${t.dotted} ms (dotted eighth), ${t.eighth} ms (eighth).`, `Vocal reverb pre-delay: about ${t.preDelay} ms.`]);
    if (!outdoor) rows('modes', Engine.roomModes(input.width, input.depth, input.height, input.temp).map(m => [m.name, ...m.hz.map(h => h + ' Hz')]));

    // Mixer
    rows('caps', Mixers.capabilities(mixer, r).map(c => [c.need, `<span class="tag ${c.ok ? 'ok' : 'warn'}">${c.ok ? 'Yes' : 'No'}</span>`, c.ok ? '' : c.note]));
    rows('channels', r.inputs.map(c => [c.ch, c.name, ({ mic: 'Mic', di: 'DI', stereo: 'Stereo DI', wireless: 'Receiver' } as Record<string, string>)[c.src],
      mixer.eqBands >= 4 ? `${c.hpf} Hz` : (c.hpf >= 75 ? 'Low-cut on' : 'Low-cut off'),
      c.phantom ? '48 V' : 'off',
      c.comp ? (mixer.comp ? `${c.comp[0]}:1, ${c.comp[1]}/${c.comp[2]} ms` : 'no comp') : 'off',
      c.gate ? (mixer.gate ? `${c.gate[0]}/${c.gate[1]} ms` : 'no gate') : 'off',
      mixer.eqBands >= 4 ? c.eq : c.tone]));
    $('deleteMixer').hidden = !custom[$('mixerKey').value];

    // Amps and cables
    const poweredMains = isArray ? input.array!.box.active : speaker.active;
    const chain = ['Sources → mic cables and DI boxes → ' + (mixer.stagebox ? 'digital stagebox → mixer' : 'snake → mixer')];
    chain.push(`Mixer outputs → ${!mixer.outDelay && r.needsDelay ? 'speaker processor → ' : ''}${poweredMains ? 'powered speakers' : 'amplifiers → passive speakers'}`);
    if (r.subCount) chain.push(`Sub send → crossover → ${input.sub.active ? 'powered subs' : 'sub amps → subs'}`);
    if (r.monitors) chain.push('Aux sends → stage monitors, placed in the dead spot of each microphone');
    list('chain', chain);
    const amp = [];
    if (r.ampChannels) amp.push(`${r.amps} × ${input.amp.name}: ${r.ampChannels} channels in use, ${isArray && !input.array!.box.active ? `up to ${r.array!.perCh} array boxes per channel` : 'one speaker per channel'}. Stereo or dual mode, not bridged.`, 'Amp gain knobs: start fully down, then raise until a healthy mixer level gives the volume you need.');
    if (r.limiters.array) amp.push(`Array limiter: ${r.limiters.array.dBu} dBu at the amp input (${r.limiters.array.volts} V out).`);
    if (r.limiters.top) amp.push(`Top limiter: ${r.limiters.top.dBu} dBu at the amp input (${r.limiters.top.volts} V out at ${input.amp.gain} dB gain).`);
    if (r.limiters.sub) amp.push(`Sub limiter: ${r.limiters.sub.dBu} dBu at the amp input (${r.limiters.sub.volts} V out).`);
    if (r.crossover) amp.push(`Crossover: ${r.crossover} Hz, Linkwitz-Riley 24 dB/octave. High-pass the tops, low-pass the subs, and add a 35 Hz high-pass to the subs.`);
    if (poweredMains) amp.push('Powered tops: input on “line”, speaker volume at its nominal (unity) mark, built-in limiter on.');
    amp.push(`Electricity: roughly ${r.power.watts} W, so plan on at least ${r.power.circuits} separate 16 A circuit${r.power.circuits > 1 ? 's' : ''} at 230 V.`);
    list('settings', amp);

    rows('totals', cab.summary.map(t => [t.type, `${t.length} m`, t.used, t.spare, `<b>${t.used + t.spare}</b>`]));
    rows('kit', Object.entries(cab.kit).map(([k, n]) => [esc(k), n]));
    rows('patch', cab.list.map((c, i) => [i + 1, c.type, `${c.length} m`, esc(c.from), esc(c.to)]));
    $('gaugeBox').hidden = !cab.gauges.length;
    rows('gauges', cab.gauges.map(c => [c.id, `${c.length} m`, `${c.mm2} mm²`, `${c.loss} dB`]));
    cableText = ['No.\tType\tLength (m)\tFrom\tTo', ...cab.list.map((c, i) => [i + 1, c.type, c.length, c.from, c.to].join('\t'))].join('\n');
    save();
  }

  // Tabs
  function show(name: string) {
    document.querySelectorAll<HTMLElement>('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === name))); 
    document.querySelectorAll<HTMLElement>('[data-panel]').forEach(p => p.hidden = p.dataset.panel !== name);
  }
  document.querySelectorAll<HTMLElement>('[data-tab]').forEach(b => b.addEventListener('click', () => show(b.dataset.tab ?? 'plan')));

  // Easy mode keeps the essential choices visible and writes them into the same
  // typed planning inputs used by Advanced mode. There is only one calculation path.
  $('easyEvent').innerHTML = $('event').innerHTML;
  $('easyEvent').value = $('event').value;
  let easyDirty = false;
  const easyMode = (enabled: boolean) => {
    document.body.classList.toggle('easy-mode', enabled);
    $('easyModeButton').setAttribute('aria-pressed', String(enabled));
    $('advancedModeButton').setAttribute('aria-pressed', String(!enabled));
    try { localStorage.setItem('soundplan-mode', enabled ? 'easy' : 'advanced'); } catch { /* Preference storage is optional. */ }
    show('plan');
    $('easyPlanNote').textContent = enabled
      ? 'Choose your event, venue and audience, then build a starter plan. You can switch to Advanced mode whenever you are ready.'
      : 'Advanced mode is open. Every venue, equipment, stage, mixer and engineering input is available.';
  };
  const syncEasyControls = () => {
    $('easyEvent').value = $('event').value;
    $('easySetting').value = $('outdoor').value;
    const width = Number($('width').value) || 15;
    const depth = Number($('depth').value) || 25;
    const presets = [
      { value: '10|15', width: 10, depth: 15 },
      { value: '15|25', width: 15, depth: 25 },
      { value: '25|40', width: 25, depth: 40 },
      { value: '40|60', width: 40, depth: 60 },
    ];
    const nearest = presets.reduce((best, item) =>
      Math.abs(item.width * item.depth - width * depth) < Math.abs(best.width * best.depth - width * depth) ? item : best
    , presets[1]);
    $('easyVenueSize').value = nearest.value;
    const audienceChoices = [50, 100, 200, 400, 800, 1500];
    const audience = Number($('audience').value) || 200;
    $('easyAudience').value = String(audienceChoices.reduce((best, item) => Math.abs(item - audience) < Math.abs(best - audience) ? item : best, 200));
    easyDirty = false;
  };
  const easiestStockedModel = (
    group: 'speakers' | 'subs' | 'amps' | 'mixers',
    preferred: string,
  ): string => {
    const available = Object.entries(inventoryState[group])
      .filter(([key, count]) => count > 0 && (group !== 'mixers' || Boolean(allMixers()[key])))
      .sort((a, b) => b[1] - a[1] || Number(b[0] === preferred) - Number(a[0] === preferred));
    return available[0]?.[0] ?? preferred;
  };
  const applyEasyPlan = () => {
    // Easy mode can use the largest stock pool entered by the user rather than
    // assuming they own the default example model.
    inventoryState = readInventoryFromUi();
    const dimensions = $('easyVenueSize').value.split('|').map(Number);
    const [width, depth] = dimensions;
    if (!Number.isFinite(width) || !Number.isFinite(depth)) return;
    const event = $('easyEvent').value;
    const setting = $('easySetting').value;
    $('width').value = String(width);
    $('depth').value = String(depth);
    $('audience').value = $('easyAudience').value;
    $('outdoor').value = setting;
    $('event').value = event;
    $('mains').value = 'point';
    $('speakerKey').value = easiestStockedModel('speakers', event === 'speech' ? 'p10' : event === 'dj' ? 'p15' : 'p12');
    $('subKey').value = easiestStockedModel('subs', event === 'speech' ? 's15' : 's18');
    $('ampKey').value = easiestStockedModel('amps', 'medium');
    $('mixerKey').value = easiestStockedModel('mixers', 'm16');
    $('cardioid').checked = false;
    $('height').value = setting === 'yes' ? '4.5' : width >= 25 ? '7' : '4.5';
    $('temp').value = '22';
    $('seated').checked = false;
    $('projectName').value = `${DATA.events[event]?.name ?? 'PA plan'} PA plan`.slice(0, 60);
    // Trigger the same preset hooks as a normal form edit, then calculate once more
    // after the related equipment and room fields have been set.
    $('speakerKey').dispatchEvent(new Event('input', { bubbles: true }));
    $('event').dispatchEvent(new Event('input', { bubbles: true }));
    update();
    easyDirty = false;
    $('easyPlanNote').textContent = 'Your starter layout is ready. Explore the 3D venue, rotate it, and drag a speaker to adjust its position.';
    show('plan');
  };
  ['easyEvent', 'easySetting', 'easyVenueSize', 'easyAudience'].forEach(id => $(id).addEventListener('change', () => {
    easyDirty = true;
    $('easyPlanNote').textContent = 'Your choices have changed. Build your plan to update the 3D venue and recommendations.';
  }));
  $('easyModeButton').addEventListener('click', () => { syncEasyControls(); easyMode(true); });
  $('advancedModeButton').addEventListener('click', () => {
    if (easyDirty) applyEasyPlan();
    easyMode(false);
  });
  $('applyEasyPlan').addEventListener('click', applyEasyPlan);
  syncEasyControls();
  let savedMode: string | null = null;
  try { savedMode = localStorage.getItem('soundplan-mode'); } catch { /* Use the HTML default. */ }
  easyMode(savedMode ? savedMode === 'easy' : document.body.classList.contains('easy-mode'));

  // 3D / 2D venue view and coverage controls.
  function setScene(name: string) {
    const is3d = name === '3d';
    $('plan3d').hidden = !is3d;
    $('plan2dWrap').hidden = is3d;
    document.querySelectorAll<HTMLElement>('[data-scene]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.scene === name))); 
    $('sceneCaption').textContent = is3d ? `ISOMETRIC · ${$('outdoor').value === 'yes' ? 'OPEN-AIR' : 'INDOOR'} PLACEMENT` : 'TOP-DOWN · TO-SCALE PLACEMENT';
    const activeView = is3d ? $('plan3d') : $('plan2dWrap');
    activeView.classList.remove('view-transition');
    void activeView.offsetWidth;
    activeView.classList.add('view-transition');
  }
  document.querySelectorAll<HTMLElement>('[data-scene]').forEach(b => b.addEventListener('click', () => setScene(b.dataset.scene ?? '3d')));
  window.addEventListener('soundplan:speaker-move', event => {
    const detail = (event as CustomEvent<{ id: string; x: number; y: number }>).detail;
    if (!detail || !detail.id || !Number.isFinite(detail.x) || !Number.isFinite(detail.y)) return;
    speakerOverrides[detail.id] = { x: detail.x, y: detail.y };
    update();
  });
  $('coverageToggle').addEventListener('click', () => {
    const on = $('coverageToggle').getAttribute('aria-pressed') !== 'true';
    $('coverageToggle').setAttribute('aria-pressed', String(on));
    $('plan3d').classList.toggle('coverage-hidden', !on);
    $('coverageToggle').lastChild!.textContent = ' Coverage';
    window.dispatchEvent(new CustomEvent('soundplan:coverage', { detail: { enabled: on } }));
  });
  setScene('3d');

  // Add-a-mixer steps
  let step = 0;
  $('slides').innerHTML = Mixers.STEPS.map((s, i) => `<fieldset data-step="${i}"><legend>Step ${i + 1} of ${Mixers.STEPS.length}: ${s.title}</legend><p class="hint">${s.help}</p>` +
    s.fields.map(f => {
      const id = 'mx_' + f.key;
      if (f.type === 'check') return `<label class="check"><input id="${id}" type="checkbox">${f.label}</label>`;
      if (f.type === 'select') return `<label>${f.label}<select id="${id}">${f.options.map(o => `<option value="${o[0]}">${o[1]}</option>`).join('')}</select></label>`;
      if (f.type === 'number') return `<label>${f.label}<input id="${id}" type="number" min="0" max="${f.max}" step="${f.step || 1}" value="${f.value}"></label>`;
      return `<label>${f.label}<input id="${id}" type="text" maxlength="60"></label>`;
    }).join('') + '</fieldset>').join('');
  function goStep(n: number) {
    step = n;
    document.querySelectorAll<HTMLElement>('[data-step]').forEach(f => f.hidden = Number(f.dataset.step) !== n);
    $('back').disabled = n === 0;
    $('next').textContent = n === Mixers.STEPS.length - 1 ? 'Save mixer' : 'Next';
    $('wizardMsg').textContent = '';
  }
  function addMixer(m: Mixer) {
    const key = 'u' + Date.now() + Math.floor(Math.random() * 1000);
    custom[key] = m;
    const kept = Mixers.store(custom);
    $('mixerKey').innerHTML = options(allMixers());
    $('mixerKey').value = key;
    inventoryState = normalizeInventory(readInventoryFromUi(), DATA, allMixers());
    renderInventoryEditor();
    $('useInventory').checked = inventoryState.enabled;
    goStep(0);
    $('wizardMsg').textContent = `${m.name} saved and selected.${kept ? '' : ' This browser would not store it, so it lasts until you close the page.'}`;
    update();
  }
  $('back').addEventListener('click', () => goStep(step - 1));
  $('wizard').addEventListener('submit', e => e.preventDefault());
  $('next').addEventListener('click', () => {
    const bad = Array.from(document.querySelectorAll<HTMLInputElement>(`[data-step="${step}"] input`)).find(el => !el.checkValidity());
    if (bad) return void ($('wizardMsg').textContent = `${bad.labels?.[0]?.textContent ?? 'Input'}: enter a number from ${bad.min} to ${bad.max}.`);
    if (step === 0 && !$('mx_name').value.trim()) return void ($('wizardMsg').textContent = 'Give the mixer a name.');
    if (step < Mixers.STEPS.length - 1) return goStep(step + 1);
    const raw: Record<string, unknown> = {};
    Mixers.STEPS.flatMap(s => s.fields).forEach(f => { const el = $('mx_' + f.key); raw[f.key] = f.type === 'check' ? el.checked : el.value; });
    const cleaned = Mixers.clean(raw);
    if (cleaned) addMixer(cleaned);
  });
  $('deleteMixer').addEventListener('click', () => {
    delete custom[$('mixerKey').value];
    Mixers.store(custom);
    $('mixerKey').innerHTML = options(allMixers());
    $('mixerKey').value = defaults.mixerKey;
    inventoryState = normalizeInventory(readInventoryFromUi(), DATA, allMixers());
    renderInventoryEditor();
    $('useInventory').checked = inventoryState.enabled;
    update();
  });
  // Sharing as text: copy a mixer out, paste one in.
  const copy = (text: string, msg: DomElement) => {
    const fallback = () => { $('share').value = text; $('shareBox').open = true; show('mixer'); $('share').select(); msg.textContent = 'Select and copy the text in the box.'; };
    navigator.clipboard ? navigator.clipboard.writeText(text).then(() => msg.textContent = 'Copied.', fallback) : fallback();
  };
  $('exportMixer').addEventListener('click', () => { const t = JSON.stringify(allMixers()[$('mixerKey').value]); $('share').value = t; copy(t, $('shareMsg')); });
  $('importMixer').addEventListener('click', () => {
    let m: Mixer | null = null;
    try { m = Mixers.clean(JSON.parse($('share').value)); } catch { /* Invalid pasted mixer data is reported below. */ }
    if (m) { addMixer(m); $('shareMsg').textContent = 'Imported.'; }
    else $('shareMsg').textContent = 'That text is not a mixer. Paste the whole copied line.';
  });
  $('copyCables').addEventListener('click', () => {
    navigator.clipboard?.writeText(cableText).then(() => $('copyMsg').textContent = 'Copied. Paste into a spreadsheet.', () => $('copyMsg').textContent = 'Copying is blocked here. Select the patch list instead.')
      ?? ($('copyMsg').textContent = 'Copying is not available. Select the patch list instead.');
  });

  list('startup', [
    'Lay speaker and mic cables first, then power. Keep them apart and cross at right angles. Label both ends.',
    'All faders and amp gains down. Phantom power off while plugging in.',
    'Power on: sources, mixer, processor, then amps or powered speakers. Power off in reverse.',
    'Check each speaker on its own: right output, right left/right side, matching polarity.',
    'Enter delays and crossover, then confirm limiters before playing loud.',
    'Play familiar music at low level and walk the room.',
    'For each channel, have the player perform at full level and set preamp gain so peaks sit near −12 dBFS (or 0 VU).',
    'Set channel faders and the master near unity, then bring up amp gains.',
    'Ring out monitors then mains: raise slowly and cut the frequency that starts to feed back, a few dB at a time.',
    'Save a scene or photograph the desk.'
  ]);
  list('trouble', [
    '<b>No sound:</b> follow the chain from source to speaker. Check mute, fader, routing, power, then swap the cable.',
    '<b>Hum or buzz:</b> use balanced XLR, press the DI ground lift, move signal cables away from power. Never remove a mains earth.',
    '<b>Feedback:</b> lower the fader, move the mic closer to the source and away from speakers, then cut that frequency.',
    '<b>Distortion:</b> find the first clip light in the chain and turn down there.',
    '<b>Weak bass with subs on:</b> try flipping sub polarity and keep whichever is louder at the mix position.',
    '<b>Wireless dropouts:</b> fresh batteries, antennas in line of sight, a different channel. Check which frequencies are legal where you are.'
  ]);
  list('glossary', [
    '<b>Gain:</b> how much the preamp boosts a source. <b>Fader:</b> how much of it goes into the mix.',
    '<b>High-pass:</b> removes rumble below a set frequency. <b>Compressor:</b> evens out loud and soft. <b>Gate:</b> mutes a mic until it is played.',
    '<b>Aux send:</b> a separate mix, usually for monitors. <b>DCA:</b> one fader controlling several channels. <b>Matrix:</b> a mix of mixes for extra zones.',
    '<b>Polarity:</b> flips the waveform upside down. <b>Delay:</b> holds a signal back so two speakers arrive together.'
  ]);

  restore();
  goStep(0);
  show('plan');
  $('form').addEventListener('input', e => {
    const target = e.target as HTMLElement | null;
    if (target?.id === 'speakerKey') fillGear();
    if (target?.id === 'arrayKey') fillArray();
    if (target?.id === 'event') presetInputs();
    update();
  });
  $('form').addEventListener('submit', e => e.preventDefault());
  $('bpm').addEventListener('input', update);
  $('inventoryEditor').addEventListener('input', () => {
    storeInventory();
    update();
  });
  $('useInventory').addEventListener('change', () => {
    storeInventory();
    update();
  });
  $('openInventory').addEventListener('click', () => show('inventory'));
  $('inventoryEditor').addEventListener('change', () => {
    storeInventory();
    update();
  });
  update();

}
