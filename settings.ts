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
