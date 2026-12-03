// All drawing: the track, the cars, the particles, the HUD, the title
// screen and the results table. Nothing here simulates; it only paints
// what the world already decided.
import { CARS, KMH_PER_PXS, LAP_COUNT, NITRO_MAX, TRACKS, VIEW_HEIGHT, VIEW_WIDTH } from './config.js';
import { clamp, formatTime, formatTimeShort, makeRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PLAY = 'race';
export const SCREEN_DONE = 'done';

const decorCache = new Map();

/** Deterministic trees, rocks and grandstands placed off the asphalt. */
function decorationsFor(track) {
  if (decorCache.has(track.def.id)) return decorCache.get(track.def.id);
  const random = makeRandom(track.def.id.length * 977 + 13);
  const items = [];
  const b = track.bounds;
  for (let i = 0; i < 260; i += 1) {
    const x = b.minX - 120 + random() * (b.maxX - b.minX + 240);
    const y = b.minY - 120 + random() * (b.maxY - b.minY + 240);
    const near = track.nearest(x, y, 0);
    if (near.distance < track.halfWidth + 46) continue;
    const roll = random();
    items.push({
      x, y,
      kind: roll < 0.62 ? 'tree' : roll < 0.85 ? 'bush' : 'rock',
      size: 10 + random() * 16,
    });
  }
  decorCache.set(track.def.id, items);
  return items;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** The camera follows the player and pulls back a little with speed. */
export function raceCamera(world) {
  const player = world.player;
  const speedRatio = clamp(player.speed / (player.spec.topSpeed * 1.2), 0, 1);
  const zoom = 0.66 - speedRatio * 0.14;
  let shakeX = 0;
  let shakeY = 0;
  if (player.scrapeTimer > 0) {
    shakeX = (Math.random() - 0.5) * 7;
    shakeY = (Math.random() - 0.5) * 7;
  }
  return {
    x: player.x + shakeX,
    y: player.y + shakeY,
    zoom,
  };
}

/** Fit the whole circuit into a rectangle, for the title overview. */
function overviewTransform(track, x, y, w, h) {
  const b = track.bounds;
  const pad = 90;
  const scale = Math.min(w / (b.maxX - b.minX + pad * 2), h / (b.maxY - b.minY + pad * 2));
  const ox = x + (w - (b.maxX - b.minX) * scale) / 2 - b.minX * scale;
  const oy = y + (h - (b.maxY - b.minY) * scale) / 2 - b.minY * scale;
  return { scale, ox, oy };
}

function traceCentreline(ctx, track) {
  ctx.beginPath();
  const pts = track.points;
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function drawGround(ctx, track, view) {
  ctx.fillStyle = track.def.ground;
  ctx.fillRect(view.x - view.w / 2, view.y - view.h / 2, view.w, view.h);
  // Mown stripes so the grass is not a flat void.
  ctx.fillStyle = track.def.groundAlt;
  const stripe = 130;
  const startX = Math.floor((view.x - view.w / 2) / stripe) * stripe;
  for (let x = startX; x < view.x + view.w / 2; x += stripe * 2) {
    ctx.fillRect(x, view.y - view.h / 2, stripe, view.h);
  }
  for (const d of decorationsFor(track)) {
    if (d.x < view.x - view.w / 2 - 40 || d.x > view.x + view.w / 2 + 40) continue;
    if (d.y < view.y - view.h / 2 - 40 || d.y > view.y + view.h / 2 + 40) continue;
    if (d.kind === 'tree') {
      ctx.fillStyle = '#2c5a2e';
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3f8a3a';
      ctx.beginPath();
      ctx.arc(d.x - d.size * 0.25, d.y - d.size * 0.25, d.size * 0.62, 0, Math.PI * 2);
      ctx.fill();
    } else if (d.kind === 'bush') {
      ctx.fillStyle = '#4c8a3f';
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.size * 0.7, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#8d8d94';
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.size * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawTrackSurface(ctx, track) {
  // Kerb edge, then asphalt, then the centre dashes.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = track.def.edge;
  ctx.lineWidth = track.halfWidth * 2 + 14;
  traceCentreline(ctx, track);
  ctx.stroke();
  ctx.strokeStyle = track.def.asphalt;
  ctx.lineWidth = track.halfWidth * 2;
  traceCentreline(ctx, track);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 30]);
  traceCentreline(ctx, track);
  ctx.stroke();
  ctx.setLineDash([]);

  // Start/finish: a chequered band across the road at the start line.
  const s = track.startPoint();
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(s.angle);
  const w = track.halfWidth * 2;
  const cell = 11;
  for (let ix = -3; ix < 3; ix += 1) {
    for (let iy = 0; iy < Math.ceil(w / cell); iy += 1) {
      ctx.fillStyle = (ix + iy) % 2 === 0 ? '#ffffff' : '#111111';
      ctx.fillRect(ix * cell, -track.halfWidth + iy * cell, cell, cell);
    }
  }
  ctx.restore();

  // Boost pads: cyan chevrons on the asphalt.
  for (const pad of track.boostPads) {
    ctx.save();
    ctx.translate(pad.x, pad.y);
    ctx.rotate(pad.angle);
    ctx.fillStyle = 'rgba(0,229,255,0.85)';
    for (let k = -1; k <= 1; k += 1) {
      ctx.beginPath();
      ctx.moveTo(k * 16 - 8, -26);
      ctx.lineTo(k * 16 + 8, 0);
      ctx.lineTo(k * 16 - 8, 26);
      ctx.lineTo(k * 16 - 2, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Nitro pickups: glowing rings waiting to be driven through.
  for (const pickup of track.pickups) {
    if (pickup.taken) continue;
    const p = track.pointAt(pickup.at);
    const pulse = 1 + Math.sin(Date.now() / 240 + pickup.index) * 0.12;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = 'rgba(255,170,0,0.25)';
    ctx.beginPath();
    ctx.arc(0, 0, 30 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffaa00';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 20 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffdd55';
    ctx.beginPath();
    ctx.moveTo(2, -12);
    ctx.lineTo(-6, 2);
    ctx.lineTo(0, 2);
    ctx.lineTo(-2, 12);
    ctx.lineTo(6, -2);
    ctx.lineTo(0, -2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawSkids(ctx, world) {
  ctx.fillStyle = 'rgba(20,20,20,0.5)';
  for (const s of world.skids) {
    ctx.globalAlpha = clamp(s.life / 5, 0, 0.55);
    ctx.fillRect(s.x - 2.5, s.y - 2.5, 5, 5);
  }
  ctx.globalAlpha = 1;
}

function drawCar(ctx, car, isPlayer, time) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  roundRect(ctx, -17, -11 + 3, 38, 24, 8);
  ctx.fill();
  // Body.
  ctx.fillStyle = car.color;
  roundRect(ctx, -18, -12, 38, 24, 8);
  ctx.fill();
  // Nose and rear wing.
  ctx.fillStyle = car.color;
  ctx.beginPath();
  ctx.moveTo(18, -10);
  ctx.lineTo(26, 0);
  ctx.lineTo(18, 10);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(-21, -13, 5, 26);
  // Windshield and roof.
  ctx.fillStyle = 'rgba(20,30,44,0.85)';
  roundRect(ctx, 2, -8, 12, 16, 4);
  ctx.fill();
  ctx.fillStyle = car.spec.trim ?? '#ffffff';
  ctx.fillRect(-6, -9, 4, 18);
  // Headlights.
  ctx.fillStyle = '#fff8c0';
  ctx.fillRect(22, -8, 3, 4);
  ctx.fillRect(22, 4, 3, 4);
  // Number roundel.
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-8, 0, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#111111';
  ctx.font = 'bold 8px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.gridSlot + 1), -8, 0.5);
  ctx.restore();

  if (isPlayer) {
    // A floating marker so the player's car is never lost in the pack.
    const bob = Math.sin(time / 260) * 3;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(car.x - 8, car.y - 30 + bob);
    ctx.lineTo(car.x + 8, car.y - 30 + bob);
    ctx.lineTo(car.x, car.y - 20 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(car.x, car.y, 24, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (car.boostTimer > 0 || car.nitroActive) {
    ctx.fillStyle = 'rgba(0,229,255,0.5)';
    ctx.beginPath();
    ctx.arc(car.x - Math.cos(car.angle) * 24, car.y - Math.sin(car.angle) * 24, 10 + Math.random() * 6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawParticles(ctx, world) {
  for (const s of world.smoke) {
    ctx.fillStyle = `rgba(230,230,230,${clamp(s.life / s.max, 0, 1) * 0.5})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const s of world.sparks) {
    ctx.fillStyle = `rgba(255,200,60,${clamp(s.life / s.max, 0, 1)})`;
    ctx.fillRect(s.x - 2, s.y - 2, 4, 4);
  }
}

function drawSpeedLines(ctx, world, cam) {
  const player = world.player;
  const ratio = clamp((player.speed - 300) / 260, 0, 1);
  if (ratio <= 0 || world.state !== 'race') return;
  ctx.save();
  ctx.strokeStyle = `rgba(255,255,255,${0.35 * ratio})`;
  ctx.lineWidth = 2;
  const random = makeRandom(Math.floor(world.time * 24));
  for (let i = 0; i < 14; i += 1) {
    const edge = random();
    const along = random();
    const len = 30 + random() * 60;
    let x;
    let y;
    let dx;
    let dy;
    if (edge < 0.25) { x = cam.x - VIEW_WIDTH / cam.zoom / 2 + 20; y = cam.y + (along - 0.5) * (VIEW_HEIGHT / cam.zoom); dx = len; dy = 0; }
    else if (edge < 0.5) { x = cam.x + VIEW_WIDTH / cam.zoom / 2 - 20; y = cam.y + (along - 0.5) * (VIEW_HEIGHT / cam.zoom); dx = -len; dy = 0; }
    else if (edge < 0.75) { x = cam.x + (along - 0.5) * (VIEW_WIDTH / cam.zoom); y = cam.y - VIEW_HEIGHT / cam.zoom / 2 + 20; dx = 0; dy = len; }
    else { x = cam.x + (along - 0.5) * (VIEW_WIDTH / cam.zoom); y = cam.y + VIEW_HEIGHT / cam.zoom / 2 - 20; dx = 0; dy = -len; }
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + dx, y + dy);
    ctx.stroke();
  }
  ctx.restore();
}

/** The race view: world in camera space, then the HUD on top. */
export function drawRace(ctx, world, cam, time) {
  const vw = VIEW_WIDTH / cam.zoom;
  const vh = VIEW_HEIGHT / cam.zoom;
  ctx.save();
  ctx.translate(VIEW_WIDTH / 2, VIEW_HEIGHT / 2);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
  drawGround(ctx, world.track, { x: cam.x, y: cam.y, w: vw, h: vh });
  drawTrackSurface(ctx, world.track);
  drawSkids(ctx, world);
  const sorted = [...world.cars].sort((a, b) => a.y - b.y);
  for (const car of sorted) drawCar(ctx, car, car === world.player, time);
  drawParticles(ctx, world);
  ctx.restore();
  drawSpeedLines(ctx, world, cam);
}

function pill(ctx, x, y, w, h, fill) {
  ctx.fillStyle = fill;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
}

function ordinal(n) {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}

export function drawHUD(ctx, world, input) {
  const player = world.player;
  const pos = player.position ?? 6;
  const lap = Math.min(player.lap, LAP_COUNT);
  ctx.textBaseline = 'alphabetic';

  // Top-left: position, lap, clock.
  pill(ctx, 18, 16, 250, 96, 'rgba(10,14,20,0.72)');
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(ordinal(pos), 34, 62);
  ctx.font = 'bold 20px sans-serif';
  ctx.fillStyle = '#ffd23f';
  ctx.fillText(`/ ${world.cars.length}`, 150, 62);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(`LAP ${lap}/${LAP_COUNT}`, 34, 96);
  ctx.font = '18px sans-serif';
  ctx.fillStyle = '#c8d2dc';
  ctx.fillText(`TIME ${formatTimeShort(world.raceTime)}`, 150, 96);

  // Top-right: speed and nitro.
  pill(ctx, VIEW_WIDTH - 268, 16, 250, 96, 'rgba(10,14,20,0.72)');
  const kmh = Math.round(Math.abs(player.forwardSpeed) * KMH_PER_PXS);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(String(kmh), VIEW_WIDTH - 84, 62);
  ctx.font = 'bold 18px sans-serif';
  ctx.fillStyle = '#ffd23f';
  ctx.fillText('km/h', VIEW_WIDTH - 34, 62);
  ctx.textAlign = 'left';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillStyle = '#c8d2dc';
  ctx.fillText('NITRO [SHIFT]', VIEW_WIDTH - 250, 92);
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  roundRect(ctx, VIEW_WIDTH - 250, 98, 150, 8, 4);
  ctx.fill();
  ctx.fillStyle = player.nitro > 25 ? '#00e5ff' : '#ff9a3c';
  roundRect(ctx, VIEW_WIDTH - 250, 98, 150 * clamp(player.nitro / NITRO_MAX, 0, 1), 8, 4);
  ctx.fill();

  // Best lap, under the clock.
  if (Number.isFinite(player.bestLap)) {
    pill(ctx, 18, 122, 250, 34, 'rgba(10,14,20,0.55)');
    ctx.fillStyle = '#c8d2dc';
    ctx.font = '16px sans-serif';
    ctx.fillText(`BEST LAP ${formatTime(player.bestLap)}`, 34, 145);
  }

  // Minimap, bottom-right, with every car as a dot.
  const mw = 230;
  const mh = 150;
  const mx = VIEW_WIDTH - mw - 18;
  const my = VIEW_HEIGHT - mh - 18;
  pill(ctx, mx - 8, my - 8, mw + 16, mh + 16, 'rgba(10,14,20,0.72)');
  const t = overviewTransform(world.track, mx, my, mw, mh);
  ctx.save();
  ctx.beginPath();
  ctx.rect(mx, my, mw, mh);
  ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  const pts = world.track.points;
  ctx.moveTo(pts[0].x * t.scale + t.ox, pts[0].y * t.scale + t.oy);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x * t.scale + t.ox, pts[i].y * t.scale + t.oy);
  ctx.closePath();
  ctx.stroke();
  for (const car of world.cars) {
    ctx.fillStyle = car === player ? '#ffffff' : car.color;
    ctx.beginPath();
    ctx.arc(car.x * t.scale + t.ox, car.y * t.scale + t.oy, car === player ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    if (car === player) {
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  ctx.restore();

  // Live standings strip, bottom-left.
  const order = [...world.cars].sort((a, b) => (a.position ?? 9) - (b.position ?? 9));
  pill(ctx, 18, VIEW_HEIGHT - 18 - order.length * 26 - 14, 210, order.length * 26 + 14, 'rgba(10,14,20,0.6)');
  ctx.font = '15px sans-serif';
  order.forEach((car, i) => {
    const y = VIEW_HEIGHT - 18 - (order.length - 1 - i) * 26;
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(36, y - 5, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = car === player ? '#ffd23f' : '#e8eef4';
    ctx.font = car === player ? 'bold 15px sans-serif' : '15px sans-serif';
    ctx.fillText(`${i + 1}. ${car.name}`, 50, y);
    if (car.finished) {
      ctx.fillStyle = '#9be29b';
      ctx.fillText(formatTimeShort(car.finishTime), 150, y);
    }
  });

  // Centre flashes: lap banners and warnings.
  if (world.lapFlash > 0) {
    ctx.save();
    ctx.globalAlpha = clamp(world.lapFlash, 0, 1);
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 52px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(world.lapFlashText, VIEW_WIDTH / 2, 190);
    ctx.restore();
  }
  if (world.message) {
    ctx.fillStyle = '#ff5a4e';
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(world.message, VIEW_WIDTH / 2, 250);
  }

  // Countdown lights.
  if (world.state === 'countdown') {
    const lights = world.countdown > 2.6 ? 0 : world.countdown > 1.6 ? 1 : world.countdown > 0.6 ? 2 : 3;
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath();
      ctx.arc(VIEW_WIDTH / 2 - 70 + i * 70, 300, 26, 0, Math.PI * 2);
      ctx.fillStyle = i < lights ? '#ff2e2e' : 'rgba(255,255,255,0.25)';
      ctx.fill();
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    if (lights === 3) {
      ctx.fillStyle = '#7dff6a';
      ctx.font = 'bold 60px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('GO!', VIEW_WIDTH / 2, 400);
    }
  }

  // Pause hint, bottom centre.
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = '14px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('P pause   ·   M sound   ·   R restart   ·   SPACE drift   ·   SHIFT nitro', VIEW_WIDTH / 2, VIEW_HEIGHT - 8);
  void input;
}

/** Title screen: the circuit at a glance, car and track picks, the start. */
export function drawTitle(ctx, world, ui) {
  const track = world.track;
  ctx.fillStyle = '#0d1420';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  // Soft sunset band behind the header.
  const grad = ctx.createLinearGradient(0, 0, 0, 260);
  grad.addColorStop(0, '#ff7a3c');
  grad.addColorStop(0.55, '#c94b6d');
  grad.addColorStop(1, '#0d1420');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_WIDTH, 260);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 58px sans-serif';
  ctx.fillText('EMBER COAST', VIEW_WIDTH / 2, 82);
  ctx.font = 'bold 58px sans-serif';
  ctx.fillStyle = '#ffd23f';
  ctx.fillText('GRAND PRIX', VIEW_WIDTH / 2, 146);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '20px sans-serif';
  ctx.fillText('Six cars. Three laps. One finish line that means something.', VIEW_WIDTH / 2, 182);

  // The circuit, drawn whole, with the grid on it.
  const ox = 60;
  const oy = 210;
  const ow = 560;
  const oh = 420;
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  roundRect(ctx, ox - 12, oy - 12, ow + 24, oh + 24, 14);
  ctx.fill();
  const t = overviewTransform(track, ox, oy, ow, oh);
  ctx.save();
  ctx.beginPath();
  ctx.rect(ox, oy, ow, oh);
  ctx.clip();
  ctx.fillStyle = track.def.ground;
  ctx.fillRect(ox, oy, ow, oh);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = track.def.edge;
  ctx.lineWidth = (track.halfWidth * 2 + 10) * t.scale;
  ctx.beginPath();
  const pts = track.points;
  ctx.moveTo(pts[0].x * t.scale + t.ox, pts[0].y * t.scale + t.oy);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x * t.scale + t.ox, pts[i].y * t.scale + t.oy);
  ctx.closePath();
  ctx.stroke();
  ctx.strokeStyle = track.def.asphalt;
  ctx.lineWidth = track.halfWidth * 2 * t.scale;
  ctx.stroke();
  for (const car of world.cars) {
    ctx.save();
    ctx.translate(car.x * t.scale + t.ox, car.y * t.scale + t.oy);
    ctx.rotate(car.angle);
    ctx.fillStyle = car.color;
    roundRect(ctx, -7, -4.5, 14, 9, 3);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(track.def.name, ox + 4, oy + oh + 28);
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = '15px sans-serif';
  ctx.fillText(track.def.tag, ox + 4, oy + oh + 50);

  // Track picker.
  let y = 232;
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 17px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('TRACK', 680, y - 8);
  TRACKS.forEach((def, i) => {
    const selected = def.id === track.def.id;
    const hit = ui.button(`track-${def.id}`, 680, y, 520, 44);
    if (hit) ui.onPickTrack(def.id);
    ctx.fillStyle = selected ? 'rgba(255,210,63,0.22)' : 'rgba(255,255,255,0.07)';
    roundRect(ctx, 680, y, 520, 44, 8);
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffd23f' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = selected ? 2.5 : 1;
    roundRect(ctx, 680, y, 520, 44, 8);
    ctx.stroke();
    ctx.fillStyle = selected ? '#ffd23f' : '#ffffff';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(def.name, 696, y + 28);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '14px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(def.id === 'coast' ? '3 laps · 6 cars' : '3 laps · 6 cars', 1184, y + 28);
    ctx.textAlign = 'left';
    y += 54;
  });

  // Car picker.
  y += 18;
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText('CAR', 680, y - 8);
  CARS.forEach((car) => {
    const selected = car.id === ui.carId;
    const hit = ui.button(`car-${car.id}`, 680, y, 520, 52, car);
    if (hit) ui.onPickCar(car.id);
    ctx.fillStyle = selected ? 'rgba(255,210,63,0.22)' : 'rgba(255,255,255,0.07)';
    roundRect(ctx, 680, y, 520, 52, 8);
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffd23f' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = selected ? 2.5 : 1;
    roundRect(ctx, 680, y, 520, 52, 8);
    ctx.stroke();
    ctx.fillStyle = car.color;
    roundRect(ctx, 696, y + 14, 34, 22, 6);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(car.name, 744, y + 24);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '14px sans-serif';
    ctx.fillText(`${car.tag}  ·  top ${Math.round(car.topSpeed * KMH_PER_PXS)} km/h`, 744, y + 44);
    y += 62;
  });

  // Start button.
  const startHit = ui.button('start', 680, 600, 520, 58);
  if (startHit) ui.onStart();
  ctx.fillStyle = ui.isHover('start') ? '#ffe066' : '#ffd23f';
  roundRect(ctx, 680, 600, 520, 58, 12);
  ctx.fill();
  ctx.fillStyle = '#1a1200';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('START RACE  ▶', 940, 638);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '15px sans-serif';
  ctx.fillText('WASD / arrows to drive · SPACE drift · SHIFT nitro · boost pads and nitro rings on track', 60, 700);
}

/** Results: the standings, lap times and the way back to another race. */
export function drawResults(ctx, world, ui) {
  ctx.fillStyle = 'rgba(8,12,20,0.82)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  const player = world.player;
  const order = [...world.cars].sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    return (b.lap * 100000 + b.progress) - (a.lap * 100000 + a.progress);
  });
  const playerPlace = order.indexOf(player) + 1;

  ctx.textAlign = 'center';
  ctx.fillStyle = playerPlace === 1 ? '#ffd23f' : '#ffffff';
  ctx.font = 'bold 54px sans-serif';
  ctx.fillText(playerPlace === 1 ? 'YOU WIN!' : `FINISH — ${ordinal(playerPlace)} PLACE`, VIEW_WIDTH / 2, 96);
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = '20px sans-serif';
  ctx.fillText(`${world.track.def.name}  ·  ${LAP_COUNT} laps  ·  your time ${formatTime(player.finishTime)}`, VIEW_WIDTH / 2, 132);

  const x = 300;
  const y0 = 180;
  const rowH = 52;
  ctx.textAlign = 'left';
  order.forEach((car, i) => {
    const y = y0 + i * rowH;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.03)';
    roundRect(ctx, x, y, 680, 44, 8);
    ctx.fill();
    ctx.fillStyle = car === player ? '#ffd23f' : '#ffffff';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(`${i + 1}.`, x + 18, y + 30);
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(x + 78, y + 22, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = car === player ? '#ffd23f' : '#ffffff';
    ctx.font = car === player ? 'bold 22px sans-serif' : '22px sans-serif';
    ctx.fillText(car.name, x + 100, y + 30);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#c8d2dc';
    ctx.font = '18px sans-serif';
    const gap = car.finished ? (i === 0 ? formatTime(car.finishTime) : `+${(car.finishTime - order[0].finishTime).toFixed(3)}`) : `LAP ${Math.min(car.lap, LAP_COUNT)}/${LAP_COUNT}`;
    ctx.fillText(gap, x + 500, y + 30);
    ctx.fillText(Number.isFinite(car.bestLap) ? `best ${formatTime(car.bestLap)}` : '', x + 660, y + 30);
    ctx.textAlign = 'left';
  });

  const againHit = ui.button('again', 300, 560, 330, 56);
  if (againHit) ui.onAgain();
  ctx.fillStyle = ui.isHover('again') ? '#ffe066' : '#ffd23f';
  roundRect(ctx, 300, 560, 330, 56, 12);
  ctx.fill();
  ctx.fillStyle = '#1a1200';
  ctx.font = 'bold 22px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('RACE AGAIN', 465, 596);

  const setupHit = ui.button('setup', 650, 560, 330, 56);
  if (setupHit) ui.onSetup();
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(ctx, 650, 560, 330, 56, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, 650, 560, 330, 56, 12);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.fillText('CHANGE SETUP', 815, 596);
  ctx.textAlign = 'left';
}
