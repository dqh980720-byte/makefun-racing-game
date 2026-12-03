// Ember Coast Grand Prix — entry point. Owns the frame loop, the screen
// state machine (title, countdown, race, results), pause and restart, and
// wires the sound engine to the race events. The world simulates; the
// renderer paints; this file only connects them.
import { CARS, STEP, TRACKS, VIEW_HEIGHT, VIEW_WIDTH } from './config.js';
import { SoundEngine } from './audio.js';
import { Input } from './input.js';
import { createWorld, EVENT_BOOST, EVENT_FINISH, EVENT_GO, EVENT_LAP, EVENT_PICKUP, racePositions, resetWorld, startRace, stepWorld } from './world.js';
import { drawHUD, drawRace, drawResults, drawTitle, raceCamera } from './render.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = new Input(canvas);
const sound = new SoundEngine();

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed') ?? 7) || 7;
const shotName = params.get('shot');

let trackDef = TRACKS[0];
let carDef = CARS[0];
let world = createWorld(trackDef, carDef, seed);
let screen = 'title';
let paused = false;
let lastBeepSecond = -1;

const ui = {
  carId: carDef.id,
  button: (id, x, y, w, h) => input.button(id, x, y, w, h),
  isHover: (id) => input.isHover(id),
  onPickTrack: (id) => {
    trackDef = TRACKS.find((t) => t.id === id) ?? TRACKS[0];
    resetWorld(world, trackDef, carDef, seed);
    racePositions(world);
  },
  onPickCar: (id) => {
    carDef = CARS.find((c) => c.id === id) ?? CARS[0];
    ui.carId = carDef.id;
    resetWorld(world, trackDef, carDef, seed);
    racePositions(world);
  },
  onStart: () => {
    sound.ensure();
    startRace(world);
    screen = 'countdown';
  },
  onAgain: () => {
    resetWorld(world, trackDef, carDef, seed + 1);
    racePositions(world);
    startRace(world);
    screen = 'countdown';
  },
  onSetup: () => {
    resetWorld(world, trackDef, carDef, seed);
    racePositions(world);
    screen = 'title';
  },
};

// Screenshot mode: stage one fixed scene and hold it still.
let shotReady = false;
if (shotName) {
  const staged = stageShot(shotName, world);
  screen = staged.screen;
  racePositions(world);
  shotReady = true;
  window.__shotReady = true;
}

racePositions(world);

let lastTime = performance.now();
let accumulator = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const elapsed = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;

  // Global keys.
  if (input.wasPressed('m')) sound.setMuted(!sound.muted);
  if (input.wasPressed('p') && (screen === 'race' || screen === 'countdown')) paused = !paused;
  if (input.wasPressed('r') && (screen === 'race' || screen === 'countdown' || screen === 'done')) {
    resetWorld(world, trackDef, carDef, seed);
    racePositions(world);
    startRace(world);
    screen = 'countdown';
    paused = false;
  }
  if (input.wasPressed('enter') && screen === 'title') ui.onStart();

  if (!paused && !shotName) {
    accumulator += elapsed;
    while (accumulator >= STEP) {
      accumulator -= STEP;
      stepFrame();
    }
  } else if (shotName) {
    // In shot mode the world is already staged; keep the clock honest.
    world.time += elapsed;
  }

  drawFrame(now);
  input.endFrame();
}

function stepFrame() {
  if (screen === 'title' || screen === 'done') {
    // The grid idles on the title screen; the results table is static.
    if (screen === 'title') world.time += STEP;
    return;
  }
  const events = stepWorld(world, input.driveInput(), STEP);
  if (world.state === 'countdown') {
    const second = Math.ceil(world.countdown);
    if (second !== lastBeepSecond && second <= 3 && second >= 1) {
      lastBeepSecond = second;
      sound.countdownBeep(false);
    }
  }
  if (events & EVENT_GO) sound.countdownBeep(true);
  if (events & EVENT_LAP) sound.lapChime();
  if (events & EVENT_BOOST) sound.boostWhoosh();
  if (events & EVENT_PICKUP) sound.lapChime();
  if (events & EVENT_FINISH) sound.finishFanfare();
  if (world.state === 'done') screen = 'done';

  const player = world.player;
  const drifting = player.driftTime > 0.05;
  sound.update(player.speed, player.spec.topSpeed, input.driveInput().throttle, drifting, world.state === 'race');
}

function drawFrame(now) {
  ctx.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  if (screen === 'title') {
    drawTitle(ctx, world, ui);
    return;
  }
  const cam = raceCamera(world);
  drawRace(ctx, world, cam, now);
  if (screen === 'done') {
    drawResults(ctx, world, ui);
    return;
  }
  drawHUD(ctx, world, input);
  if (paused) {
    ctx.fillStyle = 'rgba(8,12,20,0.6)';
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 54px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED', VIEW_WIDTH / 2, VIEW_HEIGHT / 2);
    ctx.font = '20px sans-serif';
    ctx.fillText('Press P to resume · R to restart', VIEW_WIDTH / 2, VIEW_HEIGHT / 2 + 44);
    ctx.textAlign = 'left';
  }
}

window.__game = {
  get world() { return world; },
  get screen() { return screen; },
  get paused() { return paused; },
  get track() { return trackDef; },
  get car() { return carDef; },
  start: () => ui.onStart(),
  reset: (t, c) => {
    if (t) trackDef = TRACKS.find((x) => x.id === t) ?? trackDef;
    if (c) carDef = CARS.find((x) => x.id === c) ?? carDef;
    resetWorld(world, trackDef, carDef, seed);
    racePositions(world);
    screen = 'title';
  },
};

requestAnimationFrame(frame);
