import type { Result } from "./types";
export const milestones = [
  "Хет-трик",
  "Дальний удар",
  "Гол со штрафного",
  "Камбэк",
  "Победа на высокой сложности",
];
export function matchXP(r: Result) {
  const won = r.score[0] + r.pens[0] > r.score[1] + r.pens[1];
  return 30 + (won ? 30 : 0) + 10 * Math.min(6, r.score[0]);
}
export const weather = ["day", "sunset", "night", "rain"] as const;
export const arenas = ["База", "Олд Парк", "Орбита", "Метрополь", "Финал"];
export const skies = ["День", "Закат", "Ночь", "Дождь"];
export const difficulties = [
  "Новичок",
  "Любитель",
  "Полупрофи",
  "Профессионал",
  "Мировой класс",
  "Легенда",
  "Максимум",
];
export const cameras = [
  "Трансляция",
  "Общий план",
  "Динамика",
  "За воротами",
  "Классика",
  "Игрок",
  "Кино",
];
export const controls: Record<string, string> = {
  pass: "KeyJ",
  shoot: "KeyK",
  through: "KeyL",
  cross: "KeyI",
  switch: "Space",
  sprint: "ShiftLeft",
  shield: "ControlLeft",
  skill: "KeyF",
  press: "KeyE",
  rush: "KeyQ",
  chip: "KeyU",
  curve: "KeyO",
  power: "KeyP",
};
export const desc: Record<string, string> = {
  pass: "Пас / отбор",
  shoot: "Удар",
  through: "Вразрез",
  cross: "Навес / подкат",
  switch: "Смена / забегание",
  sprint: "Спринт",
  shield: "Укрыть мяч",
  skill: "Финт",
  press: "Прессинг",
  rush: "Выход вратаря",
  chip: "Переброс",
  curve: "С подкруткой",
  power: "Силовой",
};
export function read<T>(key: string, base: T): T {
  try {
    return {
      ...base,
      ...JSON.parse(localStorage.getItem("volt27." + key) || "{}"),
    };
  } catch {
    return base;
  }
}
export function save(key: string, s: unknown) {
  try {
    localStorage.setItem("volt27." + key, JSON.stringify(s));
  } catch {
    alert("Память браузера недоступна. Прогресс может не сохраниться.");
  }
}
export const prefs = read("options2", {
  quality: 1,
  cam: 0,
  volume: 35,
  zoom: 100,
  radar: true,
  touch: matchMedia("(pointer:coarse)").matches,
  fps: false,
  profile: 1,
  assist: 0,
  keys: { ...controls },
  dead: 17,
  difficulty: 1,
  half: 90,
  help: true,
});
export const persist = () => save("options2", prefs);
export const stats = () =>
  read("profile" + prefs.profile, {
    history: [] as string[],
    badges: [] as string[],
    xp: 0,
    games: 0,
    wins: 0,
    goals: 0,
    shutouts: 0,
    last: "",
  });
export function padList() {
  return Array.from(navigator.getGamepads?.() || []).filter(
    Boolean,
  ) as Gamepad[];
}

type Drill = "penalty" | "free" | "attack";
export const recordFor = (drill: Drill) =>
  read("series." + prefs.profile + "." + drill, { best: -1 }).best;
export function recordSeries(drill: Drill, n: number) {
  if (n > recordFor(drill))
    save("series." + prefs.profile + "." + drill, { best: n });
}
export function medal(n: number) {
  return n === 5
    ? "Золото"
    : n >= 4
      ? "Серебро"
      : n >= 2
        ? "Бронза"
        : n >= 0
          ? "Без медали"
          : "Нет попыток";
}
