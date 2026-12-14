import type { Bio, Club, Mode, Result, Fixture } from "./types";
import { clubs } from "./data";
import { prefs, read, save } from "./settings";
import "./modes.css";
export const titles = {
  collection: "Мой клуб",
  coach: "Карьера тренера",
  career: "Карьера игрока",
  cup: "Кубок лиги",
};
const pool = clubs.flatMap((c) => c.squad);
const rand = (n: number) => Math.floor(Math.random() * n);
function key(mode: Mode) {
  return "v1." + prefs.profile + "." + mode;
}
const defaults = () => ({
  started: false,
  club: 0,
  squad: [] as Bio[],
  wallet: 1500,
  season: 1,
  played: 0,
  won: 0,
  xp: 0,
  goals: 0,
  points: [] as number[],
  bracket: [] as number[],
  log: [] as string[],
  market: [] as number[],
  locked: 9,
  finished: false,
  success: false,
});
export const summary = (mode: Mode) => {
  const s = read(key(mode), defaults());
  return !s.started
    ? ""
    : mode === "collection"
      ? s.wallet + " монет"
      : clubs[s.club].name +
        " · " +
        (s.finished ? "Итоги" : "Матч " + (s.played + 1));
};
function boost(b: Bio) {
  for (const k of [
    "rating",
    "pace",
    "dribble",
    "defense",
    "shot",
    "pass",
    "physical",
  ] as const)
    b[k] = Math.min(99, b[k] + 1);
}
export function renderMode(
  el: HTMLElement,
  mode: Mode,
  play: (fixture: Fixture, done: (r: Result) => void) => void,
  back: () => void,
) {
  let s = read(key(mode), defaults());
  const cards = mode === "collection",
    cup = mode === "cup",
    career = mode === "career",
    coach = mode === "coach";
  let selected = 9,
    tab = 0,
    notice = "";
  const store = () => save(key(mode), s);
  const resetMarket = () =>
    (s.market = Array.from({ length: 6 }, () => rand(pool.length)));
  const choose = (i: number) => {
    s.club = i;
    s.squad = structuredClone(clubs[i].squad);
    s.points = clubs.map(() => 0);
    s.bracket = [
      i,
      ...clubs
        .map((_, j) => j)
        .filter((j) => j !== i)
        .sort(() => Math.random() - 0.5),
    ];
    resetMarket();
    s.started = true;
    store();
  };
  const cost = (p: Bio) => Math.max(120, (p.rating - 59) ** 2 * 2);
  function card(p: Bio, i: number) {
    const color = clubs.find((c) => c.squad.some((a) => a.seed === p.seed))!
      .colors[0];
    return `<button class="vc ${p.rating >= 86 ? "special" : p.rating >= 80 ? "" : p.rating >= 71 ? "silver" : "bronze"}" data-id="${i}" aria-pressed="${selected === i}"><span>${p.rating}</span><i>${p.pos}</i><svg viewBox="0 0 64 58"><path d="M22 4L4 13 0 30 12 34 15 26V54H49V26L52 34 64 30 60 13 42 4Q32 17 22 4" fill="${color}"/><text x="32" y="39" text-anchor="middle" fill="white" stroke="#111a" font-size="21">${p.number}</text></svg><strong>${p.name}</strong></button>`;
  }
  const btn = (k: string, l: string, cls = "") =>
    `<button class="${cls}" data-a="${k}">${l}</button>`;
  function draw() {
    const team = clubs[s.club],
      squad = s.squad;
    const header = `<div class="vtop"><div><em>VOLT 27 &nbsp; / &nbsp; Профиль ${prefs.profile}</em><h1>${titles[mode]}</h1></div>${btn("home", "← В меню", "vghost")}</div>`;
    let html = "";
    if (!s.started)
      html = `<div class="vslab"><h2>${cards ? "Выбери стартовый состав" : "Выбери клуб"}</h2><p>${career ? "Играй за одного футболиста. Голы и победы дают опыт." : coach ? "Один круг, 15 туров. Зарабатывай на трансферы и борись за первое место." : cup ? "16 клубов, четыре раунда до трофея. При ничьей играем до победителя." : "Получай монеты за матчи, собирай игроков и улучшай состав."}</p><div class="teamgrid">${clubs.map((t, i) => `<button data-a="pick${i}" style="border-left:6px solid ${t.colors[0]}">${t.name}</button>`).join("")}</div></div>`;
    else {
      const p = squad[selected],
        opp = cup ? s.bracket[1] : (s.club + 1 + (s.played % 15)) % 16;
      const rank = clubs
        .map((_, i) => i)
        .sort((a, b) => s.points[b] - s.points[a] || a - b);
      const desc = cup
        ? ["1/8 финала", "Четвертьфинал", "Полуфинал", "Финал"][s.played]
        : cards
          ? "Матч клуба"
          : `Сезон ${s.season} · Тур ${s.played + 1} / 15`;
      const formation = [[8, 9, 10], [5, 6, 7], [1, 2, 3, 4], [0]];
      const grid = `<div class="vcol"><div class="vpitch">${formation.map((row) => `<div class="vlineup">${row.map((i) => card(squad[i], i)).join("")}</div>`).join("")}</div><h3>Резерв</h3><div class="vcards">${squad
        .slice(11)
        .map((b, j) => card(b, j + 11))
        .join("")}</div></div>`;
      const panels = [
        cards ? "Состав" : career ? "Игрок" : "Команда",
        ...(cards || coach ? ["Трансферы"] : []),
        ...(cards ? ["Наборы", "Обмен"] : []),
        ...(career || coach ? ["Таблица"] : []),
      ];
      let detail = `<div class="vslab"><em>${p.pos} · № ${p.number} · ${p.age} лет</em><div class="vname">${p.name} · ${p.rating}</div>
 ${["Скорость", "Удар", "Пас", "Дриблинг", "Защита", "Сила"].map((l, i) => `<div class="vbar">${l}<b>${[p.pace, p.shot, p.pass, p.dribble, p.defense, p.physical][i]}</b></div>`).join("")}
 ${career ? (s.played ? "Закреплён игрок · " + squad[s.locked].name : btn("lock", "Играть за него")) : cup ? "" : `<label>Поменять с<select id="swap">${squad.map((b, j) => (j === selected ? "" : `<option value="${j}">${b.pos} · ${b.name} (${b.rating})</option>`)).join("")}</select></label>${btn("swap", "Поменять местами")}`}
 ${cards || career ? btn("boost", "Улучшить · 100 опыта") : ""}
 ${cards && selected >= 11 ? btn("sell", "Продать за " + Math.floor(cost(p) * 0.4)) : ""}</div>`;
      let left = grid;
      if (panels[tab] === "Таблица")
        left = `<div class="vslab"><table><tr><th>Клуб</th><th>Место</th><th>Очки</th></tr>${rank.map((n, i) => `<tr ${n === s.club ? "data-home" : ""}><td>${clubs[n].name}</td><td>${i + 1}</td><td>${s.points[n]}</td></tr>`).join("")}</table></div>`;
      if (panels[tab] === "Трансферы")
        left = `<div class="vslab"><h2>Рынок</h2><p>Новые предложения после матча. Приобретённый игрок попадает в резерв.</p>${s.market.map((id, i) => `<div class="vline"><span>${pool[id].pos} · ${pool[id].name} · ${pool[id].rating}</span>${btn("buy" + i, "Купить · " + cost(pool[id]))}</div>`).join("")}</div>`;
      if (panels[tab] === "Наборы")
        left = `<div class="vslab"><h2>Три игрока</h2><p>Три независимых выбора из 288 карточек с равными шансами. За дубликат вернётся 100 монет.</p>${btn("pack", "Открыть за 650", "vgo")}<div class="vcards vreveal">${squad
          .slice(-3)
          .map((b, j) => card(b, squad.length - 3 + j))
          .join("")}</div></div>`;
      if (panels[tab] === "Обмен")
        left = `<div class="vslab"><h2>Трое за одного</h2><p>Отметь трёх запасных с общим рейтингом от 210. При обмене они покинут клуб. Награда — новый футболист с рейтингом 82 и выше.</p>${squad
          .slice(11)
          .map(
            (b, j) =>
              `<div><input type="checkbox" class="exchange" value="${j + 11}"> ${b.name} · ${b.rating}</div>`,
          )
          .join("")}${btn("exchange", "Обменять выбранных")}</div>`;
      html = `<div class="vgrid"><div class="vcol"><div class="vslab vhero"><em>${s.finished ? "Итоги" : desc}</em><div class="vbar"><h2>${s.finished ? (cup ? (s.success ? "Кубок завоёван!" : "Вылет из кубка") : "Место в лиге · " + (rank.indexOf(s.club) + 1)) : team.name + " — " + clubs[opp].name}</h2>
 ${s.finished ? btn("next", cup ? "Новый кубок" : "Следующий сезон", "vgo") : btn("play", "К матчу →", "vgo")}</div><p>Победы · ${s.won} &nbsp; Голы · ${s.goals} &nbsp; ${cards || coach ? "Монеты · " + s.wallet : ""} &nbsp; ${career || cards ? "Опыт · " + s.xp : ""}</p></div>
 <div class="vtab">${panels.map((label, j) => btn("tab" + j, label, j === tab ? "vgo" : "vghost")).join("")}</div>${left}</div><div class="vcol">${detail}
 <div class="vslab"><h3>${cup ? "Сетка кубка" : "Последние встречи"}</h3>${cup && !s.finished ? s.bracket.map((n, j) => (j % 2 ? "" : `<p>${clubs[n].name} — ${clubs[s.bracket[j + 1]].name}</p>`)).join("") : ""}${s.log.map((l) => `<p>${l}</p>`).join("")}</div></div></div>`;
    }
    el.innerHTML = `<div class="vm"><div class="vm-wrap">${header}${notice ? '<div class="vmsg">' + notice + "</div>" : ""}${html}</div></div>`;
    el.querySelectorAll<HTMLButtonElement>("[data-id]").forEach(
      (b) =>
        (b.onclick = () => {
          selected = Number(b.dataset.id);
          notice = "";
          draw();
        }),
    );
    el.querySelectorAll<HTMLButtonElement>("[data-a]").forEach(
      (b) => (b.onclick = () => act(b.dataset.a!)),
    );
  }
  function act(k: string) {
    notice = "";
    if (k === "home") {
      back();
      return;
    }
    if (k.startsWith("pick")) choose(+k.slice(4));
    if (k.startsWith("tab")) tab = +k.slice(3);
    if (k === "play") {
      const opp = cup ? s.bracket[1] : (s.club + 1 + (s.played % 15)) % 16;
      play(
        {
          teams: [{ ...clubs[s.club], squad: s.squad }, clubs[opp]],
          knockout: cup,
          locked: career ? s.locked : undefined,
        },
        (r) => {
          const [a, b] = r.score,
            win = a > b || (a === b && r.pens[0] > r.pens[1]);
          s.log.unshift(
            clubs[s.club].name +
              " " +
              a +
              " : " +
              b +
              " " +
              clubs[opp].name +
              (cup && a === b ? " (пен. " + r.pens.join(":") + ")" : ""),
          );
          s.log = s.log.slice(0, 6);
          s.played++;
          s.won += +win;
          s.goals += career ? r.goals[s.locked] : a;
          s.xp += 35 + Number(win) * 35 + (career ? r.goals[s.locked] : a) * 20;
          s.wallet += 250 + (win ? 350 : a === b ? 160 : 0) + a * 40;
          if (cup) {
            s.success = win && s.bracket.length === 2;
            s.finished = !win || s.success;
            if (!s.finished)
              s.bracket = s.bracket
                .filter((_, i) => i % 2 === 0)
                .map((id, j) => (j ? s.bracket[j * 2 + rand(2)] : s.club));
          } else if (!cards) {
            const give = (x: number, y: number, i: number, j: number) => {
              s.points[x] += i > j ? 3 : i === j ? 1 : 0;
              s.points[y] += j > i ? 3 : j === i ? 1 : 0;
            };
            give(s.club, opp, a, b);
            // Circle method: keep the managed club fixed and rotate the remaining 15 teams.
            const other = Array.from(
              { length: 14 },
              (_, i) => (s.club + 1 + ((s.played - 1 + i + 1) % 15)) % 16,
            );
            while (other.length) {
              const i = other.shift()!;
              const j = other.pop()!;
              give(i, j, rand(4), rand(4));
            }
            s.finished = s.played === 15;
          }
          resetMarket();
          store();
        },
      );
      return;
    }
    if (k === "next") {
      if (cup) {
        s = defaults();
        selected = 9;
      } else {
        s.finished = false;
        s.points.fill(0);
        s.season++;
        s.played = s.won = s.goals = 0;
      }
    }
    const squad = s.squad,
      p = squad[selected];
    const has = (b: Bio) => squad.some((v) => v.seed === b.seed);
    function add(b: Bio) {
      squad.push({
        ...b,
        number:
          Array.from({ length: 99 }, (_, i) => i + 1).find(
            (n) => !squad.some((p) => p.number === n),
          ) ?? 100 + squad.length,
      });
    }
    if (k === "swap") {
      const n = +(el.querySelector("#swap") as HTMLSelectElement).value;
      if (
        (n === 0 && p.pos !== "ВР") ||
        (selected === 0 && squad[n].pos !== "ВР")
      )
        notice = "Для этой позиции нужен вратарь";
      else {
        [squad[n], squad[selected]] = [squad[selected], squad[n]];
        selected = n;
        notice = "Состав обновлён";
      }
    }
    if (k === "lock") {
      if (selected < 1 || selected > 10)
        notice = "Выбери полевого игрока основы";
      else {
        s.locked = selected;
        notice = "Твой игрок · " + p.name;
      }
    }
    if (k === "boost") {
      const b = career ? squad[s.locked] : p;
      if (s.xp < 100 || b.rating >= 99)
        notice = "Нужно 100 опыта и рейтинг ниже 99";
      else {
        s.xp -= 100;
        boost(b);
        notice = b.name + " +1";
      }
    }
    if (k === "sell" && selected >= 11) {
      s.wallet += Math.floor(cost(p) * 0.4);
      squad.splice(selected, 1);
      selected = 9;
      notice = "Карточка продана";
    }
    if (k.startsWith("buy")) {
      const i = +k.slice(3),
        b = pool[s.market[i]];
      if (has(b)) notice = "Уже в клубе";
      else if (s.wallet < cost(b)) notice = "Недостаточно монет";
      else {
        s.wallet -= cost(b);
        add(b);
        s.market.splice(i, 1);
        selected = squad.length - 1;
        notice = b.name + " в резерве";
      }
    }
    if (k === "pack") {
      if (s.wallet < 650) notice = "Недостаточно монет";
      else {
        s.wallet -= 650;
        const names = [];
        for (let i = 0; i < 3; i++) {
          const b = pool[rand(pool.length)];
          if (has(b)) {
            s.wallet += 100;
            names.push(b.name + " (+100)");
          } else {
            add(b);
            names.push(b.name);
          }
        }
        notice = names.join(" · ");
      }
    }
    if (k === "exchange") {
      const ids = Array.from(
        el.querySelectorAll<HTMLInputElement>(".exchange:checked"),
        (b) => +b.value,
      );
      const eligible = pool.filter((b) => b.rating >= 82 && !has(b));
      if (
        ids.length !== 3 ||
        ids.reduce((sum, id) => sum + squad[id].rating, 0) < 210 ||
        !eligible.length
      )
        notice = "Условия обмена не выполнены";
      else {
        ids.reverse().forEach((i) => squad.splice(i, 1));
        const b = eligible[rand(eligible.length)];
        add(b);
        selected = squad.length - 1;
        notice = "Получен игрок · " + b.name;
      }
    }
    store();
    draw();
  }
  draw();
}
