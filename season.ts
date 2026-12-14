import { Match } from "./sim";
import { clubs } from "./data";
let tac = { formation: "4-3-3", width: 50, press: 50, height: 50, tempo: 50 };
for (let seed = 1; seed <= 10; seed++) {
  let m = new Match({
    teams: [clubs[0], clubs[1]],
    half: 90,
    seed,
    difficulty: 3,
    stadium: 1,
    weather: "day",
    tactics: [tac, { ...tac }],
    knockout: true,
  });
  m.auto = true;
  for (let i = 0; i < 32000 && m.phase !== "end"; i++) {
    if (m.phase === "break") m.resume();
    m.step();
    if (!Number.isFinite(m.ball.x)) throw Error("NaN");
  }
  console.log(
    m.tick,
    m.phase,
    m.score,
    m.pens,
    m.stats.map((s) => [s.shots, s.passes, s.completed, s.saves]),
  );
}
