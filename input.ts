import { prefs, padList } from "./settings";
import type { Input, Kick } from "./types";
export const touchUI = `<div id="stick"><i></i></div><div id="keys">${["sprint", "through", "cross", "switch", "pass", "shoot"].map((k, i) => `<button data-k="${k}">${["Бег", "Вразрез", "Навес", "Смена", "Пас", "Удар"][i]}</button>`).join("")}</div>`;
const mappings: Record<string, number> = {
  pass: 0,
  shoot: 1,
  through: 3,
  cross: 2,
  switch: 4,
  press: 5,
  shield: 6,
  sprint: 7,
  rush: 10,
  skill: 11,
};
export class Controller {
  keys = new Set<string>();
  padKeys = new Set<string>();
  vx = 0;
  vz = 0;
  down: Record<string, number> = {};
  tapped = new Set<string>();
  pending: Partial<Input> = {};
  aiming: Input = { x: 0, z: 0 };
  get passPreview(): Input | undefined {
    const key = (["pass", "through", "cross"] as const).find(
      (k) => this.down[k] != null,
    );
    return key
      ? {
          ...this.aiming,
          kick: key,
          power: Math.min(1, 0.12 + (performance.now() - this.down[key]) / 840),
        }
      : undefined;
  }
  get charge() {
    return Math.max(
      0,
      ...Object.values(this.down).map((t) =>
        Math.min(1, 0.12 + (performance.now() - t) / 840),
      ),
    );
  }
  reset() {
    this.padKeys.clear();
    this.keys.clear();
    this.vx = this.vz = 0;
    this.down = {};
    this.tapped.clear();
    this.pending = {};
  }
  receive(k: string, on: boolean, own: boolean) {
    if (this.keys.has(k) === on) return;
    if (on) {
      this.keys.add(k);
      if (k === "switch" || k === "skill") this.tapped.add(k);
      if (!own && (k === "pass" || k === "cross")) {
        this.tapped.add(k === "pass" ? "tackle" : "slide");
        return;
      }
      if (
        [
          "pass",
          "through",
          "cross",
          "shoot",
          "curve",
          "power",
          "chip",
        ].includes(k)
      )
        this.down[k] = performance.now();
      if (k === "pass" && this.down.shoot != null) {
        this.tapped.add("skill");
        delete this.down.shoot;
        delete this.down.pass;
      }
    } else {
      this.keys.delete(k);
      if (this.down[k] != null) {
        let kick = k as Kick;
        if (k === "shoot") {
          if (this.keys.has("press")) kick = "curve";
          else if (this.keys.has("switch")) kick = "chip";
          else if (this.keys.has("shield")) kick = "power";
        }
        const power = Math.min(
          1,
          0.12 + (performance.now() - this.down[k]) / 840,
        );
        if (own || (k !== "pass" && k !== "cross"))
          this.pending = { kick, power };
        delete this.down[k];
      }
    }
  }
  keyboard(e: KeyboardEvent, on: boolean, own: boolean) {
    let k =
      Object.keys(prefs.keys).find((k) => prefs.keys[k] === e.code) ?? e.code;
    if (!e.repeat) this.receive(k, on, own);
  }
  sample(t: number, two: boolean, own: boolean, dir: number) {
    const pads = padList();
    const pad = pads[two && pads.length === 1 ? t - 1 : t],
      dead = prefs.dead / 100;
    for (const [key, n] of Object.entries(mappings)) {
      const pressed = !!pad?.buttons[n]?.pressed;
      if (pressed !== this.padKeys.has(key)) {
        if (pressed) this.padKeys.add(key);
        else this.padKeys.delete(key);
        this.receive(key, pressed, own);
      }
    }
    if (pad) {
      this.receive("stick", Math.hypot(pad.axes[2], pad.axes[3]) > 0.65, own);
      if (this.keys.has("stick") && !this.keys.has("latch")) {
        this.tapped.add(own ? "skill" : "switch");
        this.keys.add("latch");
      } else if (!this.keys.has("stick")) this.keys.delete("latch");
    }
    const h = (...keys: string[]) => keys.some((k) => this.keys.has(k));
    let x =
      Number(h("KeyD", "ArrowRight")) -
      Number(h("KeyA", "ArrowLeft")) +
      this.vx;
    let z =
      Number(h("KeyS", "ArrowDown")) - Number(h("KeyW", "ArrowUp")) + this.vz;
    if (pad && Math.hypot(pad.axes[0], pad.axes[1]) > dead) {
      x = pad.axes[0];
      z = pad.axes[1];
    }
    if (prefs.cam === 3 || prefs.cam === 5) [x, z] = [-dir * z, dir * x];
    this.aiming = { x, z };
    const input: Input = {
      x,
      z,
      sprint: h("sprint"),
      shield: h("shield"),
      rush: h("rush"),
      press: h("press"),
      ...this.pending,
    };
    if (pad && this.tapped.has("switch") && this.keys.has("stick")) {
      const sx = pad.axes[2],
        sz = pad.axes[3],
        behind = prefs.cam === 3 || prefs.cam === 5;
      input.switchX = behind ? -dir * sz : sx;
      input.switchZ = behind ? dir * sx : sz;
    }
    for (const k of this.tapped) Object.assign(input, { [k]: true });
    this.tapped.clear();
    this.pending = {};
    return input;
  }
  bindTouch(own: () => boolean) {
    const s = document.querySelector<HTMLElement>("#stick")!,
      tip = s.firstElementChild as HTMLElement;
    s.onpointerdown = (e) => {
      s.setPointerCapture(e.pointerId);
      move(e);
    };
    function move(e: PointerEvent) {
      if (!s.hasPointerCapture(e.pointerId)) return;
      const r = s.getBoundingClientRect(),
        a = e.clientX - r.left - r.width / 2,
        b = e.clientY - r.top - r.height / 2,
        l = Math.max(r.width * 0.35, Math.hypot(a, b));
      input.vx = a / l;
      input.vz = b / l;
      tip.style.transform = `translate(${(a / l) * 80}%,${(b / l) * 80}%)`;
    }
    const input = this;
    s.onpointermove = move;
    s.onlostpointercapture = () => {
      this.vx = this.vz = 0;
      tip.style.transform = "";
    };
    document.querySelectorAll<HTMLButtonElement>("[data-k]").forEach((b) => {
      b.onpointerdown = (e) => {
        b.setPointerCapture(e.pointerId);
        this.receive(b.dataset.k!, true, own());
      };
      b.onlostpointercapture = () => this.receive(b.dataset.k!, false, own());
    });
  }
}
