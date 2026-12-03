// Ember Coast Grand Prix — configuration: the world, the cars, the tracks.
// Every number here is a gameplay choice, not a copy of another game's data.
export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 720;
export const STEP = 1 / 60;
export const LAP_COUNT = 3;
export const AI_COUNT = 5;
export const CAR_RADIUS = 15;

/** Pixels per second shown as one kilometre per hour on the speedometer. */
export const KMH_PER_PXS = 0.55;

/** The three cars the player can pick. Each one really drives differently. */
export const CARS = [
  {
    id: 'comet',
    name: 'Comet S',
    tag: 'Balanced all-rounder',
    color: '#e8442e',
    trim: '#ffd23f',
    topSpeed: 470,
    accel: 330,
    brake: 620,
    grip: 8.5,
    steer: 2.75,
    handling: 1.0,
  },
  {
    id: 'falcon',
    name: 'Falcon GT',
    tag: 'Top speed, late braking',
    color: '#2e6fe8',
    trim: '#e8f2ff',
    topSpeed: 530,
    accel: 265,
    brake: 700,
    grip: 7.6,
    steer: 2.45,
    handling: 0.9,
  },
  {
    id: 'terrier',
    name: 'Terrier R',
    tag: 'Grip and cornering',
    color: '#17a34a',
    trim: '#d8ffe6',
    topSpeed: 415,
    accel: 395,
    brake: 560,
    grip: 10.5,
    steer: 3.15,
    handling: 1.15,
  },
];

/** The AI field. Names, colours and skill are original to this game. */
export const RIVALS = [
  { name: 'Vera', color: '#f28c1e', skill: 0.97, aggression: 0.55 },
  { name: 'Kito', color: '#8e44ad', skill: 0.93, aggression: 0.7 },
  { name: 'Mara', color: '#0fb5b1', skill: 0.9, aggression: 0.45 },
  { name: 'Juno', color: '#e8c832', skill: 0.86, aggression: 0.8 },
  { name: 'Rook', color: '#e86aa8', skill: 0.82, aggression: 0.6 },
];

/**
 * Tracks. Control points are the spine of each circuit; the track builder
 * turns them into a smooth closed loop. Width is the drivable half-width.
 */
export const TRACKS = [
  {
    id: 'coast',
    name: 'Ember Coast',
    tag: 'Seaside loop — hairpin, S-curves, long straight',
    ground: '#3f7d44',
    groundAlt: '#356b39',
    sand: '#d9c27a',
    asphalt: '#3a3f46',
    edge: '#e8e8e8',
    points: [
      [300, 900], [420, 620], [760, 430], [1180, 400], [1560, 470],
      [1900, 700], [2150, 950], [2080, 1280], [1760, 1480], [1380, 1420],
      [1150, 1180], [900, 1380], [560, 1400], [330, 1200],
    ],
    halfWidth: 62,
    boostPads: [0.22, 0.58],
    pickups: [0.08, 0.35, 0.47, 0.72, 0.9],
  },
  {
    id: 'harbor',
    name: 'Harbor Lights',
    tag: 'Tight street circuit — chicanes reward early braking',
    ground: '#4a4a55',
    groundAlt: '#41414c',
    sand: '#8a7a5a',
    asphalt: '#33373e',
    edge: '#ffd23f',
    points: [
      [420, 500], [900, 420], [1400, 460], [1850, 520], [2050, 800],
      [1900, 1080], [2050, 1320], [1700, 1460], [1250, 1380], [1050, 1150],
      [700, 1240], [450, 1080], [560, 780],
    ],
    halfWidth: 54,
    boostPads: [0.3, 0.75],
    pickups: [0.12, 0.4, 0.66, 0.85],
  },
  {
    id: 'summit',
    name: 'Summit Ridge',
    tag: 'Fast mountain sweepers — carry speed, trust the grip',
    ground: '#5a6e52',
    groundAlt: '#4e6047',
    sand: '#b9a06a',
    asphalt: '#3d4148',
    edge: '#ffffff',
    points: [
      [350, 800], [650, 480], [1100, 380], [1650, 420], [2100, 620],
      [2250, 1000], [1950, 1350], [1450, 1500], [950, 1450], [500, 1250],
    ],
    halfWidth: 68,
    boostPads: [0.18, 0.5, 0.82],
    pickups: [0.05, 0.28, 0.6, 0.95],
  },
];

export const NITRO_MAX = 100;
export const NITRO_PICKUP = 45;
export const NITRO_DRAIN = 55;
export const BOOST_PAD_FORCE = 620;
