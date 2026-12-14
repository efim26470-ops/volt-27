import { Match } from "./sim";
import type { Config, Result, Stats, Tactics } from "./types";
import { field, capture, type Frame } from "./view";
import { Controller, touchUI } from "./input";
import {
  cameras,
  prefs,
  persist,
  padList,
  medal,
  recordFor,
  recordSeries,
  matchXP,
  stats as profileStats,
} from "./settings";
import { formations, target } from "./ai";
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
  if (m.series) return "Попытка " + Math.min(m.tries.length + 1, 5) + "/5";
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
function shotMap(m: Match) {
  if (!m.shotLog.length) return "";
  const teams = m.config.teams;
  const event = (v: string) =>
    ({
      goal: "Гол",
      saved: "Сейв",
      blocked: "Блок",
      miss: "Мимо",
      flight: "В полёте",
    })[v];
  const details = m.shotLog.map(
    (s) =>
      `${m.series ? "№" + s.minute : s.minute + "′"} · ${teams[s.team].code} · ${s.name} · ${event(s.outcome)} · ${s.xg.toFixed(2)} xG`,
  );
  const palette = ["#c1ff40", "#75dfff"];
  return `<details class="shotmap"${m.phase === "end" && !m.series ? " open" : ""}><summary>Карта ударов · ${details.length}</summary>
 <div class="split"><div><svg viewBox="-56 -37 112 74" role="img" aria-label="Удары по воротам. Хозяева атакуют вправо">
 <g stroke="#c1dfed77" stroke-width=".34" fill="none"><rect x="-52.5" y="-34" width="105" height="68" /><path d="M0 -34V34"/><circle r="9.15"/>
 ${[1, -1].map((d) => `<g transform="scale(${d} 1)"><path d="M52.5 -20.16H36V20.16H52.5 M52.5 -9.16H47V9.16H52.5 M52.5 -3.66H54.5V3.66H52.5 M36 -7.3A9.15 9.15 0 0 0 36 7.3"/><circle cx="41.5" r=".3"/></g>`).join("")}</g>
 ${m.shotLog.map((s, i) => `<circle data-shot="${i}" cx="${s.x}" cy="${s.z}" r="${1.15 + Math.sqrt(s.xg) * 2.5}" stroke="${palette[s.team]}" stroke-width=".52" fill="${s.outcome === "goal" ? palette[s.team] : "#10323d"}"><title>${details[i]}</title></circle>`).join("")}
 </svg><small><b style="color:${palette[0]}">${teams[0].code} →</b> &nbsp; <b style="color:${palette[1]}">← ${teams[1].code}</b> &nbsp; ● Гол &nbsp; ○ Другой удар</small></div>
 <div class="shotlist">${details
   .map(
     (s, i) =>
       `<button data-at="${i}" style="border-left:3px solid ${palette[m.shotLog[i].team]}">${s}</button>`,
   )
   .reverse()
   .join("")}</div></div></details>`;
}
function stats(m: Match) {
  if (m.series && m.config.training) {
    const n = m.score[0],
      best = recordFor(m.config.training);
    return `<div class="series"><h2>${m.phase === "end" ? medal(n) : "Серия ударов"}</h2>
    <div>${Array.from({ length: 5 }, (_, i) => `<b class="${i >= m.tries.length ? "" : m.tries[i] ? "scored" : "missed"}">${i >= m.tries.length ? i + 1 : m.tries[i] ? "✓" : "×"}</b>`).join("")}</div>
    <p>Голов · ${n} из 5</p><p>${best >= 0 ? "Рекорд профиля · " + best + "/5" : "Первая серия"}</p>
    <small>Бронза · 2 &nbsp; Серебро · 4 &nbsp; Золото · 5</small></div>`;
  }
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
 <div id="notice"></div><div id="passGuide"></div><button id="pause" aria-label="Пауза">Ⅱ</button><div id="fps"></div><div id="hint"></div>
 <canvas id="radar" width="330" height="215"></canvas><div id="bars">${[0, 1].map((t) => `<div style="border-color:${config.teams[t].colors[0]}"><strong id="user${t}"></strong><i id="bar${t}"></i><i id="charge${t}"></i></div>`).join("")}</div>
 ${prefs.touch ? touchUI : ""}</div><div id="overlay" hidden></div>`;
  const v = field($("world"), m, two),
    overlay = $("overlay");
  const pad = [new Controller(), new Controller()];
  const radar = $("radar") as HTMLCanvasElement,
    ctx = radar.getContext("2d")!;
  radar.hidden = !prefs.radar;
  const own = (t: number) =>
    m.owner >= 0
      ? players[m.owner].team === t
      : m.received >= 0 &&
        players[m.received].team === t &&
        m.controlled[t] === m.received;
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
    speed = 0.75,
    replayCam = v.tactical ? 0 : 6,
    replayDir = 1,
    frozen = false,
    redrawReplay = true;
  let clip: Frame[] = [];
  const goals: { title: string; frames: Frame[]; dir: number }[] = [];
  const speedLabel = () => String(speed).replace(".", ",") + "×";
  function openReplay(index = -1) {
    const goal = goals[index];
    playing = true;
    frozen = false;
    sample = 0;
    speed = 0.75;
    redrawReplay = true;
    clip = goal?.frames ?? replay;
    replayDir = goal?.dir ?? m.dir(0);
    overlay.innerHTML = `<div class="film"><div class="filmTitle"><b>● ПОВТОР</b> ${goal?.title ?? "Последний эпизод"}</div>
    <div><button id="runFilm" aria-label="Пауза повтора">Ⅱ</button>
    <input id="seek" aria-label="Позиция повтора" type="range" min="0" max="${clip.length - 1}" value="0" step="1">
    <button id="rate">${speedLabel()}</button>
    <select id="angle" aria-label="Камера повтора">${(v.tactical ? [0, 3] : [0, 2, 3, 6]).map((i) => `<option value="${i}" ${i === replayCam ? "selected" : ""}>${cameras[i]}</option>`).join("")}</select>
    <button id="stopReplay" aria-label="Закрыть повтор">×</button></div></div>`;
    $("stopReplay").onclick = pause;
    $("runFilm").focus();
    $("rate").onclick = () => {
      speed = speed >= 1 ? 0.25 : speed + 0.25;
      $("rate").textContent = speedLabel();
    };
    $("runFilm").onclick = () => {
      if (sample >= clip.length - 1) sample = 0;
      frozen = !frozen;
      $("runFilm").textContent = frozen ? "▶" : "Ⅱ";
    };
    $("angle").onchange = () => {
      replayCam = +($("angle") as HTMLSelectElement).value;
      redrawReplay = true;
    };
    $("seek").oninput = () => {
      frozen = true;
      sample = +($("seek") as HTMLInputElement).value;
      $("runFilm").textContent = "▶";
      redrawReplay = true;
    };
  }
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
    if (playing && e.code === "Space") {
      e.preventDefault();
      if (!e.repeat) $("runFilm").click();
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
      last = capture(m, last);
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
 <h1>${ended ? (m.series ? "Серия завершена" : "Итоги матча") : m.phase === "break" ? m.message : "Пауза"}</h1><div class="split">${stats(m)}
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
         m.goalLog
           .map(
             (g) =>
               `<p>${m.series ? "№" + g.minute : g.minute + "′"} · ${config.teams[g.team].code} · ${g.name}${g.ownGoal ? " (автогол)" : ""}${g.assist ? " · Пас " + g.assist : ""}</p>`,
           )
           .join("") || "Нет голов"
       }`
 }
 </div></div><div class="actions"><button id="resume" class="primary">${ended ? "Дальше" : m.phase === "break" ? "На поле" : "Продолжить"}</button>${replay.length > 2 ? '<button id="replay">Повтор</button>' : ""}${ended ? "" : '<button id="leave">Выйти</button>'}</div>
 ${goals.length ? `<div class="highlights"><span>Голы</span>${goals.map((g, i) => `<button data-goal="${i}">▶ ${g.title}</button>`).join("")}</div>` : ""}
 ${ended && !config.training ? `<div class="xp"><b>+${matchXP(m)} XP</b><span>${m.achievements.filter((k) => !profileStats().badges.includes(k)).join(" · ")}</span></div>` : ""}
 ${shotMap(m)}
 ${ended ? "" : "<small>WASD · движение &nbsp; J · пас / отбор &nbsp; K · удар &nbsp; L · вразрез &nbsp; I · навес / подкат &nbsp; Пробел · смена &nbsp; Shift · бег</small>"}</section>`;
    overlay.querySelectorAll<HTMLButtonElement>("[data-at]").forEach((b) => {
      const mark = () => {
        overlay
          .querySelectorAll("[data-shot]")
          .forEach((c) =>
            c.classList.toggle(
              "marked",
              c.getAttribute("data-shot") === b.dataset.at,
            ),
          );
      };
      b.onclick = mark;
      b.onmouseenter = mark;
      b.onfocus = mark;
    });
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
    if ($("replay")) $("replay").onclick = () => openReplay();
    overlay
      .querySelectorAll<HTMLButtonElement>("[data-goal]")
      .forEach((b) => (b.onclick = () => openReplay(+b.dataset.goal!)));
  }
  $("pause").onclick = pause;
  function hud(hint = -1) {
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
    if (hint >= 0) {
      const p = players[hint];
      ctx.strokeStyle = "#edff90";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(165 + p.x * 3.06, 107 + p.z * 3.04, 11, 0, Math.PI * 2);
      ctx.stroke();
    }
    dot(m.ball.x, m.ball.z, 5, "white");
  }
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const dt = Math.max(0, Math.min(0.15, (now - prev) / 1000));
    prev = now;
    const pads = padList(),
      start = pads.some((p) => p.buttons[9]?.pressed);
    if (start && !wasStart) {
      if (playing) pause();
      else if (paused) resume();
      else pause();
    }
    wasStart = start;
    if (playing) {
      if (frozen && !redrawReplay) return;
      const i = Math.floor(sample);
      const prevFrame = clip[i],
        nextFrame = clip[Math.min(i + 1, clip.length - 1)];
      const fraction = sample - i;
      v.draw(
        frozen ? 0 : dt * speed,
        nextFrame,
        clock(m),
        prevFrame,
        fraction,
        true,
        -1,
        replayCam,
        replayDir,
      );
      redrawReplay = false;
      ($("seek") as HTMLInputElement).value = String(i);
      if (!frozen) {
        if (sample >= clip.length - 1) {
          frozen = true;
          $("runFilm").textContent = "▶";
        } else sample = Math.min(clip.length - 1, sample + dt * 20 * speed);
      }
      return;
    }
    if (paused) return;
    showPad = pads.length > 0;
    acc += dt;
    while (acc >= DT) {
      last = capture(m, last);
      m.step(
        pad[0].sample(0, two, own(0), m.dir(0)),
        two ? pad[1].sample(1, true, own(1), m.dir(0)) : undefined,
      );
      if (m.tick % 3 === 0 && m.phase === "play") {
        replay.push(capture(m));
        if (replay.length > 160) replay.shift();
      }
      if (last.phase !== m.phase) {
        if (last.phase === "restart" && m.phase === "play")
          replay = [capture(m)];
        last = capture(m, last);
        if (m.phase === "goal") {
          replay.push(capture(m));
          const g = m.goalLog.at(-1)!;
          goals.push({
            title: `${m.series ? "№" + g.minute : g.minute + "′"} · ${g.name}${g.ownGoal ? " (АГ)" : ""}`,
            frames: replay.slice(),
            dir: m.dir(0),
          });
          if (goals.length > 10) goals.shift();
          ambience(0.75);
          tone(820, 0.5, 1300);
        } else if (m.phase === "restart") {
          ambience(0.16);
          tone(2100, 0.23, 2500);
        }
        if (m.phase === "break" || m.phase === "end") {
          if (m.phase === "end" && m.series && config.training)
            recordSeries(config.training, m.score[0]);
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
    let hint = -1;
    if (
      prefs.help &&
      m.owner >= 0 &&
      (m.phase === "play" || m.phase === "restart")
    ) {
      const p = players[m.owner],
        t = p.team,
        pass = pad[t].passPreview;
      if (
        pass &&
        (t === 0 || two) &&
        p.id === m.controlled[t] &&
        !(m.phase === "restart" && m.restart === "penalty") &&
        !(config.assist === "manual" && Math.hypot(pass.x, pass.z) > 0.15)
      )
        hint = target(m, p, pass)?.id ?? -1;
    }
    const guide = $("passGuide");
    const label = hint >= 0 ? "→  " + players[hint].bio.name : "";
    if (guide.textContent !== label) guide.textContent = label;
    v.draw(dt, m, clock(m), last, acc / DT, false, hint);
    hud(hint);
    frames++;
    if (now - stamp > 1500) {
      const fps = (frames * 1000) / (now - stamp);
      if (prefs.fps)
        $("fps").textContent =
          Math.round(fps) +
          (v.tactical ? " FPS · Canvas" : " FPS · " + v.calls() + " DC");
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
