// Screenshot scenes: each one plays the real rules forward from a fresh
// race for a fixed time, steered by the same autopilot brain the AI uses,
// so the frame is what a short game really looks like and the same seed
// always gives the same frame. ?shot=title|race|drift|finish
import { STEP } from './config.js';
import { driveAutopilot } from './ai.js';
import { EVENT_FINISH, resetWorld, startRace, stepWorld } from './world.js';
import { SCREEN_COUNTDOWN, SCREEN_DONE, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const RACE_SECONDS = 38;
const DRIFT_SECONDS = 20;
const FINISH_LIMIT_SECONDS = 300;
const SAMPLE = STEP;

/** Drive the player with the autopilot for `seconds` of race time. */
function autopilotRace(world, seconds) {
  startRace(world);
  let events = 0;
  const steps = Math.floor(seconds / SAMPLE);
  for (let i = 0; i < steps; i += 1) {
    events |= stepWorld(world, driveAutopilot(world.player, world.track, world.cars), SAMPLE);
    if (world.state === 'done') break;
  }
  return events;
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * The game calls this when the page loads with ?shot=<name>.
 */
export function stageShot(name, world) {
  if (name === 'race') {
    autopilotRace(world, RACE_SECONDS);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'drift') {
    // Run until the player reaches a sharp bend, then hold the handbrake
    // through it so the shot catches a real drift with smoke and skids.
    startRace(world);
    let drifted = false;
    for (let i = 0; i < DRIFT_SECONDS / SAMPLE; i += 1) {
      const ahead = world.track.pointAt(world.player.progress + 260);
      const input = driveAutopilot(world.player, world.track, world.cars);
      if (!drifted && ahead.curve > 0.38 && world.player.forwardSpeed > 260) {
        drifted = true;
      }
      if (drifted && world.player.driftTime < 0.7) {
        input.handbrake = true;
        input.throttle = 1;
      }
      stepWorld(world, input, SAMPLE);
      if (drifted && world.player.driftTime >= 0.7) break;
      if (world.state === 'done') break;
    }
    return { screen: SCREEN_PLAY };
  }
  if (name === 'finish') {
    const events = autopilotRace(world, FINISH_LIMIT_SECONDS);
    void events;
    if (world.state !== 'done') {
      // The autopilot should have finished; if it has not, force the
      // results table from the current standings so the shot still shows
      // a completed race.
      world.state = 'done';
    }
    return { screen: SCREEN_DONE };
  }
  // Default: the title screen, grid lined up behind the circuit overview.
  resetWorld(world, world.track.def, world.player.spec, world.seed);
  return { screen: SCREEN_TITLE };
}

export { EVENT_FINISH };
