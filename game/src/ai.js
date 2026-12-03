// The AI drivers: chase a point ahead on the centreline, brake early for
// corners, drift only when it helps, and rubber-band so the field stays
// close for a whole race instead of spreading out and dying.
import { angleDifference, clamp } from './random.js';

/** Look this far ahead (px) for the steering target, scaled with speed. */
function lookAhead(car) {
  return 70 + Math.abs(car.forwardSpeed) * 0.5;
}

/** Corner speed the car should hold, from the sharpest bend in view. */
function cornerSpeedLimit(track, car, horizonDist) {
  let worst = 0;
  const steps = 14;
  for (let i = 0; i < steps; i += 1) {
    const d = car.progress + (horizonDist * i) / steps;
    worst = Math.max(worst, track.pointAt(d).curve);
  }
  // curve is the heading change over ~120 px of road; 0.5 rad is a hairpin.
  if (worst < 0.12) return Infinity;
  return clamp(560 - worst * 620, 170, 520);
}

/** One AI decision per step. `rival` is the car ahead to avoid, if any. */
export function driveAI(car, track, rivalAhead, dt) {
  const look = lookAhead(car);
  let target;
  if (car.offTrack) {
    // Off the road: aim at the road itself, not ahead of it, and go slow.
    // The car sits lateral px off the centreline, so pull the target back
    // toward the centre by half that offset.
    target = track.pointAt(car.progress + 40);
    target.x += Math.sin(target.angle) * car.lateral * 0.5;
    target.y -= Math.cos(target.angle) * car.lateral * 0.5;
  } else {
    target = track.pointAt(car.progress + look);
    target.x -= Math.sin(target.angle) * car.targetLateral;
    target.y += Math.cos(target.angle) * car.targetLateral;
  }
  const desired = Math.atan2(target.y - car.y, target.x - car.x);
  const steerAngle = angleDifference(car.angle, desired);
  const steer = clamp(steerAngle * 3.2, -1, 1);

  const limit = cornerSpeedLimit(track, car, look * 1.6);
  let targetSpeed = Math.min(car.spec.topSpeed * car.skill, limit);
  if (car.offTrack) targetSpeed = Math.min(targetSpeed, 200);

  // Rubber-banding: a car far behind the player gets a faster target, a car
  // far ahead gets a slower one. The pack never fully escapes or vanishes.
  if (car.rubberBand !== 0) targetSpeed *= 1 + clamp(car.rubberBand, -0.14, 0.16);

  // Don't ram the car ahead: lift off when closing in fast.
  let throttle = 1;
  if (rivalAhead) {
    const gap = rivalAhead.gap;
    if (gap < 70 && car.forwardSpeed > rivalAhead.car.forwardSpeed + 40) throttle = 0.25;
    if (gap < 42) throttle = -0.4;
  }
  if (car.forwardSpeed > targetSpeed) {
    throttle = car.forwardSpeed > targetSpeed + 90 ? -0.7 : 0;
  }

  // Drift the tight ones: handbrake into a hairpin when carrying speed.
  const handbrake = target.curve > 0.42 && car.forwardSpeed > 300 && Math.abs(steerAngle) > 0.35;
  const nitro = car.nitro > 60 && target.curve < 0.15 && car.forwardSpeed > 200 && car.forwardSpeed < car.spec.topSpeed * 0.9;
  return { throttle, steer, handbrake, nitro };
}

/** Find the nearest car ahead of `car` on the same stretch of track. */
export function carAhead(car, cars, trackLength) {
  let best = null;
  let bestGap = Infinity;
  for (const other of cars) {
    if (other === car || other.finished) continue;
    let gap = other.progress - car.progress;
    if (gap < -trackLength / 2) gap += trackLength;
    if (gap > trackLength / 2) gap -= trackLength;
    if (gap > 0 && gap < bestGap) {
      bestGap = gap;
      best = other;
    }
  }
  if (best === null || bestGap > 320) return null;
  return { car: best, gap: bestGap };
}

/**
 * The screenshot autopilot: drive the player car with the same brain the AI
 * uses, plus a taste for the racing line. It never touches the mouse.
 */
export function driveAutopilot(car, track, cars) {
  const ahead = carAhead(car, cars, track.length);
  const input = driveAI(car, track, ahead, 1 / 60);
  input.nitro = car.nitro > 80 && input.throttle > 0;
  return input;
}
