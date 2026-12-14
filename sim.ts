import type { Ball, Config, Player, Result, Stats, Input, Kick } from "./types";
import { DT, BALL, flight, clamp, type Boundary } from "./physics";
import { decide, formation, target, intercept } from "./ai";

const idle: Input = { x: 0, z: 0 };
const distance = (p: { x: number; z: number }, q: { x: number; z: number }) =>
  Math.hypot(p.x - q.x, p.z - q.z);
const blank = (): Stats => ({
  shots: 0,
  onTarget: 0,
  passes: 0,
  completed: 0,
  saves: 0,
  possession: 0,
  corners: 0,
  fouls: 0,
  offsides: 0,
});
const zero = (): Ball => ({
  x: 0,
  y: BALL.radius,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  spin: 0,
});
const kicks: Kick[] = ["shoot", "chip", "curve", "power"];
type Restart =
  | "kickoff"
  | "throw"
  | "corner"
  | "out"
  | "free"
  | "penalty"
  | "attack";
const restartNames: Record<Restart, string> = {
  kickoff: "Начальный удар",
  throw: "Аут",
  corner: "Угловой",
  out: "Удар от ворот",
  free: "Штрафной",
  penalty: "Пенальти",
  attack: "Выход к воротам",
};

// Freeze at the instant of the pass. Penalise only a subsequent touch.
export function snapshot(
  players: Player[],
  passer: Player,
  b: Ball,
  dir: number,
) {
  const opponents = players
    .filter((p) => !p.red && p.team !== passer.team)
    .map((p) => p.x * dir)
    .sort((a, b) => b - a);
  const limit = Math.max(0, dir * b.x, opponents[1] ?? 0);
  return new Set(
    players
      .filter(
        (p) =>
          !p.red &&
          p.team === passer.team &&
          p !== passer &&
          p.x * dir > limit + 0.001,
      )
      .map((p) => p.id),
  );
}

export class Match implements Result {
  config: Config;
  players: Player[] = [];
  ball = zero();
  stats = [blank(), blank()];
  score = [0, 0];
  pens = [0, 0];
  tries: boolean[] = [];
  get series() {
    return !!(this.config.training && this.config.series);
  }
  get minute() {
    return this.series
      ? this.tries.length + 1
      : [0, 0, 45, 90, 105][this.period] +
          Math.max(
            1,
            Math.ceil(
              (this.time / this.duration) * (this.period > 2 ? 15 : 45),
            ),
          );
  }
  shotLog: {
    team: number;
    seed: number;
    free: boolean;
    name: string;
    x: number;
    z: number;
    xg: number;
    minute: number;
    outcome: "flight" | "goal" | "saved" | "blocked" | "miss";
  }[] = [];
  private scorerCounts = new Map<number, number>();
  private moments = new Set<string>();
  get achievements() {
    const earned = [...this.moments];
    if (this.score[0] + this.pens[0] > this.score[1] + this.pens[1]) {
      if (this.config.difficulty >= 4 && !this.hadHumanOpponent && !this.auto)
        earned.push("Победа на высокой сложности");
      let margin = 0;
      if (this.goalLog.some((g) => (margin += g.team === 0 ? 1 : -1) < 0))
        earned.push("Камбэк");
    }
    return earned;
  }
  private settle(outcome: "goal" | "saved" | "blocked" | "miss") {
    const s = this.shotLog.at(-1);
    if (s?.outcome === "flight") s.outcome = outcome;
  }
  private assist?: { receiver: number; name: string; until: number };
  private passer = "";
  goalLog: {
    name: string;
    team: number;
    minute: number;
    ownGoal: boolean;
    assist?: string;
  }[] = [];
  goals: number[] = Array(22).fill(0);
  owner = -1;
  controlled = [9, 20];
  lastTouch = 9;
  phase: "restart" | "play" | "break" | "goal" | "end" = "restart";
  period = 1;
  tick = 0;
  time = 0;
  message = "";
  added = 0;
  auto = false;
  restart: Restart = "kickoff";
  restartTeam = 0;
  runId = [-1, -1];
  subs = [0, 0];
  private rng: number;
  private age = 0;
  private msgLife = 0;
  private used = new Set<number>();
  private touches = Array(22).fill(0) as number[];
  private lock = Array(22).fill(0) as number[];
  private command: Input[] = Array(22).fill(idle);
  private release: Array<{ input: Input; delay: number } | undefined> = [];
  private queue: Array<{ input: Input; expires: number } | undefined> = [];
  private switched = [0, 0];
  private runEnds = [0, 0];
  private pass = -1;
  private shot = -1;

  private offside = new Set<number>();
  private penaltyTimer = 0;
  private attempts = [0, 0];
  private responses = [0, 0];
  private saveDelay = [0, 0];
  private recovery = 0;

  private kickAge = 0;
  private gkHeld = -1;
  private ready = false;

  private advantage?: { team: number; x: number; z: number; until: number };
  private two = false;
  private hadHumanOpponent = false;
  private effort: number[] = Array(22).fill(0);

  constructor(cfg: Config) {
    this.config = structuredClone(cfg);
    this.rng = cfg.seed >>> 0;
    this.config.teams.forEach((c, t) =>
      c.squad.slice(0, 11).forEach((bio, i) =>
        this.players.push({
          id: t * 11 + i,
          team: t,
          i,
          bio,
          x: 0,
          z: 0,
          vx: 0,
          vz: 0,
          angle: 0,
          stamina: 1,
          action: "idle",
          progress: 0,
          yellow: 0,
          red: false,
        }),
      ),
    );
    this.start(cfg.training ?? "kickoff", 0);
  }
  random() {
    this.rng = (Math.imul(this.rng, 1664525) + 1013904223) >>> 0;
    return this.rng / 4294967296;
  }
  dir(team: number) {
    return (this.period % 2 === 1) === (team === 0) ? 1 : -1;
  }
  get duration() {
    return this.config.half / (this.period >= 3 ? 3 : 1);
  }
  private say(msg: string, duration = 2) {
    this.message = msg;
    this.msgLife = duration;
  }
  notify(text: string) {
    this.say(text);
  }
  private manual(t: number) {
    return !this.auto && (t === 0 || this.two);
  }
  private locked(t: number) {
    return t === 0 && this.manual(t) && this.config.locked !== undefined;
  }
  private pick(t: number, x: number, z: number, except = -1) {
    let best = -1,
      min = Infinity;
    for (const p of this.players)
      if (p.team === t && p.i && p.id !== except && !p.red) {
        const d = (x - p.x) ** 2 + (z - p.z) ** 2;
        if (d < min) {
          best = p.id;
          min = d;
        }
      }
    return best >= 0 ? best : t * 11;
  }
  private select(t: number, id: number) {
    const locked = this.config.locked;
    if (this.locked(t) && locked !== undefined && !this.players[locked].red)
      this.controlled[t] = locked;
    else this.controlled[t] = id;
  }
  sub(id: number, benchIndex: number): boolean {
    const p = this.players[id];
    if (
      !p ||
      p.red ||
      this.phase === "end" ||
      benchIndex < 11 ||
      !Number.isInteger(benchIndex) ||
      this.subs[p.team] >= 5 ||
      this.config.locked === id
    )
      return false;
    const squad = this.config.teams[p.team].squad,
      key = p.team * 1000 + benchIndex;
    if (
      !squad[benchIndex] ||
      this.used.has(key) ||
      this.period === 5 ||
      this.phase === "goal" ||
      (p.i === 0) !== (squad[benchIndex].pos === "ВР")
    )
      return false;
    this.used.add(key);
    [squad[p.i], squad[benchIndex]] = [squad[benchIndex], squad[p.i]];
    this.subs[p.team]++;
    p.bio = squad[p.i];
    p.yellow = 0;
    p.stamina = 1;
    this.say("Замена · " + p.bio.name);
    return true;
  }
  resume() {
    if (this.phase !== "break") return;
    this.period++;
    this.time = 0;
    this.added = 0;
    for (const p of this.players) p.stamina = Math.min(1, p.stamina + 0.18);
    this.start(
      this.period === 5 ? "penalty" : "kickoff",
      1 - (this.period % 2),
    );
  }
  private finish() {
    this.settle("miss");
    this.phase = "end";
    this.say("Финальный свисток");
  }
  private clock() {
    if (this.series) return;
    this.time += DT;
    if (this.time >= this.duration + this.added) {
      if (
        this.config.training ||
        (this.period === 2 &&
          (!this.config.knockout || this.score[0] !== this.score[1])) ||
        (this.period === 4 && this.score[0] !== this.score[1])
      )
        this.finish();
      else {
        this.settle("miss");
        this.phase = "break";
        this.say(
          this.period === 4
            ? "Серия пенальти"
            : this.period === 2
              ? "Дополнительное время"
              : "Перерыв",
        );
      }
    }
  }

  private start(type: Restart, t: number, x = 0, z = 0) {
    this.settle("miss");
    this.assist = undefined;
    this.phase = "restart";
    this.age = 0;
    this.restart = type;
    this.restartTeam = t;
    this.say(restartNames[type]);
    this.offside.clear();
    this.pass = this.shot = this.gkHeld = this.received = -1;
    this.advantage = undefined;
    this.penaltyTimer = 0;
    this.release = [];
    this.queue = [];
    this.lock.fill(0);
    this.touches.fill(0);
    this.effort.fill(0);
    this.runId.fill(-1);
    this.switched.fill(0);
    this.responses.fill(0);
    this.ready = false;
    const d = this.dir(t),
      penalty = type === "penalty",
      free = type === "free",
      attack = type === "attack",
      corner = type === "corner";
    if (penalty) {
      x = 41.5 * d;
      z = 0;
    }
    if (this.config.training && free) {
      x = 28 * d;
      z = -6 + 12 * this.random();
    }
    if (attack) {
      x = 22 * d;
      z = -9 + 18 * this.random();
    }
    Object.assign(this.ball, zero(), { x, z });
    const tId =
      type === "out"
        ? t * 11
        : type === "throw" || corner
          ? this.pick(t, x, z)
          : t * 11 + (this.period === 5 ? 10 - (this.attempts[t] % 10) : 9);
    const taker =
      this.players[this.players[tId].red ? this.pick(t, x, z) : tId];
    this.owner = this.lastTouch = taker.id;
    this.select(t, this.owner);
    for (const p of this.players) {
      const pd = this.dir(p.team),
        f = formation(this.config.tactics[p.team].formation, p.i);
      p.action = "idle";
      p.vx = p.vz = p.progress = 0;
      p.angle = (pd * Math.PI) / 2;
      if (!p.i) {
        p.x = -50 * pd;
        p.z = 0;
        if (penalty) p.x = -52.35 * pd;
      } else if (type === "kickoff") {
        p.x = pd * clamp(f.x * 0.72 - 22, -43, -2);
        p.z = f.z * pd;
        if (Math.hypot(p.x, p.z) < 9.5) p.x = -10 * pd;
        if (t === p.team && p.i === 8) {
          p.x = -3 * d;
          p.z = 6;
        }
      } else if (penalty || attack) {
        p.x = d * ((penalty ? 24 : 5) + p.i * 0.6 - (p.team === t ? 3 : 0));
        p.z = Math.sign(p.i - 5.5) * (5 + Math.abs(p.i - 5.5) * 3);
        if (attack && p.team !== t && p.i < 4) {
          p.x = d * (p.i === 2 ? 34 : 27);
          p.z = (p.i - 2) * 12;
        }
        if (this.period === 5) {
          p.x = 0;
          p.z = (p.team * 11 + p.i - 11) * 0.87;
        }
      } else if (corner) {
        p.x = d * (p.i < 4 ? (p.team === t ? -3 : 46.5) : 39 + p.i * 0.83);
        p.z = f.z * 0.52 + (p.team === t ? 1 : -1);
        if (p.team === t && p.i >= 8) {
          p.x = d * (44 - (p.i - 8) * 1.5);
          p.z = (p.i - 9) * 5;
        }
      } else {
        p.x = clamp(f.x * pd + x * 0.58, -49, 49);
        p.z = clamp(f.z + z * 0.31, -31, 31);
        if (free && p.team !== t && p.i <= 3 && x * d > 19) {
          const a = Math.atan2(-z, 52.5 - d * x);
          p.x = x + d * (9.4 * Math.cos(a) - (p.i - 2) * 0.75 * Math.sin(a));
          p.z = z + 9.4 * Math.sin(a) + (p.i - 2) * 0.75 * Math.cos(a);
        }
        if (
          type === "throw" &&
          p.team === t &&
          p !== taker &&
          p.i === (taker.i === 7 ? 8 : 7)
        ) {
          p.x = clamp(x + d * 5, -48, 48);
          p.z = z * 0.75;
        }
        if (p.team !== t && distance(p, this.ball) < (free ? 9.15 : 2.1))
          p.x = clamp(x + d * (free ? 9.5 : 3), -50, 50);
      }
    }
    taker.x = x - d * 0.55;
    taker.z = z;
    if (type === "throw" || corner) {
      taker.x = x;
      taker.z = z + Math.sign(z) * 0.5;
      taker.angle = z > 0 ? Math.PI : 0;
    }
    this.select(1 - t, this.pick(1 - t, x, z));
  }

  private restartStep(a: Input, b?: Input) {
    const t = this.restartTeam,
      p = this.players[this.owner],
      d = this.dir(t);
    const input = (t ? b : a) ?? idle,
      human = this.manual(t) && this.controlled[t] === p.id;
    const type = this.restart;
    if (this.age < 0.12 && !input.kick && !input.x && !input.z) return;
    if (
      !input.kick &&
      human &&
      (this.age < 7 || this.series) &&
      !(
        Math.hypot(input.x, input.z) > 0.1 &&
        (type === "kickoff" || type === "attack")
      )
    )
      return;
    if (!human && this.age < 1.1) return;
    let cmd = input;
    if (!human || (!this.series && this.age >= 7 && !input.kick)) {
      if (type === "penalty" || (type === "free" && p.x * d > 22))
        cmd = {
          kick: "shoot",
          power: 0.35 + 0.4 * this.random(),
          x: d,
          z: (this.random() > 0.5 ? 1 : -1) * (0.4 + 0.56 * this.random()),
        };
      else if (type === "corner")
        cmd = { kick: "cross", power: 0.56, x: -0.19 * d, z: -Math.sign(p.z) };
      else if (type === "throw")
        cmd = { kick: "pass", power: 0.4, x: d * 0.3, z: -Math.sign(p.z) };
      else if (type === "kickoff")
        cmd = { kick: "pass", power: 0.27, x: -0.6 * d, z: 1 };
      else if (type === "attack") cmd = { x: d, z: 0 };
      else cmd = { kick: "pass", power: 0.55, x: d, z: 0.34 };
    }
    this.phase = "play";
    this.age = 0;
    this.say("", 0);
    this.kickAge = 0;
    if (type === "penalty") {
      const defending = (t ? a : b) ?? idle;
      this.responses[1 - t] = this.manual(1 - t)
        ? defending.z
        : (this.random() - 0.5) * 2;
      this.penaltyTimer = 1.5;
    }
    if (cmd.kick) this.prepare(p, cmd);
  }

  pressing = [false, false];
  received = -1;
  private motion(p: Player, action: string, seconds: number) {
    p.action = action;
    p.progress = 0;
    this.effort[p.id] = seconds;
  }
  private prepare(p: Player, input: Input) {
    if (!input.kick || this.release[p.id]) return;
    const delay = input.kick === "power" ? 12 : input.kick === "shoot" ? 6 : 4;
    this.motion(p, this.ball.y > 1.3 ? "jump" : "kick", delay * DT * 3.2);
    this.release[p.id] = { input: { ...input }, delay };
  }

  private strike(p: Player, input: Input) {
    const t = p.team,
      d = this.dir(t),
      b = this.ball;
    if (this.owner !== p.id || distance(p, b) > 1.8 || b.y > 2.25) return;
    const first = this.kickAge < 0.42 && !this.ready;
    this.ready = true;
    const free = first && this.restart === "free",
      pen = first && this.restart === "penalty",
      throwing = first && this.restart === "throw";
    const k = pen ? "shoot" : throwing ? "pass" : input.kick!;
    const auto = !this.manual(t) || p.id !== this.controlled[t],
      assist = auto ? "auto" : (this.config.assist ?? "auto");
    const power = clamp(input.power ?? 0.48, 0, 1);
    const goal = 52.5 - d * b.x,
      dist = Math.hypot(goal, b.z);
    const humanAim = Math.hypot(input.x, input.z) > 0.15;
    const aimX = humanAim ? input.x : d,
      aimZ = humanAim ? input.z : 0;
    let speed = 0,
      vertical = 0,
      spin = 0,
      angle = Math.atan2(aimZ, aimX);
    let pressure = 0;
    for (const q of this.players)
      if (!q.red && q.team !== t)
        pressure += Math.max(0, 1 - distance(p, q) / 3.2);
    const weak = d * Math.cos(p.angle) * (p.bio.foot === "L" ? -1 : 1) > 0.55;
    const error =
      1 +
      Math.min(pressure, 2) * 0.62 +
      (1 - p.stamina) * 0.6 +
      (weak ? 0.32 : 0);
    this.received = -1;
    if (kicks.includes(k)) {
      const style = k === "curve",
        chip = k === "chip",
        powerShot = k === "power";
      const heading = b.y > 1.3;
      speed =
        (powerShot
          ? 24 + power * 14
          : chip
            ? 12 + power * 10
            : style
              ? 17 + power * 10
              : 17 + power * 15) *
        (0.78 + p.bio.shot * 0.0026) *
        (heading ? 0.74 : 1);
      const anglePenalty = Math.abs(b.z) / (goal + 1);
      const accuracy =
        (105 - p.bio.shot) *
        0.00096 *
        error *
        (powerShot ? 1.38 : style ? 0.71 : 1);
      const variance = (this.random() + this.random() - 1) * accuracy;
      let side = aimZ;
      if (!humanAim || Math.abs(side) < 0.16) {
        const gk = this.players[(1 - t) * 11];
        side =
          (gk.z > 0 ? -1 : gk.z < 0 ? 1 : Math.sign(-b.z) || 1) *
          (0.52 + 0.3 * this.random());
      }
      const mark = pen ? 3.29 * side : side * (assist === "semi" ? 4.1 : 3.11);
      const aimed = Math.atan2(mark - b.z, d * goal);
      if (assist !== "manual" || !humanAim || pen) angle = aimed;
      spin = style ? (mark > b.z ? 1 : -1) * d * (26 + 0.28 * p.bio.shot) : 0;
      const timeToGoal = Math.min(
        2,
        (dist / speed) * (1 + dist * BALL.air * 0.48),
      );
      angle +=
        variance - clamp(spin * BALL.magnus * timeToGoal * 0.46, -0.22, 0.22);
      const high = clamp((power - 0.78) * 5, 0, 1.1);
      const desired = clamp(0.17 + power * 1.85 + high + variance * 5, 0, 3.8);
      vertical = chip
        ? 6 + 4 * power
        : clamp(
            (desired - b.y) / Math.max(timeToGoal, 0.32) + 4.96 * timeToGoal,
            -3,
            free ? 11 : 9.4,
          );
      if (power < 0.18 && !free && !pen && !chip) vertical = 1.1;
      if (heading) vertical -= 0.58;
      if (this.period !== 5) {
        this.stats[t].shots++;

        const chance =
          Math.exp(-dist / 12) / (1 + anglePenalty * 0.46 + pressure * 0.45);
        const xg = pen ? 0.8 : chance * (heading ? 0.72 : 1);
        this.xG[t] += xg;
        this.shotLog.push({
          seed: p.bio.seed,
          free,
          team: t,
          name: p.bio.name,
          x: b.x * this.dir(0),
          z: b.z * this.dir(0),
          minute: this.minute,
          xg,
          outcome: "flight",
        });
      }
      this.shot = p.id;
      this.pass = -1;
      this.saveDelay[1 - t] =
        (pen ? 0.12 : 0.275) +
        0.0018 * (100 - this.players[(1 - t) * 11].bio.rating);
    } else {
      const through = k === "through",
        cross = k === "cross";
      const a =
        assist === "manual" && humanAim && !throwing
          ? undefined
          : target(this, p, input);
      let range = 6 + power * (cross ? 42 : through ? 30 : 24);
      if (a) {
        const delay = clamp(distance(b, a) / 16, 0.18, 1.9);
        const dx =
          clamp(
            a.x + a.vx * delay * 0.68 + (through ? d * (4 + power * 5) : 0),
            -51,
            51,
          ) - b.x;
        const dz = clamp(a.z + a.vz * delay * 0.68, -33, 33) - b.z;
        const desired = Math.atan2(dz, dx);
        if (assist === "semi" && humanAim)
          angle +=
            Math.atan2(Math.sin(desired - angle), Math.cos(desired - angle)) *
            0.68;
        else angle = desired;
        range = Math.hypot(dx, dz);
        this.received = a.id;
        if (this.manual(t) && a.i) {
          this.select(t, a.id);
          this.switched[t] = this.tick + 45;
        }
      }
      if (throwing) {
        b.y = 1.92;
        if (Math.sign(Math.sin(angle)) === Math.sign(b.z)) angle = -angle;
      }
      if (cross || throwing) {
        const duration = clamp(0.55 + range * 0.029 + power * 0.33, 0.78, 2.4);
        speed = clamp(
          (range / duration) * (1 + range * 0.002),
          7,
          throwing ? 17 : 28,
        );
        vertical = clamp(
          5.1 * duration - (throwing ? 1.45 / duration : 0),
          2,
          12.4,
        );
        spin = (p.bio.foot === "L" ? -1 : 1) * 12;
      } else {
        const end = (through ? 7 : 5) + 7 * power;
        speed = clamp(
          Math.sqrt(
            end * end + range * (this.config.weather === "rain" ? 4.2 : 5.45),
          ) +
            range * 0.16,
          6.6,
          29,
        );
        vertical =
          through && power > 0.76 ? 4.7 : Math.max(0, 0.35 * (power - 0.4));
      }
      angle +=
        (this.random() + this.random() - 1) *
        (105 - p.bio.pass) *
        0.00085 *
        error;
      this.stats[t].passes++;
      this.pass = p.id;
      this.passer = p.bio.name;
      this.assist = undefined;
      this.shot = -1;
    }
    const impulse = BALL.mass * speed;
    b.vx = (Math.cos(angle) * impulse) / BALL.mass;
    b.vz = (Math.sin(angle) * impulse) / BALL.mass;
    b.vy = vertical;
    b.spin = spin;
    p.angle = Math.atan2(b.vx, b.vz);
    this.offside =
      first && ["corner", "out", "throw"].includes(this.restart)
        ? new Set()
        : snapshot(this.players, p, b, d);
    this.lock[p.id] = this.tick + 13;
    this.lastTouch = p.id;
    this.owner = this.gkHeld = -1;
    this.kickAge = 0;
  }
  xG = [0, 0];
  private keeper(p: Player): Input {
    const b = this.ball,
      d = this.dir(p.team),
      gx = -52.5 * d;
    if (this.owner === p.id) {
      if (this.tick >= this.recovery)
        return { x: d, z: p.z > 0 ? -0.3 : 0.3, kick: "pass", power: 0.58 };
      return idle;
    }
    const danger = 52.5 + b.x * d,
      rush = this.command[this.controlled[p.team]]?.rush;
    const shot = this.shot >= 0 && this.players[this.shot].team !== p.team;
    const flightTime = b.vx * d < -0.1 ? (p.x - b.x) / b.vx : Infinity;
    let advance = clamp(3.9 - 35 / (danger + 11), 0.6, 4);
    if (danger < 16 && Math.abs(b.z) < 12 && !shot)
      advance = Math.min(5.7, danger * 0.53);
    if (rush && !shot) advance = clamp(danger, 1, 15);
    if (this.penaltyTimer > 0 || this.period === 5) advance = 0.22;
    const tx = gx + d * advance;
    let tz = clamp((b.z * 4) / (danger + 6), -3.1, 3.1);
    if (rush && !shot) tz = clamp(b.z, -13, 13);
    if (
      shot &&
      this.penaltyTimer <= 0 &&
      this.kickAge <= this.saveDelay[p.team]
    )
      return idle;
    if (shot && flightTime >= 0 && flightTime < 1.6) {
      const anticipated =
        b.z +
        b.vz * flightTime +
        BALL.magnus * b.spin * b.vx * flightTime * flightTime * 0.5;
      tz =
        this.penaltyTimer > 0
          ? 3.3 * this.responses[p.team]
          : clamp(anticipated, -4.2, 4.2);
      if (
        flightTime < (this.penaltyTimer > 0 ? 0.48 : 0.31) &&
        Math.abs(tz - p.z) > 0.58 &&
        p.action !== "dive"
      ) {
        this.motion(p, "dive", 0.74);
        p.angle = (d * Math.PI) / 2;
        p.vz =
          Math.sign(tz - p.z) *
          (this.penaltyTimer > 0
            ? clamp(Math.abs(tz - p.z) * 3.1, 3.8, 8.65)
            : clamp(Math.abs(tz - p.z) * 2.65, 2.7, 6.6));
      }
    }
    if (this.penaltyTimer > 0 && !shot) return idle;
    const dx = tx - p.x,
      dz = tz - p.z,
      l = Math.max(0.56, Math.hypot(dx, dz));
    return { x: dx / l, z: dz / l, sprint: !!rush || shot };
  }

  private move(p: Player, c: Input) {
    const id = p.id,
      speed = Math.hypot(p.vx, p.vz),
      b = this.ball;
    if (this.effort[id]) {
      p.progress += DT / this.effort[id];
      if (p.progress >= 1) {
        p.progress = 0;
        this.effort[id] = 0;
        p.action = "idle";
      }
    }
    const diving = p.action === "dive",
      sliding = p.action === "slide",
      down = p.action === "fall";
    const len = Math.max(1, Math.hypot(c.x, c.z));
    let dx = c.x / len,
      dz = c.z / len;
    const has = this.owner === id;
    if (!down && !diving && !sliding) {
      if (has && c.kick && !this.release[id]) this.prepare(p, c);
      if (!has && c.kick && distance(p, b) < 5)
        this.queue[id] = { input: { ...c }, expires: this.tick + 17 };
      if (has && this.queue[id]) {
        if (this.queue[id]!.expires >= this.tick)
          this.prepare(p, this.queue[id]!.input);
        this.queue[id] = undefined;
      }
      if (
        !has &&
        (c.slide || c.tackle) &&
        !this.effort[id] &&
        this.tick >= this.lock[id]
      ) {
        this.motion(p, c.slide ? "slide" : "tackle", c.slide ? 0.7 : 0.34);
        const range = Math.max(0.1, distance(p, b));
        if (c.slide) {
          p.vx = (9 * (b.x - p.x)) / range;
          p.vz = (9 * (b.z - p.z)) / range;
        }
        p.angle = Math.atan2(b.x - p.x, b.z - p.z);
      }
      if (has && c.skill && !this.effort[id] && distance(p, b) < 1.15) {
        const dir = dz > 0 ? 1 : -1,
          arc = (p.bio.dribble - 45) * 0.078;
        const sideX = -Math.cos(p.angle) * dir,
          sideZ = Math.sin(p.angle) * dir;
        p.vx += sideX * arc;
        p.vz += sideZ * arc;
        b.vx = p.vx + sideX * 1.7;
        b.vz = p.vz + sideZ * 1.7;
        this.motion(p, "kick", 0.4);
        this.touches[id] = this.tick + 11;
      }
    }
    if (this.release[id]) {
      dx *= 0.58;
      dz *= 0.58;
      if (--this.release[id]!.delay <= 0) {
        this.strike(p, this.release[id]!.input);
        this.release[id] = undefined;
      }
    }
    const wet = this.config.weather === "rain";
    const limit =
      (4.8 + 0.042 * p.bio.pace) *
      (c.sprint ? 1 : c.shield ? 0.42 : 0.741) *
      (0.75 + p.stamina * 0.25) *
      (has ? 0.954 : 1);
    if (sliding || diving || down) {
      const damp = down ? 0.88 : diving ? 0.966 : wet ? 0.966 : 0.951;
      p.vx *= damp;
      p.vz *= damp;
    } else {
      const ax = dx * limit - p.vx,
        az = dz * limit - p.vz;
      const acc =
        (12 + 0.14 * p.bio.dribble) *
        (wet ? 0.84 : 1) *
        (0.8 + p.stamina * 0.2);
      const ratio = Math.min(
        1,
        (DT * acc) / Math.max(0.001, Math.hypot(ax, az)),
      );
      p.vx += ax * ratio;
      p.vz += az * ratio;
      if (!this.effort[id]) p.action = speed > 0.32 ? "run" : "idle";
      if (Math.hypot(dx, dz) > 0.15 || !p.i || c.shield) {
        const target =
          (!p.i && !has) || (c.shield && !has)
            ? Math.atan2(b.x - p.x, b.z - p.z)
            : Math.atan2(dx, dz);
        const delta = target - p.angle;
        const turn = DT * (9 + p.bio.dribble * 0.07 - speed * 0.43);
        p.angle += clamp(
          Math.atan2(Math.sin(delta), Math.cos(delta)),
          -turn,
          turn,
        );
      }
    }
    p.x = clamp(p.x + DT * p.vx, -52.48, 52.48);
    p.z = clamp(p.z + DT * p.vz, -33.95, 33.95);
    p.stamina = clamp(
      p.stamina +
        DT *
          (speed > 6.05
            ? -0.012 * (1.55 - p.bio.physical * 0.008)
            : speed < 2
              ? 0.004
              : -0.00086),
      0.05,
      1,
    );
    if (has && this.owner === id) {
      const dist = distance(p, b);
      if (dist > 1.75 || b.y > 2.28) {
        this.owner = -1;
        this.gkHeld = -1;
      } else if (this.gkHeld === id) {
        if (
          p.x * this.dir(p.team) > -36.5 ||
          Math.abs(p.z) > 19.8 ||
          this.tick > this.recovery + 270
        ) {
          this.gkHeld = -1;
          b.vy = -1;
          this.touches[id] = this.tick + 4;
          return;
        }
        b.vx = p.vx + (p.x + this.dir(p.team) * 0.32 - b.x) * 8;
        b.vz = p.vz + (p.z - b.z) * 8;
        b.vy = (1 - b.y) * 7;
      } else if (this.tick >= this.touches[id] && b.y < 0.85 && dist < 1.4) {
        const stride = c.sprint && speed > 5 ? 1.14 : c.shield ? 0.39 : 0.67;
        const lag = 1 / (c.sprint ? 0.212 : 0.149);
        b.vx =
          p.vx +
          clamp((p.x + Math.sin(p.angle) * stride - b.x) * lag, -4.6, 4.6);
        b.vz =
          p.vz +
          clamp((p.z + Math.cos(p.angle) * stride - b.z) * lag, -4.6, 4.6);
        b.spin = 0;
        b.vy = 0;
        this.touches[id] = this.tick + (c.sprint ? 11 : 7);
      }
    }
  }

  private fault(p: Player, victim: Player, impact: number) {
    const t = victim.team;
    this.stats[p.team].fouls++;
    const penalty = this.dir(t) * victim.x > 36 && Math.abs(victim.z) < 20.16;
    let card = "";
    if (impact > 8 || p.action === "slide") {
      p.yellow++;
      if (impact > 14 || p.yellow >= 2) {
        p.red = true;
        card = " · Красная карточка";
        if (this.controlled[p.team] === p.id)
          this.select(p.team, this.pick(p.team, p.x, p.z));
      } else card = " · Жёлтая карточка";
    }
    const ahead = victim.vx * this.dir(t) > 3 && this.dir(t) * victim.x > 17;
    if (!penalty && ahead && impact < 8 && this.owner === victim.id) {
      this.advantage = {
        team: t,
        x: victim.x,
        z: victim.z,
        until: this.tick + 95,
      };
      this.say("Преимущество" + card);
      this.lock[p.id] = this.tick + 45;
      this.motion(p, "fall", 0.62);
    } else {
      this.start(penalty ? "penalty" : "free", t, victim.x, victim.z);
      this.say(this.message + card);
    }
  }

  private duel() {
    for (let i = 0; i < 22; i++) {
      const p = this.players[i];
      if (p.red) continue;
      for (let j = i + 1; j < 22; j++) {
        const q = this.players[j];
        if (q.red) continue;
        let dx = p.x - q.x,
          dz = p.z - q.z;
        if (Math.abs(dx) > 1.05 || Math.abs(dz) > 1.05) continue;
        const norm = Math.hypot(dx, dz);
        const min = 0.5 + (p.bio.physical + q.bio.physical) * 0.00115;
        if (norm >= min) continue;
        if (norm < 1e-6) {
          dx = 1;
          dz = 0;
        } else {
          dx /= norm;
          dz /= norm;
        }
        const rel = dx * (p.vx - q.vx) + dz * (p.vz - q.vz);
        const massP =
          p.bio.physical + 55 + (this.command[p.id].shield ? 60 : 0);
        const massQ =
          q.bio.physical + 55 + (this.command[q.id].shield ? 60 : 0);
        const a = massQ / (massP + massQ),
          s = min - norm;
        p.x += s * a * dx;
        p.z += s * a * dz;
        q.x -= s * (1 - a) * dx;
        q.z -= s * (1 - a) * dz;
        if (rel < 0) {
          p.vx -= rel * dx * a;
          p.vz -= rel * dz * a;
          q.vx += rel * dx * (1 - a);
          q.vz += rel * dz * (1 - a);
        }
        if (p.team === q.team || (this.owner !== p.id && this.owner !== q.id))
          continue;
        const fouler = this.owner === p.id ? q : p,
          carrier = fouler === p ? q : p;
        if (
          this.tick < this.lock[fouler.id] ||
          (fouler.action !== "slide" && fouler.action !== "tackle")
        )
          continue;
        const behind =
          (fouler.x - carrier.x) * Math.sin(carrier.angle) +
            (fouler.z - carrier.z) * Math.cos(carrier.angle) <
          -0.22;
        const late =
          distance(fouler, this.ball) >
          (fouler.action === "slide" ? 0.99 : 0.78);
        const severity =
          (behind ? 3.5 : 0) +
          Math.max(0, -rel) +
          (fouler.action === "slide" ? 3 : 0);
        if (late && severity > 4) {
          this.fault(fouler, carrier, severity);
          return;
        }
      }
    }
  }

  private receive(p: Player, gk: boolean) {
    const id = p.id,
      t = p.team,
      b = this.ball,
      speed = Math.hypot(b.vx, b.vz);
    if (
      this.pass !== -1 &&
      this.players[this.pass].team === t &&
      id !== this.pass
    ) {
      this.stats[t].completed++;
      this.assist = { receiver: id, name: this.passer, until: this.tick + 480 };
    } else if (this.assist?.receiver !== id) this.assist = undefined;
    this.settle("blocked");
    if (this.owner >= 0 && this.owner !== id) {
      const lost = this.players[this.owner];
      this.lock[lost.id] = this.tick + 14;
      if (p.action === "slide" || p.action === "tackle")
        this.motion(lost, "fall", 0.45);
    }
    this.offside.clear();
    this.pass = this.shot = this.received = -1;
    this.owner = this.lastTouch = id;
    this.select(t, id);
    if (!this.locked(t)) this.switched[t] = this.tick + 18;
    this.gkHeld = gk ? id : -1;
    if (gk) {
      this.recovery = this.tick + 56;
    }
    const retention = gk
      ? 0.04
      : clamp(
          (speed - 8) * 0.009 + 0.09 + (90 - p.bio.dribble) * 0.002,
          0.08,
          0.32,
        );
    b.vx = b.vx * retention + p.vx * (1 - retention);
    b.vz = b.vz * retention + p.vz * (1 - retention);
    b.vy = Math.min(b.vy, -0.2) * 0.24;
    b.spin *= 0.18;
    this.touches[id] = this.tick + (gk ? 20 : 3);
  }

  private contact() {
    const b = this.ball;
    if (this.gkHeld !== -1 || b.y > 2.66) return false;
    const speed = Math.hypot(b.vx, b.vz);
    for (const p of this.players) {
      const id = p.id,
        t = p.team;
      if (
        p.red ||
        id === this.owner ||
        this.tick < this.lock[id] ||
        p.action === "fall"
      )
        continue;
      if (this.owner >= 0 && this.players[this.owner].team === t) continue;
      const dx = b.x - p.x,
        dz = b.z - p.z;
      if (Math.abs(dx) > 2 || Math.abs(dz) > 2) continue;
      const d = Math.hypot(dx, dz);
      const gk = p.i === 0 && this.dir(t) * p.x < -36 && Math.abs(p.z) < 20.16;
      const diving = p.action === "dive";
      const slide = p.action === "slide",
        tackle = p.action === "tackle";
      const owner = this.players[this.owner];
      const shield = owner && this.command[owner.id].shield;
      const reach = gk
        ? (diving ? 0.88 : 0.57) + p.bio.rating * 0.0028
        : slide
          ? 1.3
          : tackle
            ? 0.79 + p.bio.defense * 0.003
            : owner
              ? (shield ? 0.32 : 0.48) + 0.001 * p.bio.defense
              : this.shot >= 0
                ? 0.4
                : 0.72 + p.bio.dribble * 0.0025;
      if (d > reach) continue;
      const height = gk
        ? diving
          ? 2.16
          : 2.39
        : slide
          ? 0.53
          : this.shot >= 0
            ? 1.83
            : 1.75 + p.bio.physical * 0.006;
      if (b.y > height) continue;
      if (this.offside.has(id)) {
        this.stats[t].offsides++;
        if (this.config.training) {
          this.attempt(false);
          return true;
        }
        this.start("free", 1 - t, p.x, p.z);
        this.say("Офсайд");
        return true;
      }
      const shot = this.shot >= 0 && this.players[this.shot].team !== t;
      if (gk && shot) {
        if (this.period !== 5) {
          this.settle("saved");
          this.stats[t].saves++;
          this.stats[1 - t].onTarget++;
        }
        if (this.period === 5 || this.config.training) {
          this.attempt(false);
          return true;
        }
        this.say("Сейв · " + p.bio.name, 1.05);
      }
      if (gk && this.config.training && t === 1) {
        this.attempt(false);
        return true;
      }
      const deflect = gk
        ? speed > 20 && (d > 0.66 || b.y > 1.92)
        : (this.shot >= 0 && speed > 11) || (speed > 23 && d > 0.58);
      if (deflect) {
        const nx = d > 0.001 ? dx / d : 1,
          nz = d > 0.001 ? dz / d : 0;
        const impact = Math.min(0, b.vx * nx + b.vz * nz);
        b.vx = 0.51 * (b.vx - 1.85 * impact * nx);
        b.vz = 0.51 * (b.vz - 1.85 * impact * nz);
        if (gk) {
          // A keeper pushes a fast shot wide. Do not bounce it straight back
          // to the same boot on every frame of a close-range scramble.
          const lane = Math.sign(b.z) || Math.sign(dz) || 1;
          b.vx = Math.abs(b.vx) * this.dir(t) * 0.32;
          b.vz = lane * clamp(speed * 0.56, 8, 16);
          if (shot)
            this.lock[this.shot] = Math.max(
              this.lock[this.shot],
              this.tick + 16,
            );
          b.spin *= 0.3;
        }
        b.vy = 1.6 + Math.abs(b.vy) * 0.38;
        this.settle("blocked");
        this.assist = undefined;
        this.lastTouch = id;
        this.lock[id] = this.tick + 15;
        this.shot = this.received = this.pass = -1;
        return true;
      }
      if (b.y > 1.4 && !gk) this.motion(p, "jump", 0.39);
      this.receive(p, gk);
      return true;
    }
    return false;
  }

  private attempt(goal: boolean) {
    const t = this.restartTeam;
    if (this.period === 5) {
      if (goal) this.pens[t]++;
      this.attempts[t]++;
      const [x, y] = this.attempts,
        [a, b] = this.pens;
      const complete = x === y && x >= 5 && a !== b;
      if (complete || (x <= 5 && y <= 5 && (a > b + 5 - y || b > a + 5 - x))) {
        this.finish();
        return;
      }
      this.start("penalty", 1 - t);
      this.say((goal ? "Гол" : "Мимо") + " · " + a + " : " + b);
    } else if (this.config.training) {
      this.settle("miss");
      this.tries.push(goal);
      if (this.series && this.tries.length >= 5) {
        this.finish();
        return;
      }
      this.start(this.config.training, 0);
      if (!goal) this.say("Ещё попытка");
    }
  }

  private boundary(event: Boundary) {
    const b = this.ball,
      last = this.players[this.lastTouch];
    if (this.period === 5) {
      this.attempt(
        event === "goal" && this.ball.x * this.dir(this.restartTeam) > 0,
      );
      return;
    }
    if (event === "goal") {
      const t = b.x * this.dir(0) > 0 ? 0 : 1;
      this.score[t]++;
      const shot = this.shot >= 0 ? this.shotLog.at(-1) : undefined;
      const scorer = shot?.name ?? last.bio.name;
      this.settle(last.team === t ? "goal" : "miss");
      const assist =
        this.assist?.receiver === last.id &&
        this.tick <= this.assist.until &&
        last.team === t
          ? this.assist.name
          : undefined;
      this.goalLog.push({
        name: scorer,
        ...(assist ? { assist } : {}),
        team: t,
        ownGoal: last.team !== t,
        minute: this.minute,
      });
      if (last.team === t) this.goals[last.id]++;
      if (t === 0 && last.team === t) {
        const seed = shot?.seed ?? last.bio.seed;
        const n = (this.scorerCounts.get(seed) ?? 0) + 1;
        this.scorerCounts.set(seed, n);
        if (n >= 3) this.moments.add("Хет-трик");
        if (shot?.free) this.moments.add("Гол со штрафного");
        if (shot && Math.hypot(52.5 - shot.x, shot.z) >= 25)
          this.moments.add("Дальний удар");
      }
      if (this.shot >= 0 && this.players[this.shot].team === t)
        this.stats[t].onTarget++;
      this.phase = "goal";
      this.restartTeam = 1 - t;
      this.age = 0;
      this.owner = -1;
      this.say(
        (last.team === t ? "Гол" : "Автогол") +
          " · " +
          scorer +
          (assist ? " · Пас " + assist : ""),
      );
      this.motion(last, last.team === t ? "celebrate" : "idle", 2.55);
      this.added += Math.min(this.duration * 0.014, 2.4);
      return;
    }
    if (this.config.training) {
      this.attempt(false);
      return;
    }
    this.settle("miss");
    const awarded = 1 - last.team;
    if (event === "side") {
      this.start("throw", awarded, clamp(b.x, -52, 52), 34 * Math.sign(b.z));
    } else if (
      last.team === 0 ? b.x * this.dir(0) < 0 : b.x * this.dir(1) < 0
    ) {
      this.stats[awarded].corners++;
      this.start(
        "corner",
        awarded,
        52.15 * Math.sign(b.x),
        33.65 * Math.sign(b.z || 1),
      );
    } else {
      this.start("out", awarded, 47 * Math.sign(b.x), 4 * Math.sign(b.z || 1));
    }
    this.added += Math.min(this.duration * 0.0035, 0.8);
  }

  // A directed switch favours a teammate in the requested cone. With no
  // direction, switch to whoever can arrive first at the moving ball.
  private nextDefender(team: number, from: number, input: Input) {
    const focus = this.players[from];
    const x = input.switchX ?? input.x,
      z = input.switchZ ?? input.z;
    const l = Math.hypot(x, z);
    let id = from,
      best = Infinity;
    for (const p of this.players) {
      if (p.red || p.team !== team || !p.i || p.id === from) continue;
      const dx = p.x - focus.x,
        dz = p.z - focus.z;
      const len = Math.max(0.01, Math.hypot(dx, dz));
      const weight =
        l > 0.35 ? (1 - (dx * x + dz * z) / (l * len)) * 3 + len * 0.033 : 0;
      const score =
        weight +
        intercept(this, p, this.players[this.owner]).eta *
          (l > 0.35 ? 0.32 : 1) +
        (p.action === "fall" ? 1 : 0);
      if (score < best) {
        best = score;
        id = p.id;
      }
    }
    return id;
  }
  // Guide only an idle receiver. The user can override immediately, even
  // during a through ball. Manual assistance and career locks have priority.
  private assistRun(t: number, input: Input): Input {
    const p = this.players[this.controlled[t]];
    if (
      this.owner !== -1 ||
      p.id !== this.received ||
      this.config.assist === "manual" ||
      this.kickAge > 2.65 ||
      this.locked(t) ||
      Math.hypot(input.x, input.z) > 0.1 ||
      input.shield
    )
      return input;
    const to = intercept(this, p, undefined).at;
    const dx = to.x - p.x,
      dz = to.z - p.z,
      dist = Math.hypot(dx, dz);
    const scale = 1 / Math.max(1.2, dist);
    return {
      ...input,
      x: dx * scale,
      z: dz * scale,
      sprint: input.sprint || dist > 3.1,
    };
  }
  private commands(a: Input, b?: Input) {
    for (let t = 0; t < 2; t++) {
      const human = this.manual(t),
        c = (t ? b : a) ?? idle,
        id = this.controlled[t];
      this.pressing[t] = human && !!c.press;
      if (this.runEnds[t] <= this.tick) this.runId[t] = -1;
      const owner = this.players[this.owner];
      if (human && (c.run || c.switch) && owner?.team === t) {
        this.runId[t] = this.pick(
          t,
          owner.x + this.dir(t) * 13,
          owner.z,
          owner.id,
        );
        this.runEnds[t] = this.tick + 180;
      } else if (human && c.switch) {
        this.select(t, this.nextDefender(t, id, c));
        this.switched[t] = this.tick + 110;
      } else if (
        this.switched[t] <= this.tick &&
        this.tick % 9 === 0 &&
        !this.locked(t)
      ) {
        if (owner?.team === t) this.select(t, this.owner);
        else if (
          this.received >= 0 &&
          this.players[this.received].team === t &&
          this.kickAge < 1.6
        )
          this.select(t, this.received);
        else {
          const near = this.pick(
            t,
            this.ball.x + this.ball.vx * 0.19,
            this.ball.z + this.ball.vz * 0.19,
          );
          if (
            !this.players[id].i ||
            this.players[id].red ||
            distance(this.players[near], this.ball) + 2 <
              distance(this.players[id], this.ball)
          )
            this.select(t, near);
        }
      }
      this.command[this.controlled[t]] = human ? this.assistRun(t, c) : idle;
    }
    for (const p of this.players) {
      if (p.red) continue;
      const human = this.manual(p.team) && this.controlled[p.team] === p.id;
      if (!p.i && !human) this.command[p.id] = this.keeper(p);
      else if (this.period === 5 || this.penaltyTimer > 0)
        this.command[p.id] = idle;
      else if (!human) this.command[p.id] = decide(this, p);
    }
  }

  step(a: Input = idle, b?: Input) {
    if (this.phase === "end" || this.phase === "break") return;
    this.two = !!b;
    this.hadHumanOpponent ||= this.two;
    this.tick++;
    this.age += DT;
    if (this.phase === "restart") {
      this.restartStep(a, b);
      return;
    }
    if (this.phase === "goal") {
      flight(this.ball, this.config.weather === "rain", undefined, true);
      this.players[this.lastTouch].progress = Math.min(1, this.age / 2.55);
      if (this.age > 2.55) {
        if (this.config.training) this.attempt(this.restartTeam === 1);
        else this.start("kickoff", this.restartTeam);
      }
      return;
    }
    this.kickAge += DT;
    if (this.msgLife > 0 && (this.msgLife -= DT) <= 0) this.message = "";
    if (this.period !== 5) {
      this.clock();
      if (this.phase !== "play") return;
      this.stats[
        this.players[this.owner >= 0 ? this.owner : this.lastTouch].team
      ].possession += DT;
    }
    if (this.penaltyTimer > 0) {
      this.penaltyTimer -= DT;
      if (
        this.penaltyTimer <= 0 &&
        (this.period === 5 || this.config.training)
      ) {
        this.attempt(false);
        return;
      }
    }
    if (this.advantage) {
      const adv = this.advantage;
      if (adv.until < this.tick) this.advantage = undefined;
      else if (this.owner >= 0 && this.players[this.owner].team !== adv.team) {
        this.start("free", adv.team, adv.x, adv.z);
        return;
      }
    }
    this.commands(a, b);
    for (const p of this.players) if (!p.red) this.move(p, this.command[p.id]);
    this.duel();
    if (this.phase !== "play") return;
    const event = flight(this.ball, this.config.weather === "rain", () =>
      this.contact(),
    );
    if (event) this.boundary(event);
    else if (
      this.config.training &&
      this.phase === "play" &&
      (this.age > 18 || (this.owner >= 11 && this.age > 1.4))
    )
      this.attempt(false);
  }
}
