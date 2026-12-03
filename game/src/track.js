// The circuit: a closed Catmull-Rom loop sampled into a dense centreline,
// with arc-length lookup, curvature for the AI's braking, and the
// start/finish line, boost pads and nitro pickups placed along it.
import { clamp } from './random.js';

const SAMPLE_STEP = 6;

/** One point of a Catmull-Rom spline segment. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export class Track {
  constructor(def) {
    this.def = def;
    this.halfWidth = def.halfWidth;
    this.points = this.buildCentreline(def.points);
    this.length = this.points.totalLength;
    this.boostPads = def.boostPads.map((f) => this.pointAt(f * this.length));
    this.pickups = def.pickups.map((f, i) => ({
      at: f * this.length,
      taken: false,
      respawn: 0,
      index: i,
    }));
    // World bounds, for the camera and the title-screen overview.
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of this.points) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
    this.bounds = { minX, minY, maxX, maxY };
  }

  buildCentreline(control) {
    const raw = [];
    const n = control.length;
    for (let i = 0; i < n; i += 1) {
      const p0 = control[(i - 1 + n) % n];
      const p1 = control[i];
      const p2 = control[(i + 1) % n];
      const p3 = control[(i + 2) % n];
      const steps = 24;
      for (let s = 0; s < steps; s += 1) raw.push(catmullRom(p0, p1, p2, p3, s / steps));
    }
    // Resample to even spacing so arc length is honest: sample i sits at
    // exactly i * SAMPLE_STEP along the loop, no drift from segment ends.
    const samples = [];
    let dist = 0;
    let prev = raw[0];
    samples.push({ x: prev[0], y: prev[1], dist: 0, angle: 0 });
    let toNext = SAMPLE_STEP;
    for (let i = 1; i <= raw.length; i += 1) {
      const cur = raw[i % raw.length];
      const dx = cur[0] - prev[0];
      const dy = cur[1] - prev[1];
      const segLen = Math.hypot(dx, dy);
      let segStart = 0;
      while (segStart + toNext <= segLen) {
        const t = (segStart + toNext) / segLen;
        dist += SAMPLE_STEP;
        samples.push({ x: prev[0] + dx * t, y: prev[1] + dy * t, dist, angle: 0 });
        segStart += toNext;
        toNext = SAMPLE_STEP;
      }
      toNext -= segLen - segStart;
      prev = cur;
    }
    const totalLength = dist + toNext;
    // Smooth the heading and measure curvature (how sharp the road is here).
    const count = samples.length;
    for (let i = 0; i < count; i += 1) {
      const a = samples[(i - 6 + count) % count];
      const b = samples[(i + 6) % count];
      samples[i].angle = Math.atan2(b.y - a.y, b.x - a.x);
    }
    for (let i = 0; i < count; i += 1) {
      const a0 = samples[(i - 10 + count) % count].angle;
      const a1 = samples[(i + 10) % count].angle;
      let d = a1 - a0;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      samples[i].curve = Math.abs(d);
    }
    samples.totalLength = totalLength;
    return samples;
  }

  /** Centreline point at arc distance `d` (wraps around the loop). */
  pointAt(d) {
    const total = this.length;
    const wrapped = ((d % total) + total) % total;
    const count = this.points.length;
    let idx = Math.floor(wrapped / SAMPLE_STEP);
    if (idx >= count) idx = count - 1;
    const a = this.points[idx];
    const b = this.points[(idx + 1) % count];
    const segLen = idx === count - 1 ? total - a.dist : SAMPLE_STEP;
    const t = clamp((wrapped - a.dist) / segLen, 0, 1);
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      angle: a.angle,
      curve: a.curve,
      index: idx % this.points.length,
      dist: wrapped,
    };
  }

  /**
   * Nearest centreline sample to (x, y), searching a window around the
   * caller's last known index so the lookup stays cheap and never jumps
   * across the track. Returns { index, dist, lateral, onTrack }.
   */
  nearest(x, y, hintIndex) {
    const count = this.points.length;
    const window = 90;
    let best = -1;
    let bestD2 = Infinity;
    for (let k = -window; k <= window; k += 1) {
      const i = (((hintIndex + k) % count) + count) % count;
      const p = this.points[i];
      const dx = p.x - x;
      const dy = p.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = i;
      }
    }
    const p = this.points[best];
    // Signed lateral offset: positive is to the left of travel.
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    const lateral = (x - p.x) * nx + (y - p.y) * ny;
    return {
      index: best,
      dist: p.dist,
      lateral,
      onTrack: Math.abs(lateral) <= this.halfWidth,
      distance: Math.sqrt(bestD2),
    };
  }

  /** Start line point and heading, where the grid lines up. */
  startPoint() {
    return this.pointAt(0);
  }

  /** How far along the track the given sample index sits, in [0, length). */
  distanceOf(index) {
    return this.points[((index % this.points.length) + this.points.length) % this.points.length].dist;
  }
}

/** Clamp a value into the track's drivable corridor for grid placement. */
export function gridSpot(track, row, slot) {
  const start = track.startPoint();
  const back = 34 * row + 18;
  const side = (slot === 0 ? -1 : 1) * (track.halfWidth * 0.42);
  const behind = start.angle + Math.PI;
  const x = start.x + Math.cos(behind) * back - Math.sin(start.angle) * side;
  const y = start.y + Math.sin(behind) * back + Math.cos(start.angle) * side;
  return { x, y, angle: start.angle };
}

export { clamp };
