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
