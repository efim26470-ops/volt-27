import { Match } from "./sim";
import type { Config, Result, Stats, Tactics } from "./types";
import { field, capture, type Frame } from "./view";
import { Controller, touchUI } from "./input";
import { cameras, prefs, persist, padList } from "./settings";
import { formations } from "./ai";
import { ambience, tone, audio } from "./audio";
import { DT } from "./physics";
const $ = (id: string) => document.getElementById(id)!;
const options = (items: string[], v: number) =>
  items
    .map(
      (s, i) =>
        `<option value="${i}" ${i === v ? "selected" : ""}>${s}</option>`,
    )
    .join("");
const clock = (m: Match) => {
  if (m.period === 5) return "ПЕН";
  const min = m.period <= 2 ? 45 : 15,
    val = Math.floor(
      ((m.time / m.duration) * min + [0, 0, 45, 90, 105][m.period]) * 60,
    );
  return (
    String(Math.floor(val / 60)).padStart(2, "0") +
    ":" +
    String(val % 60).padStart(2, "0")
  );
};
function stats(m: Match) {
  const [a, b] = m.stats,
    total = Math.max(0.01, a.possession + b.possession);
  const rows: [string, number | string, number | string][] = [
    [
      "Владение",
      Math.round((100 * a.possession) / total) + "%",
      Math.round((100 * b.possession) / total) + "%",
    ],
    ["Удары", a.shots, b.shots],
    ["В створ", a.onTarget, b.onTarget],
    ["Ожидаемые голы", m.xG[0].toFixed(2), m.xG[1].toFixed(2)],
    [
      "Точные передачи",
      a.completed + "/" + a.passes,
      b.completed + "/" + b.passes,
    ],
    ["Сейвы", a.saves, b.saves],
    ["Угловые", a.corners, b.corners],
    ["Офсайды", a.offsides, b.offsides],
    ["Нарушения", a.fouls, b.fouls],
  ];
  return `<div class="stats"><h2>${m.config.teams[0].name} <b>${m.score.join(" : ")}</b> ${m.config.teams[1].name}</h2>${m.period === 5 ? "Пенальти " + m.pens.join(" : ") : ""}${rows.map(([n, x, y]) => `<div><b>${x}</b>${n}<b>${y}</b></div>`).join("")}</div>`;
}
export function game(
  el: HTMLElement,
  config: Config,
  two: boolean,
  finish: (r?: Result) => void,
) {
  const m = new Match(config),
    players = m.players;
  el.innerHTML = `<div id="world"></div><div id="hud">
 <div class="score"><time id="clock"></time><span style="border-color:${config.teams[0].colors[0]}">${config.teams[0].code}</span><b id="score">0 – 0</b><span style="border-color:${config.teams[1].colors[0]}">${config.teams[1].code}</span></div>
 <div id="notice"></div><button id="pause" aria-label="Пауза">Ⅱ</button><div id="fps"></div><div id="hint"></div>
 <canvas id="radar" width="330" height="215"></canvas><div id="bars">${[0, 1].map((t) => `<div style="border-color:${config.teams[t].colors[0]}"><strong id="user${t}"></strong><i id="bar${t}"></i><i id="charge${t}"></i></div>`).join("")}</div>
 ${prefs.touch ? touchUI : ""}</div><div id="overlay" hidden></div>`;
  const v = field($("world"), m, two),
    overlay = $("overlay");
  const pad = [new Controller(), new Controller()];
  const radar = $("radar") as HTMLCanvasElement,
    ctx = radar.getContext("2d")!;
  radar.hidden = !prefs.radar;
  const own = (t: number) => m.owner >= 0 && players[m.owner].team === t;
  if (prefs.touch) pad[0].bindTouch(() => own(0));
  let paused = false,
    raf = 0,
    ended = false,
    prev = performance.now(),
    acc = 0,
    frames = 0,
    stamp = prev,
    showPad = false;
  let replay: Frame[] = [],
    last = capture(m),
    sample = 0,
    playing = false,
    wasStart = false,
    quit = false,
    skipKey = false;
  const stop = () => {
    cancelAnimationFrame(raf);
    v.dispose();
    ambience(0);
    window.removeEventListener("keydown", down);
    window.removeEventListener("keyup", up);
    window.removeEventListener("blur", blur);
    document.removeEventListener("visibilitychange", hide);
  };
  function leave() {
    stop();
    finish(ended ? m : undefined);
  }
  const hide = () => {
    if (document.hidden) blur();
  };
  const blur = () => {
    if (!paused && !playing) pause();
  };
  function down(e: KeyboardEvent) {
    if (e.code === "Escape" && !e.repeat) {
      e.preventDefault();
      if (playing) pause();
      else if (paused) {
        if (ended) leave();
        else resume();
      } else pause();
      return;
    }
    if (paused || playing) return;
    e.preventDefault();
    if (e.code === "KeyC" && !e.repeat) {
      prefs.cam = (prefs.cam + 1) % cameras.length;
      persist();
      return;
    }
    if (["Digit1", "Digit2", "Digit3"].includes(e.code)) {
      const n = Number(e.code[5]);
      Object.assign(m.config.tactics[0], {
        height: n * 25,
        press: n * 23,
        tempo: n * 24,
      });
      m.notify(["", "Низкий блок", "Баланс", "Высокий прессинг"][n]);
      return;
    }
    pad[0].keyboard(e, true, own(0));
  }
  function up(e: KeyboardEvent) {
    if (!paused && !playing) pad[0].keyboard(e, false, own(0));
  }
  window.addEventListener("keydown", down);
  window.addEventListener("keyup", up);
  window.addEventListener("blur", blur);
  document.addEventListener("visibilitychange", hide);
  function resume() {
    if (ended) return;
    if (m.phase === "break") {
      m.resume();
      last = capture(m);
      replay = [];
    }
    overlay.hidden = true;
    overlay.innerHTML = "";
    paused = false;
    playing = false;
    quit = false;
    $("hud").hidden = false;
    pad.forEach((p) => p.reset());
    prev = performance.now();
    ambience(0.16);
    tone(2150, 0.32, 2480);
  }
  function pause() {
    playing = false;
    paused = true;
    pad.forEach((p) => p.reset());
    ambience(0.03);
    ended = m.phase === "end";
    $("hud").hidden = true;
    overlay.hidden = false;
    const tac = m.config.tactics[0];
    overlay.innerHTML = `<section class="panel pausepanel"><div class="eyebrow">VOLT 27 &nbsp; / &nbsp; ${clock(m)}</div>
 <h1>${ended ? "Итоги матча" : m.phase === "break" ? m.message : "Пауза"}</h1><div class="split">${stats(m)}
 <div class="settings">${
   !ended
     ? `<label>Схема<select id="form">${options(formations, formations.indexOf(tac.formation))}</select></label>
 <label>Камера<select id="cam">${options(cameras, prefs.cam)}</select></label>
 <label>Громкость<input type="range" id="vol" value="${prefs.volume}"></label>
 <label>С поля<select id="off">${players
   .slice(0, 11)
   .map(
     (p) =>
       `<option value="${p.id}">${p.bio.pos} ${p.bio.name} · ${Math.round(100 * p.stamina)}%${p.red ? " 🟥" : p.yellow ? " 🟨" : ""}</option>`,
   )
   .join("")}</select></label>
 <label>На поле<select id="on">${m.config.teams[0].squad
   .slice(11)
   .map(
     (p, i) =>
       `<option value="${i + 11}">${p.pos} ${p.name} · ${p.rating}</option>`,
   )
   .join(
     "",
   )}</select></label><button id="sub">Заменить · ${m.subs[0]} / 5</button>`
     : `<h3>Забитые мячи</h3>${
         players
           .filter((p) => m.goals[p.id])
           .map(
             (p) =>
               `<p>${config.teams[p.team].code} · ${p.bio.name} × ${m.goals[p.id]}</p>`,
           )
           .join("") || "Без голов игроков в ворота соперника"
       }`
 }
 </div></div><div class="actions"><button id="resume" class="primary">${ended ? "Дальше" : m.phase === "break" ? "На поле" : "Продолжить"}</button>${replay.length > 2 ? '<button id="replay">Повтор</button>' : ""}${ended ? "" : '<button id="leave">Выйти</button>'}</div>
 ${ended ? "" : "<small>WASD · движение &nbsp; J · пас / отбор &nbsp; K · удар &nbsp; L · вразрез &nbsp; I · навес / подкат &nbsp; Пробел · смена &nbsp; Shift · бег</small>"}</section>`;
    $("resume").onclick = ended ? leave : resume;
    $("resume").focus();
    if (!ended) {
      $("leave").onclick = () => {
        if (quit) leave();
        else {
          quit = true;
          $("leave").textContent = "Выйти без результата?";
        }
      };
      $("form").onchange = () =>
        (tac.formation = formations[+($("form") as HTMLSelectElement).value]);
      $("cam").onchange = () => {
        prefs.cam = +($("cam") as HTMLSelectElement).value;
        persist();
      };
      $("vol").oninput = () => {
        prefs.volume = +($("vol") as HTMLInputElement).value;
        persist();
        audio();
      };
      $("sub").onclick = () => {
        if (
          m.sub(
            +($("off") as HTMLSelectElement).value,
            +($("on") as HTMLSelectElement).value,
          )
        )
          pause();
        else $("sub").textContent = "Замена недоступна";
      };
    }
    if ($("replay"))
      $("replay").onclick = () => {
        playing = true;
        sample = 0;
        overlay.innerHTML =
          '<button id="stopReplay">● ПОВТОР &nbsp; ×</button>';
        $("stopReplay").onclick = pause;
      };
  }
  $("pause").onclick = pause;
  function hud() {
    $("clock").textContent = clock(m);
    $("score").textContent = (m.period === 5 ? m.pens : m.score).join(" – ");
    $("notice").textContent = m.message;
    $("hint").textContent =
      prefs.help && m.phase === "restart"
        ? m.restartTeam === 0 || two
          ? m.restart === "penalty"
            ? "Вверх / вниз · выбери угол и отпусти удар"
            : prefs.touch
              ? "Пас или удар"
              : showPad
                ? "A · пас     B · удар     RT · бег"
                : "J · пас     K · удар     Shift · бег     Esc · пауза"
          : m.restart === "penalty"
            ? "Вверх / вниз · прыжок вратаря"
            : "Мяч соперника"
        : "";
    for (let t = 0; t < 2; t++) {
      const p = players[m.controlled[t]];
      $("user" + t).textContent =
        p.bio.number +
        "   " +
        p.bio.name +
        (!t ? "  " + (m.dir(0) > 0 ? "→" : "←") : "");
      $("bar" + t).style.width = p.stamina * 100 + "%";
      $("charge" + t).style.width = pad[t].charge * 100 + "%";
    }
    if (!prefs.radar) return;
    ctx.clearRect(0, 0, 330, 215);
    ctx.strokeStyle = "#ffffff88";
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, 322, 207);
    ctx.strokeRect(165, 4, 0, 207);
    ctx.beginPath();
    ctx.arc(165, 107, 28, 0, 7);
    ctx.stroke();
    for (const x of [4, 276]) ctx.strokeRect(x, 46, 50, 123);
    function dot(x: number, z: number, r: number, c: string) {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(165 + x * 3.06, 107 + z * 3.04, r, 0, 7);
      ctx.fill();
      ctx.strokeStyle = "#061220";
      ctx.stroke();
    }
    for (const p of players)
      if (!p.red)
        dot(
          p.x,
          p.z,
          p.id === m.controlled[0] ? 8 : 6,
          p.id === m.controlled[0] ? "#c1ff40" : p.team ? "#ff6978" : "#78ceff",
        );
    dot(m.ball.x, m.ball.z, 5, "white");
  }
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const dt = Math.max(0, Math.min(0.15, (now - prev) / 1000));
    prev = now;
    const pads = padList(),
      start = pads.some((p) => p.buttons[9]?.pressed);
    if (start && !wasStart) {
      if (paused) resume();
      else pause();
    }
    wasStart = start;
    if (playing) {
      const f = replay[Math.floor(sample)];
      if (!f) {
        pause();
        return;
      }
      v.draw(dt * 0.7, f, clock(m), undefined, 1, true);
      sample += dt * 14;
      return;
    }
    if (paused) return;
    showPad = pads.length > 0;
    acc += dt;
    while (acc >= DT) {
      last = capture(m);
      m.step(
        pad[0].sample(0, two, own(0), m.dir(0)),
        two ? pad[1].sample(1, true, own(1), m.dir(0)) : undefined,
      );
      if (m.tick % 3 === 0 && m.phase === "play") {
        replay.push(capture(m));
        if (replay.length > 160) replay.shift();
      }
      if (last.phase !== m.phase) {
        last = capture(m);
        if (m.phase === "goal") {
          replay.push(capture(m));
          ambience(0.75);
          tone(820, 0.5, 1300);
        } else if (m.phase === "restart") {
          ambience(0.16);
          tone(2100, 0.23, 2500);
        }
        if (m.phase === "break" || m.phase === "end") {
          tone(2450, 0.7, 2020);
          pause();
          acc = 0;
          return;
        }
      }
      if (Math.hypot(m.ball.vx - last.ball.vx, m.ball.vz - last.ball.vz) > 9)
        tone(150, 0.14, 42, 0.35);
      acc -= DT;
    }
    v.draw(dt, m, clock(m), last, acc / DT);
    hud();
    frames++;
    if (now - stamp > 1500) {
      const fps = (frames * 1000) / (now - stamp);
      if (prefs.fps)
        $("fps").textContent = Math.round(fps) + " FPS · " + v.calls() + " DC";
      if (fps < 26) v.reduce();
      stamp = now;
      frames = 0;
    }
  }
  resume();
  v.draw(0, m, clock(m));
  hud();
  raf = requestAnimationFrame(frame);
}
