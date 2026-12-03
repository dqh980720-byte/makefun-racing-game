// Arcade car physics: engine force along the nose, lateral grip that bleeds
// off in a drift, braking, off-track drag, boost pads and nitro. One step
// function per car, shared by the player and the AI.
import { angleDifference, clamp } from './random.js';
import { BOOST_PAD_FORCE, CAR_RADIUS, NITRO_DRAIN, NITRO_MAX } from './config.js';

export const OFFTRACK_DRAG = 1.6;
export const OFFTRACK_GRIP = 0.6;

/**
 * Advance one car by dt seconds.
 * input: { throttle: -1..1 (negative = brake/reverse), steer: -1..1,
 *          handbrake: bool, nitro: bool }
 * Returns events the world cares about: { drifted, boosted, offTrack }.
 */
export function stepCar(car, input, track, dt) {
  const spec = car.spec;
  const events = { drifted: false, boosted: false, offTrack: false };

  const forwardX = Math.cos(car.angle);
  const forwardY = Math.sin(car.angle);
  let forwardSpeed = car.vx * forwardX + car.vy * forwardY;
  let lateralX = car.vx - forwardSpeed * forwardX;
  let lateralY = car.vy - forwardSpeed * forwardY;

  const drifting = input.handbrake && Math.abs(forwardSpeed) > 90;
  const nitroOn = input.nitro && car.nitro > 0 && forwardSpeed > 40;
  car.nitroActive = nitroOn;
  if (nitroOn) car.nitro = Math.max(0, car.nitro - NITRO_DRAIN * dt);
  const topSpeed = spec.topSpeed * (nitroOn ? 1.28 : 1) * (car.boostTimer > 0 ? 1.18 : 1);

  // Engine and brakes.
  if (input.throttle > 0) {
    const accel = spec.accel * (nitroOn ? 1.7 : 1) * (car.boostTimer > 0 ? 1.35 : 1);
    if (forwardSpeed < topSpeed) {
      // The pull fades as the car nears its top speed, but never so much
      // that the drag alone caps it below the top speed.
      forwardSpeed += accel * input.throttle * dt * (1 - 0.55 * Math.max(0, forwardSpeed) / topSpeed);
    }
  } else if (input.throttle < 0) {
    if (forwardSpeed > 30) {
      forwardSpeed += spec.brake * input.throttle * dt;
    } else {
      // Reverse, capped low.
      forwardSpeed = Math.max(-130, forwardSpeed + spec.accel * 0.55 * input.throttle * dt);
    }
  }

  // Steering: sharper at low speed, calmer at full tilt; a drift swings wide.
  const speedFactor = clamp(Math.abs(forwardSpeed) / 240, 0.25, 1);
  const steerRate = spec.steer * spec.handling * (1.25 - 0.55 * speedFactor) * (drifting ? 1.5 : 1);
  const direction = forwardSpeed >= 0 ? 1 : -1;
  car.angle += input.steer * steerRate * direction * dt;
  // A drift also kicks the nose around a touch more, so it reads on screen.
  if (drifting) car.angle += input.steer * 0.55 * dt * direction;

  // Grip: kill lateral velocity. A drift keeps most of it, so the tail slides.
  const gripK = spec.grip * (drifting ? 0.32 : 1) * (car.offTrack ? OFFTRACK_GRIP : 1);
  const gripKeep = Math.exp(-gripK * dt);
  lateralX *= gripKeep;
  lateralY *= gripKeep;
  if (drifting && Math.abs(forwardSpeed) > 140) {
    events.drifted = true;
    car.driftTime += dt;
  } else {
    car.driftTime = 0;
  }

  // Drag and rolling resistance; grass and sand drag much harder.
  const drag = 0.12 + (car.offTrack ? OFFTRACK_DRAG : 0);
  forwardSpeed *= Math.exp(-drag * dt);
  if (Math.abs(forwardSpeed) < 4 && input.throttle === 0) forwardSpeed = 0;

  const nx = Math.cos(car.angle);
  const ny = Math.sin(car.angle);
  car.vx = nx * forwardSpeed + lateralX;
  car.vy = ny * forwardSpeed + lateralY;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);
  car.forwardSpeed = forwardSpeed;

  // Where am I on the circuit, and am I still on the asphalt?
  const near = track.nearest(car.x, car.y, car.trackIndex);
  car.trackIndex = near.index;
  car.lateral = near.lateral;
  car.offTrack = !near.onTrack;
  events.offTrack = car.offTrack;
  const newDist = near.dist;
  // progress is cumulative across laps, so compare against this lap's
  // position on the loop, not the raw total.
  const progMod = ((car.progress % track.length) + track.length) % track.length;
  let delta = newDist - progMod;
  if (delta < -track.length / 2) delta += track.length;
  if (delta > track.length / 2) delta -= track.length;
  car.progress += delta;

  // Boost pads: crossing one fires a shove and a short top-speed bonus.
  if (car.boostCooldown <= 0) {
    for (const pad of track.boostPads) {
      const dx = car.x - pad.x;
      const dy = car.y - pad.y;
      if (dx * dx + dy * dy < 46 * 46) {
        car.boostTimer = 1.1;
        car.boostCooldown = 1.6;
        car.vx += Math.cos(car.angle) * BOOST_PAD_FORCE * dt * 60 * 0.35;
        car.vy += Math.sin(car.angle) * BOOST_PAD_FORCE * dt * 60 * 0.35;
        events.boosted = true;
        break;
      }
    }
  }
  car.boostTimer = Math.max(0, car.boostTimer - dt);
  car.boostCooldown = Math.max(0, car.boostCooldown - dt);
  return events;
}

/** Push two overlapping cars apart and trade a little of their momentum. */
export function resolveCarCollision(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const min = CAR_RADIUS * 2;
  if (dist >= min || dist === 0) return false;
  const push = (min - dist) / 2;
  const nx = dx / dist;
  const ny = dy / dist;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  // Trade velocity along the contact normal, with a small loss (a scrape).
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel < 0) {
    const impulse = -rel * 0.55;
    a.vx -= nx * impulse;
    a.vy -= ny * impulse;
    b.vx += nx * impulse;
    b.vy += ny * impulse;
    a.scrapeTimer = 0.25;
    b.scrapeTimer = 0.25;
    return true;
  }
  return false;
}

/** A fresh car state for the grid. */
export function makeCar(spec, name, color, isPlayer) {
  return {
    spec,
    name,
    color,
    isPlayer: !!isPlayer,
    x: 0,
    y: 0,
    angle: 0,
    vx: 0,
    vy: 0,
    speed: 0,
    forwardSpeed: 0,
    trackIndex: 0,
    lateral: 0,
    progress: 0,
    offTrack: false,
    nitro: NITRO_MAX * 0.5,
    nitroActive: false,
    rubberBand: 0,
    position: 6,
    boostTimer: 0,
    boostCooldown: 0,
    driftTime: 0,
    scrapeTimer: 0,
    lap: 1,
    lapStart: 0,
    lapTimes: [],
    bestLap: Infinity,
    finished: false,
    finishTime: Infinity,
    wrongWayTimer: 0,
    lastProgress: 0,
    skill: 1,
    aggression: 0.5,
    targetLateral: 0,
  };
}

export { angleDifference };
