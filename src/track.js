// Track layout and deterministic prop placement for Glass Joystick.
export const GATE_RADIUS = 4.65;
export const FINISH_S = 2320;
export const TRACK_END = 2440;

export function trackX(s) {
  return 10 * Math.sin(s * 0.0052) + 3.6 * Math.sin(s * 0.011 + 1.1);
}

export function trackY(s) {
  return 2.0 * Math.sin(s * 0.0075 + 0.3) + 0.8 * Math.sin(s * 0.019);
}

export const GATES = [
  { s: 210, x: 0.0, y: 0.0 },
  { s: 360, x: -5.2, y: 1.6 },
  { s: 510, x: 5.2, y: -1.2 },
  { s: 660, x: 0.5, y: 2.8 },
  { s: 810, x: -6.0, y: -1.6 },
  { s: 960, x: 5.8, y: 1.8 },
  { s: 1110, x: 0.0, y: 0.2 },
  { s: 1260, x: -5.6, y: 2.4 },
  { s: 1410, x: 5.4, y: -2.2 },
  { s: 1560, x: -3.2, y: 0.8 },
  { s: 1710, x: 4.6, y: 2.2 },
  { s: 1860, x: -5.2, y: -2.2 },
  { s: 2010, x: 3.4, y: 1.4 },
  { s: 2160, x: 0.0, y: 0.0 },
];

export const START_TIME = 24;
export const GATE_TIME_BONUS = 1.6;
export const PERFECT_RADIUS = 1.85;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Build light shards and obsidian spike clusters along each gate-to-gate leg.
function buildProps() {
  const rand = mulberry32(7341);
  const orbs = [];
  const obstacles = [];
  let prev = { s: 24, x: 0, y: 0 };

  for (let i = 0; i < GATES.length; i++) {
    const gate = GATES[i];
    const span = gate.s - prev.s;
    const lineX = gate.x - prev.x;
    const lineY = gate.y - prev.y;

    // Three guiding shards trace a gentle S-line into every gate.
    const orbTs = [0.3, 0.55, 0.8];
    const orbSide = [1.5, -1.5, 0.9];
    for (let k = 0; k < 3; k++) {
      const t = orbTs[k];
      let x = prev.x + lineX * t + orbSide[k] * (i % 2 === 0 ? 1 : -1);
      let y = prev.y + lineY * t + (k === 1 ? 0.8 : -0.35) * (i % 2 === 0 ? 1 : -1);
      x = clamp(x, -8.6, 8.6);
      y = clamp(y, -3.1, 4.6);
      orbs.push({ s: prev.s + span * (t + 0.015), x, y });
    }

    // Two obsidian clusters sit off the racing line in every leg.
    const sideA = i % 2 === 0 ? 1 : -1;
    const obsTs = [0.4, 0.7];
    for (let k = 0; k < 2; k++) {
      const t = obsTs[k];
      const side = k === 0 ? sideA : -sideA;
      const pathX = prev.x + lineX * t;
      const pathY = prev.y + lineY * t;
      const yNudge = k === 0 ? 1.5 : -1.4;
      let x = pathX + side * (5.4 + rand() * 1.6);
      let y = pathY + yNudge + (rand() - 0.5) * 1.6;
      // Keep clusters inside the flyable corridor and a little way from the line.
      if (Math.abs(x) > 9.2) x = Math.sign(x) * 9.2;
      if (Math.abs(x - pathX) < 4.2) x = pathX + side * 4.6;
      x = clamp(x, -9.2, 9.2);
      y = clamp(y, -3.2, 4.9);
      obstacles.push({ s: prev.s + span * (t + 0.035), x, y, radius: 1.95, seed: rand() * 1000 });
    }

    prev = { s: gate.s, x: gate.x, y: gate.y };
  }

  // A final pair guards the approach to the Prism Core.
  obstacles.push({ s: FINISH_S - 92, x: -6.4, y: 2.6, radius: 1.95, seed: 311 });
  obstacles.push({ s: FINISH_S - 92, x: 6.4, y: -2.2, radius: 1.95, seed: 733 });
  const coreOrbs = [
    { s: FINISH_S - 122, x: -1.5, y: 0.4 },
    { s: FINISH_S - 66, x: 0.0, y: 0.0 },
    { s: FINISH_S - 34, x: 0.0, y: 0.0 },
  ];
  orbs.push(...coreOrbs);
  orbs.sort((a, b) => a.s - b.s);
  obstacles.sort((a, b) => a.s - b.s);
  return { orbs, obstacles };
}

export const PROPS = buildProps();
