import test from "node:test";
import assert from "node:assert/strict";
import { Match, snapshot } from "./sim";
import { line, flight } from "./physics";
import { clubs } from "./data";
import { formation, formations } from "./ai";
const tac = { formation: "4-3-3", width: 50, press: 50, height: 50, tempo: 50 };
function make(half = 10, seed = 12) {
  return new Match({
    teams: [clubs[0], clubs[1]],
    half,
    seed,
    difficulty: 3,
    stadium: 1,
    weather: "day",
    tactics: [tac, { ...tac }],
    knockout: true,
  });
}
test("22 players and full rosters", () => {
  assert.equal(make().players.length, 22);
  assert.equal(
    new Set(clubs.flatMap((c) => c.squad.map((p) => p.seed))).size,
    288,
  );
  for (const f of formations)
    assert.equal(
      new Set(
        Array.from({ length: 11 }, (_, i) => JSON.stringify(formation(f, i))),
      ).size,
      11,
    );
});
test("whole ball crosses, post hits, rain", () => {
  const b = make().ball;
  b.x = 52.59;
  assert.equal(line(b), undefined);
  b.x = 52.62;
  assert.equal(line(b), "goal");
  b.y = 2.6;
  assert.equal(line(b), "end");
  Object.assign(b, { x: 52, z: 3.66, y: 1, vx: 50 });
  flight(b, false);
  assert(b.vx < 0);
  const a = { ...make().ball, vx: 8 },
    c = { ...a };
  for (let i = 0; i < 60; i++) {
    flight(a, true);
    flight(c, false);
  }
  assert(a.x > c.x);
});
test("offside snapshot and own half", () => {
  const m = make(),
    p = m.players;
  p[1].x = 52;
  p[2].x = -1;
  const s = snapshot(p, p[9], m.ball, 1);
  p[1].x = 0;
  assert(s.has(1));
  assert(!s.has(2));
});
test("input, substitution limits, break freeze, side change", () => {
  const m = make();
  m.step({ x: 1, z: 0 });
  assert.equal(m.phase, "play");
  assert(m.sub(2, 12));
  assert(!m.sub(3, 12));
  m.time = m.duration;
  m.step();
  assert.equal(m.phase, "break");
  const t = m.tick;
  m.step();
  assert.equal(m.tick, t);
  m.resume();
  assert.equal(m.dir(0), -1);
});
test("seeded games terminate including shootout", () => {
  function run() {
    const m = make(3);
    m.auto = true;
    for (let i = 0; i < 12000 && m.phase !== "end"; i++) {
      if (m.phase === "break") m.resume();
      m.step();
    }
    assert.equal(m.phase, "end");
    assert.notEqual(m.score[0] + m.pens[0], m.score[1] + m.pens[1]);
    return [m.tick, m.score, m.pens];
  }
  assert.deepEqual(run(), run());
});

function incoming() {
  const m = make();
  m.step({ x: 1, z: 0 });
  m.owner = -1;
  m.received = m.controlled[0] = 8;
  // Keep the receiver's run clear of the centre forward at kickoff.
  m.players[20].z = 9;
  Object.assign(m.players[8], { x: 10, z: 0, vx: 0, vz: 0 });
  Object.assign(m.ball, { x: 4, z: 0, vx: 6 });
  return m;
}
test("idle receiver closes the distance, respects manual controls and locks", () => {
  const a = incoming();
  a.step();
  assert(a.players[8].vx < 0);
  const b = incoming();
  b.config.assist = "manual";
  b.step();
  assert.equal(b.players[8].vx, 0);
  const c = incoming();
  c.step({ x: 1, z: 0 });
  assert(c.players[8].vx > 0);
  const d = incoming();
  d.config.locked = 8;
  d.step();
  assert.equal(d.players[8].vx, 0);
});
test("queued first touch pass is released after contact", () => {
  const m = incoming();
  Object.assign(m.ball, { x: 8.8, vx: 8 });
  m.step({ x: -1, z: 0, kick: "pass", power: 0.28 });
  for (let i = 0; i < 11; i++) m.step();
  assert.equal(m.stats[0].passes, 1);
  assert.equal(m.lastTouch, 8);
  assert(m.ball.vx < 0);
});
test("directional switches ignore dismissed players, goalkeeper and opposite flank", () => {
  const m = incoming();
  Object.assign(m.players[8], { x: 1, z: 0 });
  for (const p of m.players.slice(1, 8)) Object.assign(p, { x: -20, z: 0 });
  Object.assign(m.players[9], { x: 4, z: 0, red: true });
  Object.assign(m.players[10], { x: 7, z: 0 });
  m.step({ x: -1, z: 0, switch: true, switchX: 1, switchZ: 0 });
  assert.equal(m.controlled[0], 10);
});
test("scoring history survives substitutions and records own goals", () => {
  for (const id of [9, 20]) {
    const m = make();
    m.step({ x: 1, z: 0 });
    const name = m.players[id].bio.name;
    m.owner = -1;
    m.lastTouch = id;
    Object.assign(m.ball, { x: 52.54, vx: 14, y: 1, z: 1 });
    m.step();
    assert.equal(m.phase, "goal");
    assert.equal(m.sub(id, 12), false);
    for (let i = 0; i < 160; i++) m.step();
    assert.equal(m.sub(id, 12), true);
    assert.notEqual(m.players[id].bio.name, name);
    assert.deepEqual(m.goalLog, [
      { name, team: 0, minute: 1, ownGoal: id === 20 },
    ]);
    assert.equal(m.goals[id], Number(id === 9));
  }
});
test("substitution guardrails for goalkeepers and shootout", () => {
  const m = make();
  assert.equal(m.sub(0, 12), false);
  assert.equal(m.sub(2, 11), false);
  assert.equal(m.sub(0, 11), true);
  m.period = 5;
  assert.equal(m.sub(1, 13), false);
});
test("five-try drills wait for the user and finish on attempt five", () => {
  for (const training of ["penalty", "free", "attack"] as const) {
    const m = new Match({ ...make().config, training, series: true });
    for (let i = 0; i < 500; i++) m.step();
    assert.equal(m.phase, "restart");
    for (let i = 0; i < 5; i++) {
      m.step({ x: 1, z: 0.5, kick: "shoot", power: 0.45 });
      m.owner = -1;
      Object.assign(m.ball, { x: 52.56, y: 1, z: i % 2 ? 7 : 1, vx: 16 });
      for (let j = 0; j < 160 && m.tries.length <= i; j++) m.step();
      assert.equal(m.tries.length, i + 1);
    }
    assert.deepEqual(m.tries, [true, false, true, false, true]);
    assert.deepEqual(m.score, [3, 0]);
    assert.equal(m.phase, "end");
  }
});

test("completed pass, assist, shot location and scorer persist in the event log", () => {
  const m = make(120);
  const passer = m.players[9].bio.name;
  m.step({ x: 0, z: 0, kick: "pass", power: 0.28 });
  for (let i = 0; i < 120 && !m.stats[0].completed; i++) m.step();
  assert.equal(m.stats[0].completed, 1);
  const id = m.owner;
  const scorer = m.players[id].bio.name;
  m.step({ x: 1, z: 0, kick: "shoot", power: 0.5 });
  for (let i = 0; i < 8; i++) m.step();
  assert.equal(m.shotLog.length, 1);
  assert.equal(m.shotLog[0].outcome, "flight");
  assert.equal(m.shotLog[0].xg, m.xG[0]);
  assert(m.shotLog[0].x < 0);
  assert(m.sub(id, 12));
  Object.assign(m.ball, { x: 52.54, vx: 14, y: 1, z: 1 });
  m.step();
  assert.equal(m.shotLog[0].outcome, "goal");
  assert.equal(m.goalLog[0].assist, passer);
  assert.equal(m.goalLog[0].name, scorer);
  assert(m.achievements.includes("Дальний удар"));
});
test("keeper can save placed penalties and misses are settled once", () => {
  const results = new Set<string>();
  for (let i = 1; i <= 30; i++) {
    const m = new Match({
      ...make(90, i * 48371).config,
      training: "penalty",
      series: true,
    });
    m.step({ x: 0, z: 1, kick: "shoot", power: i === 30 ? 0.98 : 0.5 });
    for (let j = 0; j < 210 && !m.tries.length; j++) m.step();
    assert.equal(m.tries.length, 1);
    assert.equal(m.shotLog.length, 1);
    results.add(m.shotLog[0].outcome);
  }
  assert.deepEqual(results, new Set(["saved", "goal", "miss"]));
});
test("comebacks and difficulty awards require a win", () => {
  const m = make(120);
  m.config.difficulty = 4;
  for (const sign of [-1, 1, 1]) {
    m.step({ x: 1, z: 0 }, { x: -1, z: 0 });
    m.owner = -1;
    m.lastTouch = sign < 0 ? 20 : 9;
    Object.assign(m.ball, { x: 52.54 * sign, vx: 14 * sign, y: 1, z: 1 });
    m.step();
    for (let j = 0; j < 157; j++) m.step();
    if (m.score[0] === m.score[1]) assert(!m.achievements.includes("Камбэк"));
  }
  assert.deepEqual(m.score, [2, 1]);
  assert(m.achievements.includes("Камбэк"));
  assert(!m.achievements.includes("Победа на высокой сложности"));
});

test("near-post parries do not repeatedly return to the shooting boot", () => {
  const m = make(30, 1);
  m.config.difficulty = 1;
  m.step({ x: 0, z: 0, kick: "pass", power: 0.35 });
  const shots: number[] = [];
  for (let i = 0; i < 8000 && m.phase !== "break"; i++) {
    const count = m.shotLog.length;
    m.step();
    if (m.shotLog.length > count) shots.push(m.tick);
  }
  assert.equal(m.phase, "break");
  assert(m.stats[0].saves > 0);
  for (let i = 4; i < shots.length; i++)
    assert(shots[i] - shots[i - 4] > 150, "five shots inside 2.5 seconds");
});
