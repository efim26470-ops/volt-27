import type { Match } from "./sim";
import type { Input, Player } from "./types";

export const formations = [
  "4-3-3",
  "4-4-2",
  "4-2-3-1",
  "4-1-2-1-2",
  "4-2-2-2",
  "4-3-2-1",
  "4-1-4-1",
  "3-4-3",
  "3-5-2",
  "5-3-2",
  "5-4-1",
  "4-1-2-3",
];

type Point = { x: number; z: number };
type Slot = Point & { line: number; wide: boolean; last: boolean };
const clamp = (x: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, x));
const length = (x: number, z: number) => Math.sqrt(x * x + z * z);
const distance = (a: Point, b: Point) => length(a.x - b.x, a.z - b.z);

// Slots are in each team's local coordinate system, rotated 180° at half-time.
// The first and last rows stay recognisable even in asymmetric formations.
const shapes = new Map<string, Slot[]>();
for (const scheme of formations) {
  const rows = scheme.split("-").map(Number);
  const shape: Slot[] = [{ x: -49, z: 0, line: -1, wide: false, last: false }];
  rows.forEach((count, row) => {
    const line = row / (rows.length - 1);
    const last = line === 1;
    const width =
      count === 1
        ? 0
        : count === 2
          ? last
            ? 7
            : 11
          : count === 3
            ? last
              ? 22
              : row === 0
                ? 14
                : rows.length === 3
                  ? 15
                  : 18
            : count === 4
              ? row === 0
                ? 21
                : 24
              : 26;
    for (let j = 0; j < count; j++) {
      const z = count === 1 ? 0 : ((2 * j) / (count - 1) - 1) * width;
      const wide = Math.abs(z) >= 18;
      shape.push({
        x: -30 + 46 * line + (row === 0 && wide ? 3 : last && wide ? -3 : 0),
        z,
        line,
        wide,
        last,
      });
    }
  });
  shapes.set(scheme, shape);
}
function slot(scheme: string, i: number) {
  return (shapes.get(scheme) ?? shapes.get("4-3-3")!)[i % 11]!;
}

export function formation(scheme: string, i: number): Point {
  const { x, z } = slot(scheme, i);
  return { x, z };
}

type Option = { player: Player; eta: number; at: Point };
type Plan = {
  updated: number;
  owner: number;
  dir: number;
  attacking: boolean;
  level: number;
  tempo: number;
  press: number;
  width: number;
  height: number;
  risk: number;
  line: number;
  mates: Player[];
  rivals: Player[];
  first: Option;
  second: Option | undefined;
  zones: Map<number, Point>;
  takeover: number;
  nextChoice: number;
  passTo: number;
};
const brains = new WeakMap<Match, Plan[]>();

function noise(m: Match, p: Player, period: number) {
  let n =
    (m.config.seed +
      Math.imul(p.id + 1, 0x9e3779b1) +
      Math.imul(Math.floor(m.tick / period), 0x165667b1)) |
    0;
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

// First reachable point along the rolling, flying or dribbled ball's path.
export function intercept(
  m: Match,
  p: Player,
  owner: Player | undefined,
): Option {
  const b = m.ball;
  const speed = (5.4 + p.bio.pace * 0.035) * (0.75 + 0.25 * p.stamina);
  const drag = 1.325 * (m.config.weather === "rain" ? 0.78 : 1);
  // Match the ball's horizontal deceleration and curl during the run.
  const air = Math.hypot(b.vx, b.vy, b.vz) * 0.0037;
  const stop = length(b.vx, b.vz) / (2 * drag);
  let x = b.x,
    z = b.z,
    eta = 0;
  for (let i = 1; i <= 14; i++) {
    const t = i * 0.125;
    if (owner) {
      x = b.x + owner.vx * Math.min(t, 0.65);
      z = b.z + owner.vz * Math.min(t, 0.65);
    } else {
      const dt =
        b.y > 0.2 || b.vy > 0.2
          ? t * 0.95
          : Math.min(t, stop) * (1 - (0.5 * Math.min(t, stop)) / (stop || 1));
      const travel = dt / (1 + 0.5 * dt * air);
      const curve =
        (b.spin * 0.0024 * dt * 0.5) / (1 + (b.y > 0.2 ? 0.25 : 1.55) * dt);
      x = b.x + (b.vx - curve * b.vz) * travel;
      z = b.z + (b.vz + curve * b.vx) * travel;
    }
    const lead = Math.min(t, 0.2);
    const gap = length(x - p.x - p.vx * lead, z - p.z - p.vz * lead);
    eta = Math.max(0, (gap - 1) / speed) + lead;
    if (eta < t + 0.05 && b.y + t * (b.vy - 4.9 * t) < 1.9) break;
  }
  return {
    player: p,
    eta,
    at: { x: clamp(x, -52.25, 52.25), z: clamp(z, -33.95, 33.95) },
  };
}

function planFor(m: Match, team: number): Plan {
  let teams = brains.get(m);
  if (!teams) {
    teams = [];
    brains.set(m, teams);
  }
  const old = teams[team];
  const level =
    (team === 0 ? Math.max(m.config.difficulty, 3) : m.config.difficulty) / 6;
  const dir = m.dir(team);
  const owner = m.players[m.owner];
  const attacking = (owner ?? m.players[m.lastTouch])?.team === team;
  const cadence = Math.round(13 - level * 9);
  if (
    old &&
    old.dir === dir &&
    old.owner === m.owner &&
    old.attacking === attacking &&
    m.tick >= old.updated &&
    m.tick - old.updated < cadence
  )
    return old;
  const tac = m.config.tactics[team];
  const late = m.period >= 2 ? clamp(m.time / m.config.half, 0, 1) : 0;
  const deficit = clamp(m.score[1 - team] - m.score[team], -1, 1);
  const urgency = deficit * (0.07 + 0.33 * late * late);
  const tempo = clamp(tac.tempo / 100 + 0.45 * urgency, 0, 1);
  const risk = clamp(0.65 * tempo + 0.18 + urgency, 0, 1);
  const press = clamp(tac.press / 100 + urgency, 0, 1);
  const height = clamp(tac.height / 100 + urgency, 0, 1);
  const width = 0.68 + (0.6 * tac.width) / 100;
  const mates: Player[] = [],
    rivals: Player[] = [];
  let last = -52.5,
    penultimate = -52.5;
  for (const q of m.players) {
    if (q.red) continue;
    if (q.team === team) {
      if (q.i !== 0) mates.push(q);
      continue;
    }
    rivals.push(q);
    const x = q.x * dir;
    if (x > last) {
      penultimate = last;
      last = x;
    } else if (x > penultimate) penultimate = x;
  }
  const line = Math.max(0, m.ball.x * dir, penultimate);
  const options = mates.map((q) => intercept(m, q, owner));
  // Retain a presser until another can arrive perceptibly sooner.
  for (const a of options) {
    if (old?.first.player === a.player) a.eta -= 0.15;
    if (a.player.action === "fall" || a.player.action === "slide")
      a.eta += 0.45;
  }
  options.sort((a, b) => a.eta - b.eta);
  const sameCarrier =
    old &&
    (old.owner === m.owner || (old.owner === -1 && m.lastTouch === m.owner));
  const takeover = sameCarrier ? old.takeover : m.tick;
  const plan: Plan = {
    updated: m.tick,
    owner: m.owner,
    dir,
    attacking,
    level,
    tempo,
    press,
    width,
    height,
    risk,
    line,
    mates,
    rivals,
    first: options[0],
    second: options[1],
    zones: new Map(),
    takeover,
    nextChoice: sameCarrier
      ? old.nextChoice
      : m.tick + Math.round(9 + (1 - level) * 19 + (1 - tempo) * 7),
    passTo: sameCarrier ? old.passTo : -1,
  };
  teams[team] = plan;
  positionLines(m, plan, team);
  return plan;
}

function positionLines(m: Match, a: Plan, team: number) {
  const tac = m.config.tactics[team],
    d = a.dir;
  const bx = m.ball.x * d,
    bz = m.ball.z * d;
  const attack = a.attacking;
  const back = clamp(
    (attack ? -17 + 0.64 * bx : -25 + 0.71 * bx) + (a.height - 0.5) * 14,
    -47,
    21,
  );
  const front = attack
    ? Math.min(47.5, a.line - 1.2, Math.max(back + 30 + 8 * a.risk, bx + 10))
    : clamp(back + 24 + 11 * a.press, -24, 39);
  const squeeze = attack ? 1 : 0.79;
  const reserved = new Set<number>();
  for (const p of a.mates) {
    const s = slot(tac.formation, p.i);
    let x = back + (front - back) * s.line;
    let z = s.z * a.width * squeeze + bz * (s.wide ? 0.14 : 0.23);
    if (attack) {
      if (s.wide && s.line === 0) {
        // Overlap on the ball side, but keep the opposite full-back in cover.
        x +=
          Math.sign(s.z) === Math.sign(bz)
            ? (5 + a.risk * 12) * clamp((bx + 35) / 38, 0, 1)
            : 2;
      }
      if (s.last && s.wide) {
        const inside = clamp((bx - 14) / 27, 0, 1);
        z = z * (1 - inside * 0.64);
        x -= 3 * (1 - inside);
      }
      if (!s.last && s.line > 0 && Math.sign(bz) === Math.sign(s.z)) {
        // One midfielder offers a diagonal return option behind possession.
        x += clamp(bx - 7 - x, -6, 5);
      }
      if (m.runId[team] === p.id) {
        x = Math.min(48, a.line + 0.35);
        z = p.z * d * 0.78;
      }
      x = Math.min(x, a.line - 0.85);
    } else if (s.line < 0.75 && p.id !== a.first.player.id) {
      // Only one defender per runner. Cover goal-side of the projected route.
      let nearest: Player | undefined,
        best = 13;
      for (const q of a.rivals) {
        if (!q.i || reserved.has(q.id) || q.id === m.owner) continue;
        const score =
          length(q.x * d - x, q.z * d - z) + Math.max(0, q.x * d - bx) * 0.28;
        if (score < best) {
          best = score;
          nearest = q;
        }
      }
      if (nearest) {
        reserved.add(nearest.id);
        const weight = bx < -24 ? 0.82 : 0.55;
        x += ((nearest.x + 0.38 * nearest.vx) * d - 2.3 - x) * weight;
        z += ((nearest.z + 0.32 * nearest.vz) * d * 0.91 - z) * weight;
      }
    }
    if (attack && p.id !== m.owner && length(x - bx, z - bz) < 6) {
      z += z > bz ? 6 : -6;
    }
    a.zones.set(p.id, { x: clamp(d * x, -49, 49), z: clamp(d * z, -30, 30) });
  }
}

// Predict lateral interception risk at each defender's closest point on a pass.
// The recipient's current position alone can make a marked pass look safe.
function danger(a: Plan, p: Player, to: Point, speed: number, loft = false) {
  const x = to.x - p.x,
    z = to.z - p.z,
    dist = length(x, z) || 1;
  let worst = 0;
  for (const q of a.rivals) {
    if (q.i === 0) continue;
    const fraction = ((q.x - p.x) * x + (q.z - p.z) * z) / (dist * dist);
    if (fraction < 0.02 || fraction > 1.12) continue;
    const f = Math.min(1, fraction);
    const t = (f * dist) / speed;
    if (loft && f > 0.16 && f < 0.82) continue;
    const drift = Math.min(0.35, t);
    const separation = length(
      q.x + q.vx * drift - (p.x + x * f),
      q.z + q.vz * drift - (p.z + z * f),
    );
    const reach = 1.3 + Math.max(0, t - 0.3) * 4.5;
    worst = Math.max(
      worst,
      clamp((reach + 0.75 - separation) / (reach + 0.15), 0, 1),
    );
  }
  return worst;
}

export function target(m: Match, p: Player, input: Input): Player | undefined {
  const a = planFor(m, p.team);
  if (
    (m.auto || m.controlled[p.team] !== p.id) &&
    a.owner === p.id &&
    a.passTo !== -1
  ) {
    const chosen = m.players[a.passTo];
    if (chosen && !chosen.red && chosen.team === p.team && p.id !== chosen.id)
      return chosen;
  }
  const norm = length(input.x, input.z);
  const dx = norm > 0.12 ? input.x / norm : a.dir,
    dz = norm > 0.12 ? input.z / norm : 0;
  const cross = input.kick === "cross",
    through = input.kick === "through";
  const requested =
    (cross ? 17 : through ? 10 : 5) + (input.power ?? 0.35) * (cross ? 26 : 21);
  const semi = m.config.assist === "semi";
  let best = -Infinity,
    choice: Player | undefined;
  for (const q of m.players) {
    if (q.team !== p.team || q.red || q.id === p.id) continue;
    const x = q.x - p.x,
      z = q.z - p.z,
      d = length(x, z);
    if (d < 1.2) continue;
    const dot = (dx * x + dz * z) / d;
    if (norm > 0.12 && dot < (semi ? 0.65 : 0.12)) continue;
    const utility =
      dot * (semi ? 46 : 22) -
      Math.abs(requested - d) * 0.37 +
      (through ? x * a.dir * 0.17 + q.vx * a.dir * 0.6 : 0) -
      (q.x * a.dir > a.line + 0.08 ? 13 : 0) -
      danger(a, p, q, 18, cross) * (semi ? 2 : 6);
    if (utility > best) {
      best = utility;
      choice = q;
    }
  }
  return choice;
}

function steer(p: Player, goal: Point, run: boolean, stop = 0.24): Input {
  const dx = goal.x - p.x,
    dz = goal.z - p.z,
    d = length(dx, dz);
  if (d < stop) return { x: 0, z: 0 };
  const scale = 1 / Math.max(d, stop * 4);
  return { x: dx * scale, z: dz * scale, sprint: run && d > 1.8 };
}

function carry(m: Match, p: Player, a: Plan): Input {
  const d = a.dir,
    left = 52.5 - d * p.x;
  const goalDist = length(left, p.z);
  const age = (m.tick - a.takeover) / 60;
  let nearest: Player | undefined,
    gap = Infinity;
  for (const q of a.rivals) {
    const dist = distance(q, p);
    if (dist < gap) {
      nearest = q;
      gap = dist;
    }
  }
  if (m.tick >= a.nextChoice) {
    a.nextChoice = m.tick + Math.round(6 + 11 * (1 - a.level));
    const variant = noise(m, p, 23);
    const keeper = m.players[(1 - p.team) * 11];
    const aim =
      keeper && Math.abs(keeper.z) > 0.65
        ? -Math.sign(keeper.z)
        : variant < 0.5
          ? -1
          : 1;
    const open = 1 - danger(a, p, { x: 52.5 * d, z: aim * 2.35 }, 28);
    const angle = Math.max(0, left) / Math.max(1, goalDist);
    const range = 10 + 0.14 * p.bio.shot + 5 * a.risk;
    const shooting =
      angle > 0.37 &&
      goalDist < range &&
      (goalDist < 12 ||
        (open > 0.5 && (age > 0.6 || gap < 3.6 || variant < 0.34)) ||
        (age > 1.6 && goalDist < 19));
    if (shooting) {
      const chip = keeper && 52.5 - keeper.x * d > 6 && goalDist > 12;
      const power = clamp(
        0.24 + goalDist * 0.016 + (variant - 0.48) * 0.14,
        0.28,
        0.84,
      );
      const z =
        aim * (0.74 + 0.21 * a.level) + (variant - 0.5) * 0.49 * (1 - a.level);
      return {
        x: d,
        z,
        kick: chip
          ? "chip"
          : Math.abs(p.z) > 7
            ? "curve"
            : goalDist > 21
              ? "power"
              : "shoot",
        power,
      };
    }
    const underPressure = clamp((6 - gap) / 4, 0, 1);
    const wantPass = underPressure * 11 + Math.min(11, age * (2 + 3 * a.tempo));
    let best = 20 - wantPass + (goalDist < 16 && angle > 0.6 ? 6 : 0);
    let choice: Input | undefined;
    for (const q of a.mates) {
      if (q === p || q.x * d > a.line + 0.04 || q.action === "fall") continue;
      const dist = distance(p, q);
      if (dist < 4 || dist > 41) continue;
      const forward = (q.x - p.x) * d;
      const inBox = q.x * d > 34 && Math.abs(q.z) < 13;
      const cross = (left < 21 && Math.abs(p.z) > 15 && inBox) || dist > 28;
      const through =
        !cross &&
        forward > 3 &&
        q.vx * d > 1 &&
        a.line - q.x * d < 8 &&
        52.5 - q.x * d > 9;
      const t = Math.min(0.77, dist / 19);
      const future = {
        x: q.x + q.vx * t + (through ? 4 * d : 0),
        z: q.z + q.vz * t,
      };
      let free = 8;
      for (const r of a.rivals) free = Math.min(free, distance(r, future));
      const risk = danger(a, p, future, cross ? 15 : 18, cross);
      const angleGain = goalDist - length(52.5 - q.x * d, q.z);
      const style = through ? 2.75 * a.risk : cross && inBox ? 4 : 0;
      const value =
        free * 0.92 +
        (noise(m, q, 30) - 0.5) * (1 - a.level) * 9 +
        angleGain * (0.42 + 0.4 * a.risk) +
        style -
        (10 + 8 * a.level) * risk -
        Math.max(0, dist - 16) * (0.29 + (100 - p.bio.pass) * 0.006) +
        (inBox ? 2.5 : 0);
      if (value > best) {
        best = value;
        a.passTo = q.id;
        choice = {
          x: (q.x - p.x) / dist,
          z: (q.z - p.z) / dist,
          kick: cross ? "cross" : through ? "through" : "pass",
          power: clamp((dist - 4) / (cross ? 32 : 25), 0.2, 0.98),
        };
      }
    }
    if (choice) return choice;
  }
  // Seek a clear shoulder to run past. Recover inward before reaching the byline.
  const goal = left < 11 ? 0 : p.z * 0.38;
  let x = clamp((left - 2.8) / 6, -0.65, 1),
    z = clamp((goal - p.z) / Math.max(5, left * 0.55), -1.6, 1.6);
  if (nearest && gap < 6 && (nearest.x - p.x) * d > -0.7) {
    const side =
      Math.abs(p.z) > 21 ? -Math.sign(p.z) : nearest.z > p.z ? -1 : 1;
    z += side * (6 - gap) * 0.28;
    x *= 0.85;
  }
  const norm = length(x, z) || 1;
  return {
    x: (d * x) / norm,
    z: z / norm,
    sprint: gap > 4 && left > 10 && p.stamina > 0.23,
    skill: gap < 2.8 && p.bio.dribble >= 79 && m.tick % 81 === p.id,
  };
}

// One designated interceptor, one supporting player. The remaining players keep
// the team's shape, even when possession has not yet been established.
export function decide(m: Match, p: Player): Input {
  if (p.red || p.i === 0) return { x: 0, z: 0 };
  const a = planFor(m, p.team);
  if (p.id === m.owner) return carry(m, p, a);
  const zone = a.zones.get(p.id)!;
  const gap = distance(m.ball, p);
  if (m.owner === -1) {
    // When the goalkeeper has an uncontested pass coming, hold the back line.
    if (
      a.attacking &&
      m.received >= 0 &&
      m.players[m.received].i === 0 &&
      gap > 4
    )
      return steer(p, zone, false);
    const receiving = a.attacking && m.received === p.id;
    if (a.first.player === p || receiving) {
      const interception =
        a.first.player === p ? a.first : intercept(m, p, undefined);
      if (
        (!receiving && p.id !== m.lastTouch) ||
        interception.eta < 2.8 ||
        gap < 12
      ) {
        return steer(p, interception.at, true, 0.1);
      }
    }
  } else if (!a.attacking) {
    const support = a.second?.player === p;
    const helper =
      m.pressing[p.team] &&
      (a.first.player.id === m.controlled[p.team]
        ? support
        : a.first.player === p);
    if (
      a.first.player === p ||
      (support && (helper || (a.press > 0.76 && gap < 10)))
    ) {
      const highPress =
        gap < 9 + a.press * 24 || m.ball.x * a.dir < 0 || helper;
      if (highPress) {
        const aim = support ? a.second!.at : a.first.at;
        const approach = steer(
          p,
          { x: aim.x - a.dir * 0.35, z: aim.z },
          gap < 10 || p.stamina > 0.22,
          0.1,
        );
        const wait = Math.round(36 - 20 * a.level);
        const ready = m.tick - a.takeover > Math.round(15 - 12 * a.level);
        if (
          ready &&
          gap < 1.9 &&
          ((m.tick + p.id * 11) % wait < 3 || gap < 1.07)
        ) {
          approach.tackle = true;
        } else if (
          ready &&
          gap > 2 &&
          gap < 2.65 &&
          p.yellow === 0 &&
          p.x * a.dir > -34 &&
          (m.ball.x - p.x) * a.dir > 0 &&
          (m.tick + 17 * p.id) % 107 === 0
        ) {
          approach.slide = true;
        }
        return approach;
      }
    } else if (support && gap < 14) {
      // Hold the most dangerous inside passing lane without doubling up.
      return steer(
        p,
        { x: m.ball.x - a.dir * 5.5, z: m.ball.z * 0.71 + zone.z * 0.16 },
        false,
        0.6,
      );
    }
  }
  const sprint =
    m.runId[p.team] === p.id || (distance(p, zone) > 12 && p.stamina > 0.33);
  return steer(p, zone, sprint, 0.55);
}
