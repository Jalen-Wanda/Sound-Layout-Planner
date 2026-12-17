import type { PlanInput } from './types';
import type { PlanResult } from './engine';

function draw(svg: SVGSVGElement, input: PlanInput, result: PlanResult) {
    const { width: w, depth: d } = input;
    const u = Math.max(w, d) / 100; // 1 drawing unit, scales text and icons
    const pad = 6 * u;
    svg.setAttribute('viewBox', `${-pad} ${-pad * 1.6} ${w + pad * 2} ${d + pad * 2.6}`);
    const out = [];
    const text = (x: number, y: number, s: string, cls = '', size = 2.6): void => {
      out.push(`<text x="${x}" y="${y}" class="${cls}" font-size="${size * u}" text-anchor="middle">${s}</text>`);
    };
    out.push(`<defs><clipPath id="floor"><rect width="${w}" height="${d}"/></clipPath></defs>`);
    out.push(`<rect class="floor" width="${w}" height="${d}" stroke-width="${0.4 * u}" ${input.outdoor ? `stroke-dasharray="${2 * u}"` : ''}/>`);
    out.push(`<rect class="stage" x="${w * 0.2}" y="${-pad}" width="${w * 0.6}" height="${pad}"/>`);
    text(w / 2, -pad * 0.35, 'STAGE', 'dim');

    // Coverage wedges
    const halfFor = (s: PlanResult['speakers'][number]) => (s.array ? input.array!.box.h : input.speaker.h) / 2 * Math.PI / 180;
    out.push('<g clip-path="url(#floor)">');
    result.speakers.filter(s => s.type !== 'sub').forEach(s => {
      const half = halfFor(s);
      const aimX = s.aimX ?? s.x, aimY = s.aimY ?? s.y;
      const a = Math.atan2(aimY - s.y, aimX - s.x);
      const r = Math.max(2, Math.hypot(aimX - s.x, aimY - s.y) * 1.25);
      const p = (t: number) => `${s.x + r * Math.cos(t)},${s.y + r * Math.sin(t)}`;
      out.push(`<path class="wedge ${s.type}" d="M${s.x},${s.y} L${p(a - half)} A${r},${r} 0 0 1 ${p(a + half)} Z"/>`);
    });
    out.push('</g>');

    result.speakers.forEach(s => {
      const k = 1.6 * u;
      out.push(`<rect class="box ${s.type}" x="${s.x - k}" y="${s.y - k}" width="${2 * k}" height="${2 * k}"/>`);
      if (s.type !== 'sub') text(s.x, s.y + 4.6 * u, s.id + (s.delayMs >= 0.3 ? ` ${Math.round(s.delayMs * 10) / 10} ms` : ''));
    });
    if (result.subCount) text(w / 2 + 9 * u, 4 * u, 'SUBS', 'dim');
    const monitorCount = Math.max(0, Math.floor(result.monitorCabinets ?? 0));
    for (let index = 0; index < monitorCount; index += 1) {
      const x = w / 2 + (index - (monitorCount - 1) / 2) * Math.min(1.5, w * 0.48 / Math.max(1, monitorCount - 1));
      out.push(`<rect class="box monitor" x="${x - 0.45 * u}" y="${-pad * 0.78}" width="${0.9 * u}" height="${0.9 * u}" rx="${0.12 * u}"/>`);
    }
    if (monitorCount) text(w / 2, -pad * 0.18, `${monitorCount} MONITOR${monitorCount === 1 ? '' : 'S'}`, 'dim', 1.8);
    const m = result.mix;
    out.push(`<circle class="mix" cx="${m.x}" cy="${m.y}" r="${1.8 * u}"/>`);
    text(m.x, m.y + 4.8 * u, 'Mix position', 'dim');
    text(w / 2, d + pad * 0.75, `${w} m wide × ${d} m deep`, 'dim', 3);
    svg.innerHTML = out.join('');
  }
  // Side view of one line array: cabinets and where each one points.
function side(svg: SVGSVGElement, input: PlanInput, result: PlanResult) {
    const a = result.array!, ear = input.seated ? 1.2 : 1.6;
    const d = input.depth, H = Math.max(a.top + 1, d * 0.3), u = d / 100;
    const Y = (z: number) => H - z;
    const out = [`<line class="ground" x1="0" y1="${Y(0)}" x2="${d}" y2="${Y(0)}" stroke-width="${0.4 * u}"/>`,
      `<line class="ears" x1="0" y1="${Y(ear)}" x2="${d}" y2="${Y(ear)}" stroke-width="${0.25 * u}" stroke-dasharray="${u}"/>`];
    a.boxes.forEach(b => {
      const x = Math.min(d, b.hits > 0 ? b.hits : d);
      const z = x === b.hits ? ear : b.z - Math.tan(b.angle * Math.PI / 180) * d;
      out.push(`<line class="ray" x1="0.5" y1="${Y(b.z)}" x2="${x}" y2="${Y(z)}" stroke-width="${0.2 * u}"/>`);
      out.push(`<rect class="box" x="0" y="${Y(b.z) - a.box.boxH / 2}" width="${Math.max(0.3, u)}" height="${a.box.boxH * 0.85}"/>`);
    });
    const text = (x: number, y: number, t: string): void => { out.push(`<text x="${x}" y="${y}" font-size="${2.6 * u}" class="dim">${t}</text>`); };
    text(2 * u, Y(a.top) - 2 * u, `Top ${a.top} m, bottom ${a.bottom} m`);
    text(d - 16 * u, Y(ear) - u, 'Ear height');
    text(d - 9 * u, Y(0) + 3.5 * u, `${d} m`);
    svg.setAttribute('viewBox', `${-u} ${-2 * u} ${d + 2 * u} ${H + 7 * u}`);
    svg.innerHTML = out.join('');
  }

export const FloorPlan = { draw, side };
export default FloorPlan;
