// Course layout for Glass Joystick — Prism Run (first-person sky balance).
// Everything here is deterministic: the same shards, storm mines and gusts
// appear every run so players can learn the route and chase a clean score.

export const FINISH_DIST = 2200;
export const SECTOR_LEN = FINISH_DIST / 3;

export const MAX_X = 22;
export const MIN_Y = -5.5;
export const MAX_Y = 9;

export const SHARD_POINTS = 60;
export const CHAIN_WINDOW = 4.2;
export const CHAIN_MAX = 5;

export const SECTORS = [
  { id: 1, name: 'CLEAR SKY', start: 0, end: SECTOR_LEN, turbulence: 0.9 },
  { id: 2, name: 'CROSSWIND', start: SECTOR_LEN, end: SECTOR_LEN * 2, turbulence: 2.0 },
  { id: 3, name: 'PRISM STORM', start: SECTOR_LEN * 2, end: FINISH_DIST, turbulence: 3.1 },
];

// Base forward speed (m/s) ramps gently from 24 to 34 across the run.
export function speedAt(dist) {
  const t = Math.max(0, Math.min(1, dist / FINISH_DIST));
  return 24 + t * 10;
}

export function sectorIndexAt(dist) {
  if (dist < SECTORS[0].end) return 0;
  if (dist < SECTORS[1].end) return 1;
  return 2;
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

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

// ---------- Wind gusts ----------
// wx = joystick-equivalent equilibrium roll offset in degrees (+ leans right).
// wy = joystick-equivalent equilibrium pitch offset in degrees (+ lifts the nose / climbs).
// A 20° gust pushes the platform as hard as holding the stick 20/55 of the way.
function makeGust(s, wx, wy, dur) {
  const ax = Math.abs(wx);
  const ay = Math.abs(wy);
  let name;
  if (ax > ay * 1.35) name = 'CROSSWIND';
  else if (ay > ax * 1.35) name = wy > 0 ? 'UPDRAFT' : 'DOWNDRAFT';
  else name = wx > 0 ? (wy > 0 ? 'GALE' : 'SQUALL') : (wy > 0 ? 'GALE' : 'SQUALL');
  const parts = [];
  if (wx > 4) parts.push('RIGHT');
  else if (wx < -4) parts.push('LEFT');
  if (wy > 4) parts.push('UP');
  else if (wy < -4) parts.push('DOWN');
  return {
    s,
    wx,
    wy,
    dur,
    name,
    dirText: parts.length ? `PUSHING ${parts.join(' + ')}` : 'CROSSWIND',
    // CSS rotation so a right-pointing arrow glyph points along (wx, wy-up).
    arrowDeg: (Math.atan2(-wy, wx) * 180) / Math.PI,
    mag: Math.hypot(wx, wy),
    id: -1,
  };
}

export const GUSTS = [
  // Sector 1 — Clear Sky: readable gusts, all inside the 28° safe zone, but
  // strong enough to shove a level deck toward the danger line.
  makeGust(145, 21, 0, 2.2),
  makeGust(385, -19, 10, 2.4),
  makeGust(580, 18, -11, 2.4),
  // Sector 2 — Crosswind: gusts cross the fall limit, so they must be countered.
  makeGust(775, -29, 0, 2.6),
  makeGust(955, 25, 11, 2.6),
  makeGust(1135, 0, -28, 2.4),
  makeGust(1305, 26, -10, 2.6),
  // Sector 3 — Prism Storm: storm-force gusts, diagonal combos, gyro-lock territory.
  // Total strength stays under ~33 so a counter-steer always leaves a little
  // stick travel for touching up your line.
  makeGust(1485, 34, 0, 2.7),
  makeGust(1650, -30, 13, 2.8),
  makeGust(1795, 27, -18, 2.8),
  makeGust(1945, 0, -34, 2.6),
  makeGust(2070, -30, -12, 2.6),
].map((g, i) => ({ ...g, id: i }));

// ---------- Light shards ----------
function buildShards() {
  const rand = mulberry32(0x51a7d);
  const rng = (a, b) => a + rand() * (b - a);
  const shards = [];
  let id = 0;
  const push = (s, x, y, gold = false) => {
    shards.push({
      id: id++,
      s: Math.round(s),
      x: +clamp(x, -7.2, 7.2).toFixed(2),
      y: +clamp(y, -2.8, 4.4).toFixed(2),
      gold,
    });
  };

  // Opening line right in front of the spawn point.
  push(70, 0, 0.5);
  push(100, 0, 0.5);
  push(130, 0, 0.5);

  let s = 190;
  let cx = 0;
  let cy = 0.5;
  let block = 0;

  // Patterns are tuned around the safe lean envelope: a comfortable lateral
  // step between shards is ~2.5 m per 27 m of flight, and ~1.6 m vertically.
  // Stop early enough that the longest block (a 5-shard sweep, 100 m) always
  // finishes with clear air before the fixed final approach line at -96 m.
  while (s < FINISH_DIST - 230) {
    const kind = block % 4;

    if (kind === 0) {
      // Straight line of 3 with a gentle shift.
      cx = clamp(cx + rng(-2.2, 2.2), -5.4, 5.4);
      cy = clamp(cy + rng(-1.6, 1.6), -2.0, 3.2);
      for (let i = 0; i < 3; i++) push(s + i * 28, cx, cy, i === 2 && block % 8 === 0);
      s += 3 * 28 + 22;
    } else if (kind === 1) {
      // Slalom: an S-curve around the current lane. Every step is one amp.
      const side = rand() < 0.5 ? 1 : -1;
      const amp = rng(1.9, 2.5);
      const baseX = clamp(cx + rng(-1.3, 1.3), -3.5, 3.5);
      const baseY = clamp(cy + rng(-1.1, 1.1), -2.0, 2.9);
      const offs = [0, side * amp, 0, -side * amp];
      for (let i = 0; i < 4; i++) {
        push(s + i * 26, baseX + offs[i], baseY + (i % 2 === 1 ? 0.35 : 0), i === 2 && block % 6 === 1);
      }
      cx = baseX;
      cy = baseY + 0.25;
      s += 4 * 26 + 20;
    } else if (kind === 2) {
      // Vertical arc: climb or dive over a crystal hump.
      const dirY = rand() < 0.5 ? 1 : -1;
      const x = clamp(cx + rng(-1.8, 1.8), -5.2, 5.2);
      const baseY = dirY > 0 ? clamp(cy + rng(-0.6, 0.4), -2.2, 1.2) : clamp(cy + rng(-0.4, 0.6), -0.4, 3.4);
      const shape = [0, 1.5, 2.4, 1.4];
      for (let i = 0; i < 4; i++) {
        push(s + i * 27, x, clamp(baseY + dirY * shape[i], -2.8, 4.2), i === 2 && block % 6 === 2);
      }
      cx = x;
      cy = clamp(baseY + dirY * 1.4, -2.4, 3.4);
      s += 4 * 27 + 20;
    } else {
      // Sweep: a five-shard diagonal run across the deck lane.
      const dir = rand() < 0.5 ? 1 : -1;
      let x0 = clamp(cx + rng(-1.4, 1.4), -3.2, 3.2);
      x0 = dir > 0 ? Math.min(x0, 0.6) : Math.max(x0, -0.6);
      const y0 = clamp(cy + rng(-1.0, 1.0), -1.6, 2.8);
      for (let i = 0; i < 5; i++) {
        push(
          s + i * 25,
          x0 + dir * i * 1.6,
          clamp(y0 + Math.sin(i * 1.05) * 0.7, -2.6, 4.2),
          i === 4 && block % 8 === 7
        );
      }
      cx = clamp(x0 + dir * 4 * 1.6, -6.6, 6.6);
      cy = clamp(y0 + Math.sin(4 * 1.05) * 0.7, -2.2, 3.2);
      s += 5 * 25 + 22;
    }
    block++;
  }

  // A calm final approach line leading into the Spire.
  const tail = FINISH_DIST - 96;
  push(tail, -1.4, 0.4);
  push(tail + 27, -0.7, 0.4);
  push(tail + 54, 0, 0.4, true);

  return shards;
}

// ---------- Storm mines ----------
function buildMines(shards) {
  const rand = mulberry32(0xbadc0de);
  const mines = [];
  let s = 255;
  let id = 0;
  while (s < FINISH_DIST - 80) {
    let x = 0;
    let y = 0;
    let ok = false;
    for (let guard = 0; guard < 80 && !ok; guard++) {
      x = (rand() * 2 - 1) * 9.2;
      y = -2.9 + rand() * 6.6;
      ok = true;
      for (const sh of shards) {
        if (Math.abs(sh.s - s) < 34 && Math.hypot(sh.x - x, sh.y - y) < 5.0) {
          ok = false;
          break;
        }
      }
      // Don't sit dead centre right on top of the opening route.
      if (Math.abs(x) < 2.2 && Math.abs(y) < 1.2) ok = false;
    }
    if (ok) mines.push({ id: id++, s: Math.round(s), x: +x.toFixed(2), y: +y.toFixed(2) });
    s += 118 + rand() * 46;
  }
  return mines;
}

export const SHARDS = buildShards();
export const MINES = buildMines(SHARDS);

export const GOLD_COUNT = SHARDS.filter((s) => s.gold).length;
