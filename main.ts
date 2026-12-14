import "@fontsource/oswald/cyrillic-700.css";
import "@fontsource/oswald/latin-700.css";
import "@fontsource/manrope/cyrillic-700.css";
import "@fontsource/manrope/latin-700.css";
import "./style.css";
import {
  createElement,
  Shirt,
  Trophy,
  Shield,
  Goal,
  BriefcaseBusiness,
  UserRound,
  Settings,
  ChevronRight,
  Gamepad2,
  ArrowLeft,
  ArrowRight,
  Volume2,
  VolumeX,
  Maximize,
  Layers,
  Keyboard,
  Play,
  type IconNode,
} from "lucide";
import { clubs } from "./data";
import { studio } from "./view";
import { game } from "./game";
import type { Club, Config, Fixture, Mode, Result, Tactics } from "./types";
import { formations, formation } from "./ai";
import { renderMode, titles, summary } from "./modes";
import {
  prefs,
  recordFor,
  milestones,
  matchXP,
  medal,
  stats,
  persist,
  save,
  arenas,
  skies,
  weather,
  cameras,
  difficulties,
  controls,
  desc,
  padList,
} from "./settings";
import { audio, tone } from "./audio";
const $ = (id: string) => document.getElementById(id)!;
const el = $("app");
const icon = (node: IconNode) =>
  createElement(node, { width: 22, height: 22, "stroke-width": 1.9 }).outerHTML;
const btn = (id: string, label: string, style = "") =>
  `<button id="${id}" class="${style}">${label}</button>`;
const sel = (id: string, label: string, opts: (string | number)[], i: number) =>
  `<label>${label}<select id="${id}">${opts.map((x, j) => `<option value="${j}" ${j === i ? "selected" : ""}>${x}</option>`).join("")}</select></label>`;
const change = (id: string, fn: (v: number) => void) =>
  ($(id).onchange = () => fn(+($(id) as HTMLSelectElement).value));
const click = (id: string, fn: () => void) => ($(id).onclick = fn);
const sections = ["collection", "coach", "career", "cup"] as Mode[];
let onBack = () => {},
  clean = () => {},
  inGame = false,
  rebinding = "",
  lastPad = false;
function page(html: string, back = home) {
  clean();
  clean = () => {};
  onBack = back;
  inGame = false;
  el.scrollTop = 0;
  rebinding = "";
  el.innerHTML = html;
  el.className = "screen";
  if ($("back")) click("back", back);
  if ($("profile")) click("profile", profile);
  if ($("opts")) click("opts", () => options());
}
const header = (title: string) =>
  `<div class="top">${btn("back", icon(ArrowLeft) + " Назад")}<b>${title}</b><span>VOLT <em>27</em></span></div>`;
function home() {
  const s = stats();
  page(
    `<div class="lobby"><div class="bg"></div><header><div class="brand"><svg viewBox="0 0 90 70"><path d="M1 4h23l11 42L60 4h24L41 69H19z" fill="#c1ff40"/><path d="M31 4h19L36 27z" fill="white"/></svg><span>ФУТБОЛ &nbsp; / &nbsp; СЕЗОН 27</span></div>
 <div class="tools">${btn("profile", icon(UserRound) + " Профиль " + prefs.profile)}${btn("opts", icon(Settings) + "<span>Настройки</span>")}${btn("full", icon(Maximize))}</div></header>
 <article><div class="word">VOLT<span>27</span></div>
 <nav>${btn("quick", icon(Play) + "<span>Быстрый матч</span>" + icon(ArrowRight), "kickoff")}
 ${sections.map((k, i) => btn(k, icon([Layers, BriefcaseBusiness, Shirt, Trophy][i]) + `<span>${titles[k]}</span><small>${summary(k)}</small>`)).join("")}
 ${btn("practice", icon(Goal) + "<span>Тренировка</span>")}</nav></article>
 <footer><span><kbd>Enter</kbd> Выбрать</span><span><kbd>↑</kbd> <kbd>↓</kbd> Навигация</span>
 ${btn("guide", icon(Gamepad2) + " Управление")}<small>${s.games ? "Матчей · " + s.games + "   /   Побед · " + s.wins : "11 × 11 &nbsp; / &nbsp; ЛОКАЛЬНАЯ ИГРА"}</small></footer></div>`,
    () => {},
  );
  $("opts").ariaLabel = "Настройки";
  $("full").ariaLabel = "Во весь экран";
  click("full", () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  });
  click("quick", () => setup());
  click("practice", practice);
  click("guide", guide);
  sections.forEach((k) => click(k, () => mode(k)));
  $("quick").focus({ preventScroll: true });
}
function mode(k: Mode) {
  page("");
  renderMode(el, k, (f, done) => setup(f, done, () => mode(k)), home);
}
function profile() {
  const s = stats();
  page(
    header("Профиль") +
      `<div class="panel compact"><div class="eyebrow">Локальные сохранения</div><h1>Профиль ${prefs.profile}</h1>
 <div class="xp"><b>Уровень ${1 + Math.floor(s.xp / 250)}</b><progress value="${s.xp % 250}" max="250"></progress><span>${s.xp % 250} / 250 XP</span></div>
 <div class="settings">${sel("save", "Активный профиль", [1, 2, 3], prefs.profile - 1)}</div>
 <div class="stats">${["Матчей", "Побед", "Голов", "Сухих матчей"].map((l, i) => `<div>${l}<b>${[s.games, s.wins, s.goals, s.shutouts][i]}</b></div>`).join("")}</div>
 <p>${s.history.length ? "" : s.last || "Сыграй первый матч, чтобы открыть статистику."}</p>
 <div class="eyebrow">Достижения</div><p>${[s.games > 0, s.wins > 0, s.goals >= 10, s.shutouts > 0, s.goals > 0, ...milestones.map((b) => s.badges.includes(b))].map((x, i) => `<span style="opacity:${x ? 1 : 0.4}">${x ? "✓" : "○"} ${["Дебют", "Первая победа", "Десятка", "Сухой матч", "Первый гол", ...milestones][i]}</span>`).join(" &nbsp; ")}</p>
 ${s.history.length ? `<details class="history" open><summary>Последние матчи</summary>${s.history.map((v) => `<div>${v}</div>`).join("")}</details>` : ""}
 ${btn("ok", "В меню", "primary")}</div>`,
  );
  change("save", (i) => {
    prefs.profile = i + 1;
    persist();
    profile();
  });
  click("ok", home);
}
function guide() {
  page(
    header("Управление") +
      `<section class="panel compact"><h1>Управление</h1><p>WASD или стрелки — движение и прицел. Удерживай кнопку, чтобы набрать силу. Отпусти для касания. Нажми пас во время замаха для обманного движения.</p>
 <div class="bindings">${Object.entries(prefs.keys)
   .map(([k, v]) =>
     btn("bind" + k, desc[k] + " <kbd>" + v.replace("Key", "") + "</kbd>"),
   )
   .join("")}</div>
 <p>Удерживай пас, чтобы увидеть адресата. Отпусти пас перед приёмом мяча для игры в касание. В защите задай направление при смене игрока.</p>
 <p>Esc — пауза · C — камера · 1 / 2 / 3 — блок, баланс, прессинг. Нажми на назначение, затем на новую клавишу.</p>
 <p>Геймпад · левый стик — бег, A — пас, B — удар, Y — вразрез, X — навес. RT — спринт, LT — укрывание, LB — смена, RB — прессинг. Правый стик — финт или смена, Start — пауза.</p>
 ${btn("reset", "По умолчанию")}</section>`,
  );
  for (const k in prefs.keys)
    click("bind" + k, () => {
      rebinding = k;
      $("bind" + k).textContent = "Нажми клавишу…";
    });
  click("reset", () => {
    prefs.keys = { ...controls };
    persist();
    guide();
  });
}
function options() {
  page(
    header("Настройки") +
      `<section class="panel compact"><h1>Настройки</h1><div class="settings">
 ${sel("quality", "Графика", ["Экономичная", "Баланс", "Высокая", "Тактический вид"], prefs.quality)}
 ${sel("cam", "Камера", cameras, prefs.cam)}${sel("assist", "Помощь", ["Авто", "Полуавто", "Вручную"], prefs.assist)}
 ${(["volume", "zoom", "dead"] as const).map((k, i) => `<label>${["Громкость", "Масштаб", "Мёртвая зона"][i]}<input id="${k}" type="range" min="${i === 1 ? 70 : 0}" max="${[100, 130, 45][i]}" value="${prefs[k]}"></label>`).join("")}
 ${(["touch", "radar", "help", "fps"] as const).map((k, i) => sel(k, ["Экранные кнопки", "Радар", "Подсказки", "Счётчик FPS"][i], ["Выкл", "Вкл"], +prefs[k])).join("")}</div>
 <div class="actions">${btn("guide", "Управление") + btn("ok", "Готово", "primary")}</div></section>`,
  );
  for (const k of [
    "quality",
    "cam",
    "assist",
    "volume",
    "zoom",
    "dead",
  ] as const)
    change(k, (n) => {
      prefs[k] = n;
      persist();
      audio();
    });
  for (const k of ["radar", "help", "fps", "touch"] as const)
    change(k, (n) => {
      prefs[k] = !!n;
      persist();
    });
  click("guide", guide);
  click("ok", home);
}
function practice() {
  const best = (["penalty", "free", "attack"] as const).map(recordFor);
  page(
    header("Тренировка") +
      `<div class="panel compact"><div class="eyebrow">Тренировочный центр</div><h1>Выбери упражнение</h1><p>Забей 2 из 5 для бронзы, 4 для серебра и 5 для золота. Можно также тренироваться на время без медалей.</p>
 <div class="drills">${["Пенальти", "Штрафные", "Выход к воротам"].map((s, i) => btn("d" + i, `<b>${s}<span class="best">${medal(best[i])}${best[i] >= 0 ? " · " + best[i] + "/5" : ""}</span></b><small>${["Целься вверх или вниз. Отпусти удар до заполнения шкалы.", "Обведи стенку ударом с подкруткой.", "Пройди защиту с помощью ускорения или финта."][i]}</small>` + icon(ChevronRight))).join("")}</div></div>`,
  );
  (["penalty", "free", "attack"] as const).forEach((t, i) =>
    click("d" + i, () => setup(undefined, undefined, practice, t)),
  );
}
const tac = (team: Club): Tactics => ({
  formation: team.formation,
  width: 50,
  height: 50,
  press: 50,
  tempo: 50,
});
function setup(
  f?: Fixture,
  done?: (r: Result) => void,
  back = home,
  training?: Config["training"],
) {
  const teams = structuredClone(f?.teams ?? [clubs[0], clubs[1]]) as [
    Club,
    Club,
  ];
  const tactics: [Tactics, Tactics] = [tac(teams[0]), tac(teams[1])];
  let stadium = training ? 0 : teams[0].stadium,
    weatherId = 0,
    two = false,
    ko = f?.knockout ?? false;
  const kits = [0, 0],
    orig = teams.map((t) => t.colors);
  let series = !!training;
  const halves = [30, 60, 90, 120, 180, 300, 450];
  const redraw = () => {
    teams.forEach(
      (c, t) =>
        (c.colors =
          kits[t] === 1
            ? ["#fafcff", "#e4e6f0", orig[t][0]]
            : kits[t] === 2
              ? ["#141924", "#111523", orig[t][0]]
              : orig[t]),
    );
    const rgb = teams.map((c) =>
      c.colors[0]
        .slice(1)
        .match(/../g)!
        .map((x) => parseInt(x, 16)),
    );
    const clash = Math.hypot(...rgb[0].map((v, i) => v - rgb[1][i])) < 100;
    page(
      header(training ? "Тренировка" : "Подготовка к матчу") +
        `<section class="setup"><div class="studio"><div class="teamheads">${teams
          .map(
            (
              team,
              i,
            ) => `<div><div class="eyebrow">${i ? (two ? "Игрок 2" : "Соперник") : "Игрок 1"} · ${Math.round(team.squad.slice(0, 11).reduce((a, p) => a + p.rating, 0) / 11)}</div>
 ${
   f
     ? "<h2>" + team.name + "</h2>"
     : sel(
         "club" + i,
         "",
         clubs.map((c) => c.name),
         clubs.findIndex((c) => c.name === team.name),
       )
 }</div>`,
          )
          .join("")}</div><div id="models"></div>
 <div class="teamheads kits">${teams.map((c, t) => sel("kit" + t, "", ["Основная", "Светлая", "Тёмная"], kits[t])).join("")}</div></div>
 <div class="panel"><div class="eyebrow">11 × 11 &nbsp; / &nbsp; ${training ? "Тренировка" : ko ? "До победы" : "Товарищеская игра"}</div><h1>${training ? { attack: "Атака", penalty: "Пенальти", free: "Штрафные" }[training] : "Условия матча"}</h1>
 <div class="settings">${
   sel("stadium", "Стадион", arenas, stadium) +
   sel("sky", "Условия", skies, weatherId) +
   sel(
     "half",
     training ? "Формат" : "Тайм",
     [
       ...(training ? ["Серия · 5 попыток"] : []),
       ...halves.map((n) => n + " сек"),
     ],
     series ? 0 : halves.indexOf(prefs.half) + Number(!!training),
   ) +
   sel("diff", "Уровень", difficulties, prefs.difficulty)
 }
 ${!f && !training ? sel("local", "Соперник", ["Компьютер", "Игрок 2 · геймпад"], +two) + sel("ko", "При ничьей", ["Завершить", "Доп. время и пен."], +ko) : ""}
 </div><div class="actions">${btn("squad", icon(Shirt) + " " + tactics[0].formation) + btn("start", "На поле " + icon(ArrowRight), "primary")}</div>
 <small id="warn">${clash ? "Выбери контрастную форму" : two ? "Подключи один или два геймпада" : f?.locked !== undefined ? "Твой игрок · " + teams[0].squad[f.locked].name : "WASD · движение   /   J · пас   /   K · удар"}</small></div></section>`,
      back,
    );
    try {
      clean = studio($("models"), teams);
    } catch {
      $("models").textContent =
        "Для игры нужен WebGL 2. Включи аппаратное ускорение браузера.";
    }
    for (let i = 0; i < 2; i++) {
      change("kit" + i, (j) => {
        kits[i] = j;
        redraw();
      });
      if (!f)
        change("club" + i, (j) => {
          teams[i] = structuredClone(clubs[j]);
          orig[i] = teams[i].colors;
          tactics[i] = tac(teams[i]);
          if (!i && !training) stadium = teams[i].stadium;
          redraw();
        });
    }
    if (!f && !training) {
      change("local", (n) => {
        two = !!n;
        redraw();
      });
      change("ko", (n) => {
        ko = !!n;
        redraw();
      });
    }
    change("stadium", (n) => (stadium = n));
    change("sky", (n) => (weatherId = n));
    change("half", (n) => {
      series = !!training && n === 0;
      if (series) return;
      prefs.half = halves[n - Number(!!training)];
      persist();
    });
    change("diff", (n) => {
      prefs.difficulty = n;
      persist();
    });
    click("squad", () => lineup(teams[0], tactics[0], redraw, f?.locked));
    ($("start") as HTMLButtonElement).disabled = clash;
    click("start", () => {
      if (two && !padList().length) {
        $("warn").textContent = "Нужен геймпад. Нажми на нём любую кнопку.";
        return;
      }
      const cfg: Config = {
        teams,
        tactics,
        stadium,
        weather: weather[weatherId],
        difficulty: prefs.difficulty,
        half: prefs.half,
        seed: Math.floor(Math.random() * 4294967296),
        knockout: ko,
        locked: f?.locked,
        training,
        series,
        assist: (["auto", "semi", "manual"] as const)[prefs.assist],
      };
      page('<div class="loading">VOLT <em>27</em></div>');
      inGame = true;
      el.className = "match";
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          try {
            game(el, cfg, two, (r) => {
              if (r && !training) {
                const s = stats();
                s.games++;
                s.goals += r.score[0];
                s.wins += Number(
                  r.score[0] + r.pens[0] > r.score[1] + r.pens[1],
                );
                s.shutouts += Number(r.score[1] === 0);
                s.last =
                  teams[0].name +
                  " " +
                  r.score.join(" : ") +
                  " " +
                  teams[1].name;
                if (r.pens[0] + r.pens[1])
                  s.last += " · пен. " + r.pens.join(" : ");
                s.xp += matchXP(r);
                s.history = [s.last, ...s.history].slice(0, 12);
                s.badges = [...new Set([...s.badges, ...r.achievements])];
                save("profile" + prefs.profile, s);
                done?.(r);
              }
              back();
            });
          } catch (err) {
            console.error(err);
            page(
              header("Запуск игры") +
                '<div class="panel compact">Не удалось запустить 3D. Проверь поддержку WebGL 2 и аппаратное ускорение.</div>',
              back,
            );
          }
        }),
      );
    });
  };
  redraw();
}
function lineup(team: Club, t: Tactics, back: () => void, locked?: number) {
  let selected = -1;
  const row = (i: number) => {
    const p = team.squad[i];
    return `<button data-index="${i}" class="${selected === i ? "primary" : ""}">${p.pos} · ${p.name} <b>${p.rating}</b></button>`;
  };
  const draw = () => {
    page(
      header("Состав и тактика") +
        `<div class="panel lineups"><div class="pitch">${team.squad
          .slice(0, 11)
          .map((_, i) => {
            const p = formation(t.formation, i);
            return `<div style="left:${50 + p.z * 1.57}%;top:${45 - p.x * 0.9}%">${row(i)}</div>`;
          })
          .join(
            "",
          )}</div><div><div class="settings">${sel("shape", "Схема", formations, formations.indexOf(t.formation))}
 ${(["height", "press", "width", "tempo"] as const).map((k, i) => `<label>${["Высота", "Прессинг", "Ширина", "Темп"][i]}<input id="${k}" type="range" value="${t[k]}"></label>`).join("")}</div>
 <h3>Запасные</h3><div class="bench">${team.squad
   .slice(11)
   .map((_, i) => row(11 + i))
   .join(
     "",
   )}</div><p>Выбери двух игроков, чтобы поменять их местами.</p>${btn("ok", "Готово", "primary")}</div></div>`,
      back,
    );
    click("ok", back);
    change("shape", (n) => {
      t.formation = formations[n];
      draw();
    });
    for (const k of ["height", "press", "width", "tempo"] as const)
      change(k, (n) => (t[k] = n));
    el.querySelectorAll<HTMLButtonElement>("[data-index]").forEach(
      (b) =>
        (b.onclick = () => {
          const i = +b.dataset.index!;
          if (i === locked) return;
          if (selected < 0) selected = i;
          else {
            const s = team.squad;
            if (
              (i !== 0 || s[selected].pos === "ВР") &&
              (selected !== 0 || s[i].pos === "ВР")
            )
              [s[i], s[selected]] = [s[selected], s[i]];
            selected = -1;
          }
          draw();
        }),
    );
  };
  draw();
}
const focus = (dir: number) => {
  const all = Array.from(
    el.querySelectorAll<HTMLElement>(
      "button:not(:disabled), select, input, summary",
    ),
  ).filter((b) => b.offsetWidth);
  const i = all.indexOf(document.activeElement as HTMLElement);
  all[i < 0 ? 0 : (i + dir + all.length) % all.length]?.focus();
};
window.addEventListener("keydown", (e) => {
  if (inGame) return;
  if (rebinding) {
    e.preventDefault();
    if (
      e.code !== "Escape" &&
      !Object.values(prefs.keys).includes(e.code) &&
      ![
        "KeyA",
        "KeyS",
        "KeyW",
        "KeyD",
        "KeyC",
        "Digit1",
        "Digit2",
        "Digit3",
        "Tab",
        "Enter",
      ].includes(e.code) &&
      !e.code.startsWith("Arrow")
    ) {
      prefs.keys[rebinding] = e.code;
      persist();
    }
    guide();
    return;
  }
  if (e.key === "Escape") onBack();
  else if (
    ["ArrowDown", "ArrowUp"].includes(e.key) &&
    !(
      e.target instanceof HTMLSelectElement ||
      e.target instanceof HTMLInputElement
    )
  ) {
    e.preventDefault();
    focus(e.key === "ArrowDown" ? 1 : -1);
  }
});
document.addEventListener(
  "click",
  (e) => {
    if ((e.target as HTMLElement).closest("button")) {
      audio();
      tone();
    }
  },
  true,
);
function menuPad() {
  const g = padList()[0];
  if (g && (!inGame || !$("overlay")?.hidden)) {
    const b = (i: number) => g.buttons[i]?.pressed,
      dir = b(12) || g.axes[1] < -0.6 ? -1 : b(13) || g.axes[1] > 0.6 ? 1 : 0,
      dx = b(14) || g.axes[0] < -0.6 ? -1 : b(15) || g.axes[0] > 0.6 ? 1 : 0;
    const active = document.activeElement as HTMLElement;
    if (!lastPad) {
      if (dir) focus(dir);
      else if (b(0)) active?.click();
      else if (b(1)) {
        if (inGame) ($("stopReplay") ?? $("resume"))?.click();
        else onBack();
      } else if (
        dx &&
        active instanceof HTMLInputElement &&
        active.type === "range"
      ) {
        active.value = String(
          Number(active.value) + dx * (active.id === "seek" ? 10 : 5),
        );
        active.dispatchEvent(new Event("input"));
      } else if (dx && active instanceof HTMLSelectElement) {
        active.selectedIndex = Math.min(
          active.length - 1,
          Math.max(0, active.selectedIndex + dx),
        );
        active.dispatchEvent(new Event("change"));
      }
    }
    lastPad = !!(dir || dx || b(0) || b(1));
  }
  requestAnimationFrame(menuPad);
}
home();
menuPad();
if (import.meta.env.PROD && "serviceWorker" in navigator)
  navigator.serviceWorker.register("./sw.js").catch(console.warn);
