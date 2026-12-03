// The race itself: the grid, the countdown, laps, positions, nitro
// pickups, skid marks and smoke, the finish and the results table.
// The world owns no drawing and no input — it only simulates.
import { CARS, LAP_COUNT, NITRO_MAX, NITRO_PICKUP, RIVALS, STEP } from './config.js';
import { clamp, makeRandom } from './random.js';
import { Track, gridSpot } from './track.js';
import { makeCar, resolveCarCollision, stepCar } from './physics.js';
import { carAhead, driveAI } from './ai.js';

export const EVENT_FINISH = 1;
export const EVENT_LAP = 2;
export const EVENT_GO = 4;
export const EVENT_BOOST = 8;
export const EVENT_PICKUP = 16;

const COUNTDOWN_SECONDS = 3.6;

/** Build a fresh race on `trackDef` with the player's car `carDef`. */
export function createWorld(trackDef, carDef, seed) {
  const random = makeRandom(seed);
  const world = {
    track: new Track(trackDef),
    seed,
    random,
    cars: [],
    player: null,
    time: 0,
    raceTime: 0,
    countdown: COUNTDOWN_SECONDS,
    state: 'title', // title | countdown | race | done
    raceOver: false,
    resultsAt: 0,
    skids: [],
    smoke: [],
    sparks: [],
    lapFlash: 0,
    lapFlashText: '',
    message: '',
    messageTimer: 0,
    finishOrder: [],
    goEvent: false,
  };

  // The grid: player starts last (6th) so there is always someone to chase.
  const specs = [carDef, ...RIVALS.map((r, i) => CARS[(i + 1) % CARS.length])];
  const entries = [
    { name: 'You', color: carDef.color, spec: carDef, isPlayer: true, skill: 1, aggression: 0.5 },
    ...RIVALS.map((r, i) => ({ name: r.name, color: r.color, spec: specs[i + 1], isPlayer: false, skill: r.skill, aggression: r.aggression })),
  ];
  entries.forEach((entry, i) => {
    const car = makeCar(entry.spec, entry.name, entry.color, entry.isPlayer);
    car.skill = entry.skill;
    car.aggression = entry.aggression;
    const row = Math.floor(i / 2);
    const slot = i % 2;
    const spot = gridSpot(world.track, row, slot);
    car.x = spot.x;
    car.y = spot.y;
    car.angle = spot.angle;
    // A staggered start: rows behind the line so nobody starts overlapped.
    car.progress = -34 * row - 10;
    car.trackIndex = 0;
    car.targetLateral = (random() - 0.5) * world.track.halfWidth * 0.9;
    car.gridSlot = i;
    world.cars.push(car);
    if (entry.isPlayer) world.player = car;
  });
  return world;
}

/** Back to the title screen: a fresh grid, same track and car. */
export function resetWorld(world, trackDef, carDef, seed) {
  const fresh = createWorld(trackDef, carDef, seed);
  Object.keys(fresh).forEach((key) => { world[key] = fresh[key]; });
}

/** Start the countdown. The cars hold still until the lights go green. */
export function startRace(world) {
  world.state = 'countdown';
  world.countdown = COUNTDOWN_SECONDS;
  world.raceTime = 0;
  world.time = 0;
  world.goEvent = false;
}

/** Rank the cars: laps first, then distance along the current lap. */
export function racePositions(world) {
  const order = [...world.cars].sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    const ap = a.lap * world.track.length + Math.max(0, a.progress);
    const bp = b.lap * world.track.length + Math.max(0, b.progress);
    return bp - ap;
  });
  order.forEach((car, i) => { car.position = i + 1; });
  return order;
}

/** One fixed step of the race. `playerInput` drives the player car. */
export function stepWorld(world, playerInput, dt) {
  world.time += dt;
  if (world.lapFlash > 0) world.lapFlash -= dt;
  if (world.messageTimer > 0) {
    world.messageTimer -= dt;
    if (world.messageTimer <= 0) world.message = '';
  }
  let events = 0;

  if (world.state === 'countdown') {
    world.countdown -= dt;
    if (world.countdown <= 0) {
      world.state = 'race';
      world.raceTime = 0;
      world.playerLapStart = 0;
      for (const car of world.cars) car.lapStart = 0;
      events |= EVENT_GO;
      world.goEvent = true;
    }
    return events;
  }
  if (world.state !== 'race') return events;

  world.raceTime += dt;
  const player = world.player;

  // Rubber-band the AI around the player so the field stays close.
  for (const car of world.cars) {
    if (car.isPlayer) continue;
    const playerTotal = (player.lap - 1) * world.track.length + Math.max(0, player.progress);
    const carTotal = (car.lap - 1) * world.track.length + Math.max(0, car.progress);
    car.rubberBand = clamp((playerTotal - carTotal) / 900, -1, 1) * 0.9;
  }

  for (const car of world.cars) {
    let input;
    if (car.isPlayer) input = playerInput;
    else input = driveAI(car, world.track, carAhead(car, world.cars, world.track.length), dt);
    const ev = stepCar(car, input, world.track, dt);
    if (ev.drifted) addSkid(world, car);
    if (ev.boosted) {
      events |= EVENT_BOOST;
      addSparks(world, car);
    }
    if (car.isPlayer && car.offTrack && world.message !== 'OFF TRACK — SLOWING') {
      world.message = 'OFF TRACK — SLOWING';
      world.messageTimer = 1.2;
    }

    // Wrong way: the player is losing progress for a while.
    if (car.isPlayer) {
      if (car.progress < car.lastProgress - 2) car.wrongWayTimer += dt;
      else car.wrongWayTimer = 0;
      car.lastProgress = car.progress;
      if (car.wrongWayTimer > 1.2 && world.message !== 'WRONG WAY!') {
        world.message = 'WRONG WAY!';
        world.messageTimer = 1.5;
      }
    }

    // Stuck off the road: put the car back on the centreline at its
    // progress so a race can never soft-lock in the grass.
    if (car.offTrack && car.speed < 60) car.stuckTimer = (car.stuckTimer ?? 0) + dt;
    else car.stuckTimer = 0;
    if (car.stuckTimer > 3.5) {
      const spot = world.track.pointAt(Math.max(0, car.progress));
      car.x = spot.x;
      car.y = spot.y;
      car.angle = spot.angle;
      car.vx = 0;
      car.vy = 0;
      car.speed = 0;
      car.forwardSpeed = 0;
      car.stuckTimer = 0;
      if (car.isPlayer) {
        world.message = 'BACK ON TRACK';
        world.messageTimer = 1.2;
      }
    }

    // Lap counting: progress grows past each multiple of the track length.
    if (!car.finished && car.progress >= car.lap * world.track.length) {
      car.lap += 1;
      const lapTime = world.raceTime - car.lapStart;
      car.lapTimes.push(lapTime);
      if (lapTime < car.bestLap) car.bestLap = lapTime;
      car.lapStart = world.raceTime;
      if (car.isPlayer) {
        if (car.lap > LAP_COUNT) {
          car.finished = true;
          car.finishTime = world.raceTime;
          world.finishOrder.push(car);
          events |= EVENT_FINISH;
          world.lapFlashText = 'FINISH!';
          world.lapFlash = 2.5;
        } else {
          events |= EVENT_LAP;
          world.lapFlashText = car.lap === LAP_COUNT ? 'FINAL LAP!' : `LAP ${car.lap}/${LAP_COUNT}`;
          world.lapFlash = 1.6;
        }
      } else if (car.lap > LAP_COUNT && !car.finished) {
        car.finished = true;
        car.finishTime = world.raceTime;
        world.finishOrder.push(car);
      }
    }
  }

  // Car-to-car contact.
  for (let i = 0; i < world.cars.length; i += 1) {
    for (let j = i + 1; j < world.cars.length; j += 1) {
      if (resolveCarCollision(world.cars[i], world.cars[j])) {
        addSparks(world, world.cars[i]);
      }
    }
  }

  // Nitro pickups: drive through the ring to refill.
  for (const pickup of world.track.pickups) {
    if (pickup.taken) {
      pickup.respawn -= dt;
      if (pickup.respawn <= 0) pickup.taken = false;
      continue;
    }
    const p = world.track.pointAt(pickup.at);
    for (const car of world.cars) {
      const dx = car.x - p.x;
      const dy = car.y - p.y;
      if (dx * dx + dy * dy < 40 * 40) {
        pickup.taken = true;
        pickup.respawn = 14;
        car.nitro = Math.min(NITRO_MAX, car.nitro + NITRO_PICKUP);
        if (car.isPlayer) events |= EVENT_PICKUP;
        break;
      }
    }
  }

  // Particles fade.
  updateParticles(world, dt);
  racePositions(world);

  // The race ends when the player finishes and the field has had its say,
  // or when everyone is home.
  const allDone = world.cars.every((c) => c.finished);
  if (player.finished && world.raceTime - player.finishTime > 12) {
    world.state = 'done';
    world.resultsAt = world.raceTime;
  } else if (allDone) {
    world.state = 'done';
    world.resultsAt = world.raceTime;
  }
  return events;
}

function addSkid(world, car) {
  const backX = car.x - Math.cos(car.angle) * 16;
  const backY = car.y - Math.sin(car.angle) * 16;
  const nx = -Math.sin(car.angle);
  const ny = Math.cos(car.angle);
  for (const side of [-9, 9]) {
    world.skids.push({ x: backX + nx * side, y: backY + ny * side, life: 5 });
  }
  if (world.skids.length > 900) world.skids.splice(0, world.skids.length - 900);
  if (world.random() < 0.5) {
    world.smoke.push({ x: backX, y: backY, vx: (world.random() - 0.5) * 30, vy: (world.random() - 0.5) * 30, life: 0.7, max: 0.7, size: 10 + world.random() * 8 });
  }
  if (world.smoke.length > 160) world.smoke.splice(0, world.smoke.length - 160);
}

function addSparks(world, car) {
  for (let i = 0; i < 8; i += 1) {
    const a = world.random() * Math.PI * 2;
    const sp = 80 + world.random() * 160;
    world.sparks.push({ x: car.x, y: car.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.35, max: 0.35 });
  }
  if (world.sparks.length > 200) world.sparks.splice(0, world.sparks.length - 200);
}

function updateParticles(world, dt) {
  for (const s of world.smoke) {
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.life -= dt;
    s.size += 22 * dt;
  }
  world.smoke = world.smoke.filter((s) => s.life > 0);
  for (const s of world.sparks) {
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.life -= dt;
  }
  world.sparks = world.sparks.filter((s) => s.life > 0);
  for (const s of world.skids) s.life -= dt * 0.25;
  world.skids = world.skids.filter((s) => s.life > 0);
}

export { STEP };
