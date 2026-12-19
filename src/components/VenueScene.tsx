import { useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { PlanInput, SpeakerPlacement } from '../domain/types';
import type { InventoryAwarePlan } from '../domain/inventory';

interface SceneUpdate {
  input: PlanInput;
  result: InventoryAwarePlan;
}

interface AnimatedObject {
  group: THREE.Group;
  phase: number;
  baseY: number;
  ring?: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
}

interface VenueSceneProps {
  onReady: () => void;
}

const PALETTE = {
  paper: '#f4e9cf',
  floor: '#ead9b7',
  cocoa: '#5a3418',
  dark: '#2a1c12',
  wood: '#8b6540',
  brass: '#d5a64b',
  sage: '#789078',
  violet: '#8a72a7',
  cream: '#fbf4e2',
  line: '#b69a76',
};

function material(
  color: THREE.ColorRepresentation,
  options: Partial<THREE.MeshStandardMaterialParameters> = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.72,
    metalness: 0.04,
    ...options,
  });
}

function clearGroup(group: THREE.Group): void {
  while (group.children.length) {
    const child = group.children[0];
    if (!child) break;
    group.remove(child);
    child.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points) {
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((entry) => entry.dispose());
      }
    });
  }
}

function addBox(
  parent: THREE.Group,
  size: [number, number, number],
  position: [number, number, number],
  color: string,
  options: Partial<THREE.MeshStandardMaterialParameters> = {},
): THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial> {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material(color, options));
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

const COVERAGE_LIFT = 0.17;

/**
 * Flat, translucent coverage shape just above the floor: an outer fill, a
 * brighter core near the speaker and a solid outline. `radiusAt` returns the
 * reach for each angle, so the same drawing serves wedges, circles and cardioids.
 */
function coverageShape(
  originX: number,
  originZ: number,
  from: number,
  to: number,
  radiusAt: (angle: number) => number,
  color: THREE.ColorRepresentation,
  opacity: { fill: number; core: number },
  fanFromOrigin: boolean,
): THREE.Group {
  const segments = 64;
  const point = (angle: number, scale: number, lift: number) =>
    new THREE.Vector3(originX + Math.cos(angle) * radiusAt(angle) * scale, lift, originZ + Math.sin(angle) * radiusAt(angle) * scale);
  const slice = (scale: number, alpha: number, order: number): THREE.Mesh => {
    const vertices: number[] = [originX, COVERAGE_LIFT, originZ];
    const indices: number[] = [];
    for (let step = 0; step <= segments; step += 1) {
      const p = point(from + ((to - from) * step) / segments, scale, COVERAGE_LIFT);
      vertices.push(p.x, p.y, p.z);
    }
    for (let step = 1; step <= segments; step += 1) indices.push(0, step, step + 1);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: alpha,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -order,
        polygonOffsetUnits: -order,
      }),
    );
    mesh.renderOrder = order;
    return mesh;
  };

  const group = new THREE.Group();
  group.add(slice(1, opacity.fill, 2), slice(0.55, opacity.core, 3));
  const outline: THREE.Vector3[] = fanFromOrigin ? [new THREE.Vector3(originX, COVERAGE_LIFT + 0.01, originZ)] : [];
  for (let step = 0; step <= segments; step += 1) {
    outline.push(point(from + ((to - from) * step) / segments, 1, COVERAGE_LIFT + 0.01));
  }
  const edge = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(outline),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false }),
  );
  edge.renderOrder = 4;
  group.add(edge);
  group.userData.coverage = true;
  return group;
}

function createCoverage(
  speaker: SpeakerPlacement,
  input: PlanInput,
  color: THREE.ColorRepresentation,
): THREE.Group | null {
  const originX = speaker.x - input.width / 2;
  const originZ = speaker.y;

  if (speaker.type === 'sub') {
    // Low frequencies spread widely. A normal sub is drawn as a soft circle; a
    // cardioid sub pushes forward (toward the audience) and cancels behind.
    // Both are approximate pictures of the pattern, not measured acoustics.
    // Sized to stay inside the room: the circle fits the width, the cardioid
    // lobe reaches toward the back of the audience.
    const circle = Math.max(3, Math.min(input.width * 0.45, input.depth * 0.4, 9));
    const reach = Math.max(5, Math.min(input.depth * 0.8, 14));
    const forward = Math.PI / 2;
    const radiusAt = input.cardioid
      ? (angle: number) => (reach * (1 + Math.cos(angle - forward))) / 2
      : () => circle;
    return coverageShape(originX, originZ, 0, Math.PI * 2, radiusAt, color, { fill: 0.26, core: 0.18 }, false);
  }

  const aimX = speaker.aimX ?? speaker.x;
  const aimY = speaker.aimY ?? speaker.y + input.depth * 0.45;
  const baseAngle = Math.atan2(aimY - speaker.y, aimX - speaker.x);
  const halfAngle = ((input.array?.box.h ?? input.speaker.h) / 2) * (Math.PI / 180);
  const radius = Math.min(input.depth * 1.15, Math.max(4, Math.hypot(aimX - speaker.x, aimY - speaker.y) * 1.32));
  return coverageShape(originX, originZ, baseAngle - halfAngle, baseAngle + halfAngle, () => radius, color, { fill: 0.34, core: 0.22 }, true);
}

function createSpeaker(
  speaker: SpeakerPlacement,
  input: PlanInput,
  index: number,
): AnimatedObject {
  const group = new THREE.Group();
  group.position.set(speaker.x - input.width / 2, 0, speaker.y);
  group.userData.speakerId = speaker.id;

  const isSub = speaker.type === 'sub';
  const isArray = Boolean(speaker.array && input.array);
  const cabinetWidth = isSub ? 0.9 : isArray ? 0.76 : 0.88;
  const cabinetHeight = isSub ? 0.62 : isArray ? 0.34 : 1.08;
  const cabinetDepth = isSub ? 0.78 : 0.62;
  const count = isArray ? Math.max(2, Math.min(12, input.array!.n)) : 1;
  const centreHeight = isSub ? cabinetHeight / 2 : isArray ? (input.array!.top - input.array!.box.boxH / 2) : 1.55;

  if (!isSub && !isArray) {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.05, Math.max(0.45, centreHeight - 0.5), 10),
      material(PALETTE.dark, { metalness: 0.38, roughness: 0.42 }),
    );
    pole.position.y = (centreHeight - 0.5) / 2;
    group.add(pole);
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.45, 0.06, 24),
      material(PALETTE.cocoa),
    );
    base.position.y = 0.05;
    group.add(base);
  }

  for (let cabinet = 0; cabinet < count; cabinet += 1) {
    const y = isArray
      ? input.array!.top - (cabinet + 0.5) * input.array!.box.boxH
      : centreHeight;
    addBox(
      group,
      [cabinetWidth, cabinetHeight, cabinetDepth],
      [0, y, 0],
      isSub ? '#42291c' : '#392319',
      { roughness: 0.88 },
    );
    const front = new THREE.Mesh(
      new THREE.CylinderGeometry(isSub ? 0.22 : 0.25, isSub ? 0.22 : 0.25, 0.045, 32),
      material(isSub ? '#a7865b' : '#d6c5a6', { metalness: 0.12, roughness: 0.54 }),
    );
    front.rotation.x = Math.PI / 2;
    front.position.set(0, y, cabinetDepth / 2 + 0.025);
    group.add(front);
    const cone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.105, 0.13, 0.05, 24),
      material('#21170f', { roughness: 0.95 }),
    );
    cone.rotation.x = Math.PI / 2;
    cone.position.set(0, y, cabinetDepth / 2 + 0.06);
    group.add(cone);
  }

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(isSub ? 0.42 : 0.49, 0.018, 8, 64),
    new THREE.MeshBasicMaterial({
      color: speaker.type === 'delay' ? PALETTE.violet : speaker.type === 'fill' ? PALETTE.sage : PALETTE.brass,
      transparent: true,
      opacity: 0.4,
    }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.set(0, isSub ? 0.46 : centreHeight, cabinetDepth / 2 + 0.1);
  group.add(ring);

  const rotation = Math.atan2((speaker.aimX ?? speaker.x) - speaker.x, (speaker.aimY ?? speaker.y + 1) - speaker.y);
  group.rotation.y = rotation;

  return {
    group,
    phase: index * 0.77,
    baseY: 0,
    ring: ring as THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>,
  };
}

function makeCable(parent: THREE.Group, points: THREE.Vector3[]): THREE.Line {
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const line = new THREE.Line(
    geometry,
    new THREE.LineDashedMaterial({
      color: PALETTE.cocoa,
      dashSize: 0.26,
      gapSize: 0.16,
      transparent: true,
      opacity: 0.56,
    }),
  );
  line.computeLineDistances();
  // Keep the original distance values so the cable's dashes can flow without
  // relying on a dashOffset property (which LineDashedMaterial does not have).
  const distances = geometry.getAttribute('lineDistance') as THREE.BufferAttribute;
  line.userData.baseLineDistances = Float32Array.from(distances.array as Float32Array);
  line.userData.cable = true;
  parent.add(line);
  return line;
}

function buildVenue(
  target: THREE.Group,
  input: PlanInput,
  result: InventoryAwarePlan,
  animated: AnimatedObject[],
): void {
  clearGroup(target);
  animated.length = 0;
  const width = input.width;
  const depth = input.depth;
  const halfWidth = width / 2;
  const height = input.outdoor ? Math.max(5.5, input.height) : input.height;

  // Venue floor and subtle measuring grid.
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    material(PALETTE.floor, { roughness: 0.95 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, depth / 2);
  floor.receiveShadow = true;
  target.add(floor);

  const grid = new THREE.GridHelper(Math.max(width, depth), Math.max(10, Math.round(Math.max(width, depth))), PALETTE.line, '#d3bea0');
  grid.scale.set(width / Math.max(width, depth), 1, depth / Math.max(width, depth));
  grid.position.set(0, 0.015, depth / 2);
  const gridMaterials = Array.isArray(grid.material) ? grid.material : [grid.material];
  gridMaterials.forEach((item) => {
    item.transparent = true;
    item.opacity = 0.24;
  });
  target.add(grid);

  // Low-opacity wall planes keep the scene open like an architectural dollhouse.
  const wallMaterial = material('#c9b18d', { transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false });
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(width, height), wallMaterial.clone());
  backWall.position.set(0, height / 2, depth);
  target.add(backWall);
  const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(depth, height), wallMaterial.clone());
  leftWall.rotation.y = Math.PI / 2;
  leftWall.position.set(-halfWidth, height / 2, depth / 2);
  target.add(leftWall);
  const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(depth, height), wallMaterial.clone());
  rightWall.rotation.y = Math.PI / 2;
  rightWall.position.set(halfWidth, height / 2, depth / 2);
  target.add(rightWall);

  // Stage, fascia and a minimal truss line.
  addBox(target, [width * 0.66, 0.42, 1.8], [0, 0.21, -1.05], '#67452c');
  addBox(target, [width * 0.66, 0.12, 1.8], [0, 0.48, -1.05], '#98714a');
  const truss = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.045, width * 0.66, 12),
    material('#9b805c', { metalness: 0.52, roughness: 0.38 }),
  );
  truss.rotation.z = Math.PI / 2;
  truss.position.set(0, 3.3, -1.25);
  target.add(truss);

  // Physical stage-monitor cabinets are inventory-aware and shown separately
  // from monitor mixes (aux sends), which are an audio-routing quantity.
  const monitorCount = Math.max(0, Math.floor(result.monitorCabinets ?? 0));
  const monitorWidth = Math.min(0.62, Math.max(0.22, width * 0.52 / Math.max(1, monitorCount) * 0.76));
  for (let index = 0; index < monitorCount; index += 1) {
    const fraction = monitorCount === 1 ? 0 : index / (monitorCount - 1) - 0.5;
    const x = fraction * width * 0.52;
    const cabinet = addBox(target, [monitorWidth, 0.28, 0.44], [x, 0.68, -0.43], '#392319');
    cabinet.rotation.x = -0.22;
    const driver = new THREE.Mesh(
      new THREE.CylinderGeometry(Math.min(0.13, monitorWidth * 0.22), Math.min(0.13, monitorWidth * 0.22), 0.025, 24),
      material('#c6a16b', { metalness: 0.18, roughness: 0.5 }),
    );
    driver.position.set(x, 0.84, -0.43);
    target.add(driver);
    const dustCap = new THREE.Mesh(
      new THREE.CylinderGeometry(Math.min(0.045, monitorWidth * 0.08), Math.min(0.045, monitorWidth * 0.08), 0.03, 20),
      material('#2a1c12'),
    );
    dustCap.position.set(x, 0.86, -0.43);
    target.add(dustCap);
  }

  // Coverage sectors are approximate visualisations of horizontal speaker coverage.
  const subs = result.speakers.filter((speaker) => speaker.type === 'sub');
  let subDrawn = false;
  result.speakers.forEach((speaker) => {
    // Subs sit together, so one shape at their centre shows the group's spread.
    if (speaker.type === 'sub') {
      if (subDrawn) return;
      subDrawn = true;
      speaker = { ...speaker, x: subs.reduce((sum, item) => sum + item.x, 0) / subs.length };
    }
    const shade = createCoverage(
      speaker,
      input,
      speaker.type === 'sub' ? '#4a2410' : speaker.type === 'delay' ? '#d6247f' : speaker.type === 'fill' ? '#ff8cc6' : '#ff3d9a',
    );
    if (shade) target.add(shade);
  });

  // Audience markers provide a visual density cue, not a seating plan.
  const rows = Math.min(10, Math.max(4, Math.ceil(depth / 3.2)));
  const columns = Math.min(14, Math.max(6, Math.ceil(width / 1.8)));
  const audienceMaterial = material('#987b5a', { roughness: 0.85 });
  const audienceGeometry = new THREE.SphereGeometry(0.075, 8, 6);
  const audience = new THREE.InstancedMesh(audienceGeometry, audienceMaterial, rows * columns);
  const instance = new THREE.Object3D();
  let audienceIndex = 0;
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const x = ((column + 0.5) / columns) * width - halfWidth;
      const z = 3.2 + (row / rows) * Math.max(2, depth * 0.7);
      if (Math.abs(x) < 0.8 && row < 2) continue;
      instance.position.set(x, 0.14 + (audienceIndex % 3) * 0.012, z);
      instance.scale.setScalar(0.72 + ((audienceIndex * 17) % 5) * 0.08);
      instance.updateMatrix();
      audience.setMatrixAt(audienceIndex, instance.matrix);
      audienceIndex += 1;
    }
  }
  audience.count = audienceIndex;
  target.add(audience);

  // FOH marker is always shown, but the console itself appears only when a
  // selected mixer is actually allocated from inventory.
  const mixX = result.mix.x - halfWidth;
  const mixZ = result.mix.y;
  const allocatedMixerCount = result.inventory.enabled
    ? (result.inventory.metrics.find((metric) => metric.key === 'mixers')?.allocated ?? 0)
    : 1;
  if (allocatedMixerCount > 0) {
    addBox(target, [2.5, 0.82, 1.25], [mixX, 0.43, mixZ], '#473020');
    addBox(target, [2.22, 0.08, 0.96], [mixX, 0.89, mixZ], '#b19368', { metalness: 0.12 });
    for (let channel = 0; channel < 12; channel += 1) {
      const control = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, 0.025, 0.28),
        material(channel % 4 === 0 ? PALETTE.brass : '#30251d', { roughness: 0.45 }),
      );
      control.position.set(mixX - 0.95 + channel * 0.17, 0.95, mixZ - 0.08);
      target.add(control);
    }
  }

  // Render an equipment rack only for amplifiers allocated to this build.
  const allocatedAmplifiers = result.inventory.enabled
    ? (result.inventory.metrics.find((metric) => metric.key === 'amps')?.allocated ?? 0)
    : result.amps;
  if (allocatedAmplifiers > 0) {
    const rackX = Math.min(halfWidth - 0.75, mixX + Math.min(2.7, width * 0.2));
    const rackZ = mixZ - 1.35;
    addBox(target, [0.92, 1.48, 0.7], [rackX, 0.76, rackZ], '#30241b');
    addBox(target, [0.78, 1.34, 0.06], [rackX, 0.76, rackZ + 0.38], '#57402c', { metalness: 0.16 });
    const visibleAmplifiers = Math.min(allocatedAmplifiers, 7);
    for (let index = 0; index < visibleAmplifiers; index += 1) {
      const slotY = 0.2 + index * 0.17;
      addBox(target, [0.65, 0.12, 0.035], [rackX, slotY, rackZ + 0.42], '#201811');
      const status = new THREE.Mesh(
        new THREE.SphereGeometry(0.025, 8, 6),
        new THREE.MeshBasicMaterial({ color: index % 2 === 0 ? PALETTE.sage : PALETTE.brass }),
      );
      status.position.set(rackX + 0.25, slotY, rackZ + 0.45);
      target.add(status);
    }
  }

  const listeningMarker = new THREE.Mesh(
    new THREE.TorusGeometry(0.44, 0.035, 8, 48),
    new THREE.MeshBasicMaterial({ color: PALETTE.cocoa, transparent: true, opacity: 0.68 }),
  );
  listeningMarker.rotation.x = Math.PI / 2;
  listeningMarker.position.set(mixX, 0.08, mixZ);
  target.add(listeningMarker);

  // Speaker cabinets and moving signal/cable paths.
  const patchPoint = new THREE.Vector3(-width * 0.28, 0.13, 0.7);
  result.speakers.forEach((speaker, index) => {
    const animatedObject = createSpeaker(speaker, input, index);
    target.add(animatedObject.group);
    animated.push(animatedObject);
    const endpoint = new THREE.Vector3(speaker.x - halfWidth, speaker.type === 'sub' ? 0.35 : 1.4, speaker.y);
    makeCable(target, [patchPoint.clone(), new THREE.Vector3(patchPoint.x, 0.11, endpoint.z * 0.38), endpoint]);
  });

  // Perimeter and stage-facing accent rails.
  const perimeterPoints = [
    new THREE.Vector3(-halfWidth, 0.045, 0),
    new THREE.Vector3(halfWidth, 0.045, 0),
    new THREE.Vector3(halfWidth, 0.045, depth),
    new THREE.Vector3(-halfWidth, 0.045, depth),
    new THREE.Vector3(-halfWidth, 0.045, 0),
  ];
  const outline = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(perimeterPoints),
    new THREE.LineBasicMaterial({ color: PALETTE.wood, transparent: true, opacity: 0.72 }),
  );
  target.add(outline);
}

export function VenueScene({ onReady }: VenueSceneProps) {
  const mountRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const mount = mountRef.current;
    if (!mount) return undefined;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      mount.innerHTML = '<div class="scene-fallback">3D rendering is unavailable in this browser. Use the 2D plan for the speaker layout.</div>';
      onReady();
      return undefined;
    }

    const initialWidth = Math.max(1, mount.clientWidth || 800);
    const initialHeight = Math.max(1, mount.clientHeight || 520);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
    renderer.setSize(initialWidth, initialHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.domElement.setAttribute('aria-label', 'Rotatable 3D PA system venue model');
    renderer.domElement.setAttribute('role', 'img');
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(PALETTE.paper);
    scene.fog = new THREE.Fog(PALETTE.paper, 35, 90);
    const camera = new THREE.PerspectiveCamera(34, initialWidth / initialHeight, 0.1, 180);
    camera.position.set(24, 22, 31);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.4, 10);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minPolarAngle = 0.36;
    controls.maxPolarAngle = 1.35;
    controls.minDistance = 12;
    controls.maxDistance = 70;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    controls.autoRotate = !reduceMotion;
    controls.autoRotateSpeed = 0.38;
    controls.addEventListener('start', () => {
      controls.autoRotate = false;
    });

    scene.add(new THREE.HemisphereLight('#fff8e9', '#8c7358', 2.2));
    const keyLight = new THREE.DirectionalLight('#fff0d2', 3.0);
    keyLight.position.set(-12, 22, -8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight('#d5c6ae', 1.1);
    fillLight.position.set(15, 14, 20);
    scene.add(fillLight);

    const model = new THREE.Group();
    scene.add(model);
    const animated: AnimatedObject[] = [];
    let showCoverage = true;
    let hasModel = false;
    let currentUpdate: SceneUpdate | null = null;
    let draggedSpeaker: { id: string; group: THREE.Group; x: number; y: number; pointerId: number } | null = null;
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const groundPoint = new THREE.Vector3();
    const setPointerFromEvent = (event: PointerEvent) => {
      const bounds = renderer.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
      pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
    };
    const handlePointerDown = (event: PointerEvent) => {
      if (event.button !== 0 || !currentUpdate) return;
      setPointerFromEvent(event);
      const hit = raycaster.intersectObjects(model.children, true)[0]?.object;
      let candidate: THREE.Object3D | null = hit ?? null;
      while (candidate && typeof candidate.userData.speakerId !== 'string') candidate = candidate.parent;
      if (!(candidate instanceof THREE.Group)) return;
      const speaker = currentUpdate.result.speakers.find(item => item.id === candidate!.userData.speakerId);
      if (!speaker) return;
      draggedSpeaker = { id: speaker.id, group: candidate, x: speaker.x, y: speaker.y, pointerId: event.pointerId };
      controls.enabled = false;
      renderer.domElement.style.cursor = 'grabbing';
      renderer.domElement.setPointerCapture(event.pointerId);
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const handlePointerMove = (event: PointerEvent) => {
      if (!draggedSpeaker || !currentUpdate || draggedSpeaker.pointerId !== event.pointerId) return;
      setPointerFromEvent(event);
      if (!raycaster.ray.intersectPlane(groundPlane, groundPoint)) return;
      const width = currentUpdate.input.width;
      const depth = currentUpdate.input.depth;
      const x = Math.max(0, Math.min(width, groundPoint.x + width / 2));
      const y = Math.max(0, Math.min(depth, groundPoint.z));
      draggedSpeaker.x = Math.round(x * 10) / 10;
      draggedSpeaker.y = Math.round(y * 10) / 10;
      draggedSpeaker.group.position.set(draggedSpeaker.x - width / 2, 0, draggedSpeaker.y);
    };
    const finishSpeakerDrag = (event: PointerEvent) => {
      if (!draggedSpeaker || draggedSpeaker.pointerId !== event.pointerId) return;
      const moved = draggedSpeaker;
      draggedSpeaker = null;
      controls.enabled = true;
      renderer.domElement.style.cursor = 'grab';
      if (renderer.domElement.hasPointerCapture(event.pointerId)) renderer.domElement.releasePointerCapture(event.pointerId);
      window.dispatchEvent(new CustomEvent('soundplan:speaker-move', { detail: { id: moved.id, x: moved.x, y: moved.y } }));
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const clock = new THREE.Clock();

    let lastFrameKey = '';
    const frameCamera = (input: PlanInput) => {
      const maxDimension = Math.max(input.width, input.depth);
      camera.position.set(maxDimension * 0.9, maxDimension * 0.82, maxDimension * 1.08);
      controls.target.set(0, Math.max(1.2, input.height * 0.12), input.depth * 0.47);
      controls.update();
    };
    const handleResetView = () => {
      if (currentUpdate) frameCamera(currentUpdate.input);
    };
    const handleUpdate = (event: Event) => {
      const update = (event as CustomEvent<SceneUpdate>).detail;
      if (!update?.input || !update?.result) return;
      currentUpdate = update;
      buildVenue(model, update.input, update.result, animated);
      model.traverse(object => { if (object.userData.coverage) object.visible = showCoverage; });
      // Reframe only on first load, when the venue footprint changes, or when the
      // user presses "Reset view". Ordinary edits (moving a speaker, adding gear,
      // changing a count) must keep the user's current orbit and zoom.
      const frameKey = `${update.input.width}x${update.input.depth}x${update.input.height}`;
      if (!hasModel || frameKey !== lastFrameKey) {
        frameCamera(update.input);
        lastFrameKey = frameKey;
      }
      hasModel = true;
    };
    const handleCoverage = (event: Event) => {
      showCoverage = Boolean((event as CustomEvent<{ enabled: boolean }>).detail?.enabled);
      model.traverse((object) => {
        if (object.userData.coverage) object.visible = showCoverage;
      });
    };
    window.addEventListener('soundplan:scene-update', handleUpdate);
    window.addEventListener('soundplan:coverage', handleCoverage);
    window.addEventListener('soundplan:reset-view', handleResetView);
    renderer.domElement.style.cursor = 'grab';
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.addEventListener('pointerdown', handlePointerDown, true);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerup', finishSpeakerDrag, true);
    renderer.domElement.addEventListener('pointercancel', finishSpeakerDrag, true);

    const resizeObserver = new ResizeObserver(() => {
      const width = Math.max(1, mount.clientWidth);
      const height = Math.max(1, mount.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    });
    resizeObserver.observe(mount);

    let animationFrame = 0;
    const render = () => {
      animationFrame = window.requestAnimationFrame(render);
      const elapsed = clock.getElapsedTime();
      if (!reduceMotion) {
        animated.forEach((item) => {
          item.group.position.y = item.baseY;
          if (item.ring) {
            const pulse = 0.9 + (Math.sin(elapsed * 2.1 + item.phase) + 1) * 0.11;
            item.ring.scale.setScalar(pulse);
            item.ring.material.opacity = 0.2 + (Math.sin(elapsed * 2.1 + item.phase) + 1) * 0.12;
          }
        });
        model.traverse((object) => {
          if (object.userData.cable && object instanceof THREE.Line) {
            const distanceAttribute = object.geometry.getAttribute('lineDistance') as THREE.BufferAttribute;
            const baseDistances = object.userData.baseLineDistances as Float32Array | undefined;
            if (baseDistances) {
              const values = distanceAttribute.array as Float32Array;
              const flowOffset = elapsed * 0.26;
              for (let index = 0; index < baseDistances.length; index += 1) {
                values[index] = baseDistances[index]! + flowOffset;
              }
              distanceAttribute.needsUpdate = true;
            }
          }
        });
      }
      // OrbitControls also needs updates when reduced motion is enabled, so manual
      // dragging and zooming remain available without automatic camera rotation.
      controls.update();
      if (hasModel) renderer.render(scene, camera);
    };
    render();
    onReady();

    return () => {
      window.cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      window.removeEventListener('soundplan:scene-update', handleUpdate);
      window.removeEventListener('soundplan:coverage', handleCoverage);
      window.removeEventListener('soundplan:reset-view', handleResetView);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown, true);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerup', finishSpeakerDrag, true);
      renderer.domElement.removeEventListener('pointercancel', finishSpeakerDrag, true);
      controls.dispose();
      clearGroup(model);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [onReady]);

  return <div ref={mountRef} className="venue-canvas" />;
}
