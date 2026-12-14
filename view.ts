import * as T from "three";
import { athlete } from "./athlete";
import { addArena } from "./arena";
import { prefs } from "./settings";
import { clamp } from "./physics";
import type { Club } from "./types";
import type { Match } from "./sim";

let renderer: T.WebGLRenderer;
function init(el: HTMLElement, game = false) {
  if (!renderer)
    renderer = new T.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
  renderer.shadowMap.enabled = game && prefs.quality === 2;
  renderer.shadowMap.type = T.PCFShadowMap;
  const c = renderer.domElement;
  el.append(c);
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(36, 1, 0.08, 320);
  let scale = game ? [0.7, 1, 1.35][prefs.quality] : 1;
  let w = 0,
    h = 0;
  function render() {
    if (w !== el.clientWidth || h !== el.clientHeight) {
      w = el.clientWidth || 1;
      h = el.clientHeight || 1;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(
        Math.min(
          window.devicePixelRatio,
          scale,
          (game ? [960, 1600, 2304][prefs.quality] : 1400) / w,
        ),
      );
      renderer.setSize(w, h, false);
    }
    renderer.render(scene, camera);
  }
  return {
    scene,
    camera,
    render,
    reduce() {
      if (scale > 0.58) {
        scale *= 0.87;
        w = 0;
      }
    },
    dispose() {
      free(scene);
      c.remove();
      renderer.renderLists.dispose();
    },
  };
}
function free(group: T.Object3D) {
  group.traverse((o) => {
    if (o instanceof T.SkinnedMesh) o.skeleton.dispose();
    if (o instanceof T.DirectionalLight) o.shadow.dispose();
    if ("geometry" in o) {
      const m = o as T.Mesh;
      m.geometry.dispose();
      for (const mat of [m.material].flat()) {
        for (const v of Object.values(mat))
          if (v instanceof T.Texture) v.dispose();
        mat.dispose();
      }
    }
  });
}
function model(team: Club, i: number, t: number, p = team.squad[i]) {
  const [shirt, shorts, accent] = i
    ? team.colors
    : t
      ? ["#ff9912", "#402509", "#fff8aa"]
      : ["#19de96", "#124e3e", "#d1ff66"];
  return athlete({
    shirt,
    shorts,
    accent,
    seed: p.seed,
    name: p.name,
    number: p.number,
    keeper: !i,
  });
}
export function studio(el: HTMLElement, clubs: Club[]) {
  if (useCanvas()) return kitPreview(el, clubs);
  let v: ReturnType<typeof init>;
  try {
    v = init(el);
  } catch (e) {
    console.warn(e);
    noGPU = true;
    return kitPreview(el, clubs);
  }
  const { scene, camera } = v;
  const key = new T.DirectionalLight(0xfff3e8, 2.4),
    rim = new T.DirectionalLight(0x86cfff, 4);
  key.position.set(1.7, 3, 3);
  rim.position.set(-2, 2, -2);
  scene.add(key, rim, new T.HemisphereLight(0xf4ffff, 0x697388, 1.65));
  const pair = clubs.map((c, t) => model(c, 9, t));
  for (const p of pair) scene.add(p.root);
  let raf = 0,
    last = 0;
  function draw(now: number) {
    const dt = Math.min(0.09, (now - last) / 1000);
    last = now;
    const a = el.clientWidth / Math.max(1, el.clientHeight);
    camera.position.set(0, 1.16, Math.max(3.43, 2.75 / a));
    camera.lookAt(0, 0.98, 0);
    pair.forEach((p, t) => {
      p.root.position.x = (t ? 1 : -1) * Math.max(0.47, a * 0.56);
      p.root.rotation.y =
        (t ? -1 : 1) * (0.35 + Math.sin(now * 0.0008 + t) * 0.12);
      p.animate(dt, 0, "idle", 0);
    });
    v.render();
    raf = requestAnimationFrame(draw);
  }
  draw(0);
  return () => {
    cancelAnimationFrame(raf);
    v.dispose();
  };
}
function orb() {
  const geo = new T.IcosahedronGeometry(0.156, 3),
    color = [],
    pt = new T.Vector3(),
    axis = new T.Vector3();
  const edges = new T.IcosahedronGeometry(1, 0).getAttribute("position"),
    pts = geo.getAttribute("position");
  for (let i = 0; i < pts.count; i++) {
    pt.fromBufferAttribute(pts, i).normalize();
    let d = 0;
    for (let j = 0; j < edges.count; j += 1)
      d = Math.max(d, pt.dot(axis.fromBufferAttribute(edges, j)));
    color.push(
      ...(d > 0.96
        ? [0.01, 0.018, 0.03]
        : d > 0.948
          ? [0.54, 0.8, 0.05]
          : [1, 1, 1]),
    );
  }
  geo.setAttribute("color", new T.Float32BufferAttribute(color, 3));
  return new T.Mesh(
    geo,
    new T.MeshStandardMaterial({ vertexColors: true, emissive: 0x202020 }),
  );
}
// Reuse the previous state for live interpolation. Only archived frames
// require a new set of objects, and those stay frozen across substitutions.
export function capture(m: Match, reuse?: Frame): Frame {
  if (reuse) {
    Object.assign(reuse.ball, m.ball);
    reuse.phase = m.phase;
    for (let i = 0; i < m.players.length; i++)
      Object.assign(reuse.players[i], m.players[i]);
    return reuse;
  }
  return {
    ball: { ...m.ball },
    players: m.players.map((p) => ({ ...p })),
    phase: m.phase,
  };
}
export type Frame = {
  ball: Match["ball"];
  players: Match["players"];
  phase: Match["phase"];
};
export function field(el: HTMLElement, m: Match, two: boolean) {
  if (useCanvas()) return tactical(el, m, two);
  let v: ReturnType<typeof init>;
  try {
    v = init(el, true);
  } catch (e) {
    console.warn(e);
    noGPU = true;
    return tactical(el, m, two);
  }
  const { scene, camera, render, dispose, reduce } = v;
  const teams = m.config.teams;
  const update = addArena(
    scene,
    m.config.stadium,
    m.config.weather,
    prefs.quality === 0,
  );
  const players = m.players.map((p) => model(teams[p.team], p.i, p.team)),
    seeds = m.players.map((p) => p.bio.seed);
  const ref = athlete({
    shirt: "#ffe013",
    shorts: "#14131f",
    accent: "#262835",
    seed: 80,
    number: 0,
    name: "",
    keeper: false,
  });
  ref.root.position.set(-6, 0, -8);
  const ball = orb();
  ball.castShadow = true;
  const marks = [0xc4ff3c, 0x59d9ff].map((color) => {
    const mesh = new T.Mesh(
      new T.ConeGeometry(0.23, 0.36, 4),
      new T.MeshBasicMaterial({ color }),
    );
    mesh.rotation.z = Math.PI;
    scene.add(mesh);
    return mesh;
  });
  const recipient = new T.Mesh(
    new T.RingGeometry(0.69, 0.8, 32),
    new T.MeshBasicMaterial({
      color: 0xffffff,
      side: T.DoubleSide,
      depthWrite: false,
    }),
  );
  recipient.rotation.x = -Math.PI / 2;
  scene.add(recipient);
  const shadows = Array.from({ length: 24 }, (_, i) => {
    const s = new T.Mesh(
      new T.CircleGeometry(1, 14),
      new T.MeshBasicMaterial({
        color: 0x052112,
        transparent: true,
        opacity: i === 23 ? 0.52 : 0.31,
        depthWrite: false,
      }),
    );
    s.rotation.x = -Math.PI / 2;
    s.scale.set(i === 23 ? 0.17 : 0.49, i === 23 ? 0.11 : 0.26, 1);
    scene.add(s);
    return s;
  });
  scene.add(...players.map((p) => p.root), ref.root, ball);
  let intro =
    m.config.training || matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0
      : 1.55;
  let x = m.ball.x,
    z = m.ball.z,
    first = true;
  const toe = new T.Vector3();
  function draw(
    dt: number,
    f: Frame,
    clock: string,
    prior?: Frame,
    alpha = 1,
    replay = false,
    hint = -1,
    replayCam = 6,
    attackDir = m.dir(0),
  ) {
    const b = f.ball;
    for (const p of f.players) {
      const i = p.id;
      if (seeds[i] !== p.bio.seed) {
        const old = players[i].root;
        scene.remove(old);
        free(old);
        players[i] = model(teams[p.team], p.i, p.team, p.bio);
        scene.add(players[i].root);
        seeds[i] = p.bio.seed;
      }
      const a = players[i],
        last = prior?.players[i] ?? p;
      a.root.visible = shadows[i].visible = !p.red;
      if (p.red) continue;
      a.root.position.set(
        last.x + (p.x - last.x) * alpha,
        0,
        last.z + (p.z - last.z) * alpha,
      );
      a.root.rotation.y = p.angle;
      shadows[i].position.copy(a.root.position);
      shadows[i].position.y = 0.026;
      a.animate(dt, Math.hypot(p.vx, p.vz), p.action, p.progress);
    }
    marks.forEach((mark, t) => {
      mark.visible = (!t || two) && !replay;
      mark.position.copy(players[m.controlled[t]].root.position);
      mark.position.y = 2.28;
    });
    recipient.visible = hint >= 0 && !replay;
    if (recipient.visible) {
      recipient.position.copy(players[hint].root.position);
      recipient.position.y = 0.045;
      recipient.material.color.setHex(
        f.players[hint].team ? 0x54faff : 0xc2ff42,
      );
    }
    const r = ref.root,
      rx = r.position.x,
      rz = r.position.z;
    r.position.x += clamp(b.x * 0.67 - 7 - rx, -dt * 6, dt * 6);
    r.position.z += clamp(b.z * 0.6 - 9 - rz, -dt * 5, dt * 5);
    r.rotation.y = Math.atan2(b.x - rx, b.z - rz);
    ref.animate(
      dt,
      Math.hypot(rx - r.position.x, rz - r.position.z) / (dt || 1),
      "run",
      0,
    );
    shadows[22].position.set(rx, 0.025, rz);
    const before = prior?.ball ?? b;
    ball.position.set(
      before.x + (b.x - before.x) * alpha,
      before.y + (b.y - before.y) * alpha + 0.054,
      before.z + (b.z - before.z) * alpha,
    );
    ball.rotation.z -= dt * b.vx * 6;
    ball.rotation.x += dt * b.vz * 6;
    shadows[23].position.set(b.x, 0.03, b.z);
    const camId = replay ? replayCam : prefs.cam,
      goal = f.phase === "goal";
    const [height, dist] = [
      [19, 26],
      [28, 33],
      [14, 21],
      [14, 23],
      [21, 22],
      [10, 15],
      [11, 19],
    ][camId];
    const aspect = el.clientWidth / el.clientHeight;
    const zoom =
      (100 / prefs.zoom) * Math.max(1, Math.min(1.85, 1.45 / aspect));
    const focus = camId === 5 ? f.players[m.controlled[0]] : b;
    const s =
      first || replay || f.phase === "restart" ? 1 : 1 - Math.exp(-dt * 5.7);
    x += s * (clamp(focus.x + focus.vx * 0.19, -49, 49) - x);
    z += s * (clamp(focus.z + focus.vz * 0.14, -31, 31) - z);
    x = clamp(x, focus.x - 7, focus.x + 7);
    z = clamp(z, focus.z - 6, focus.z + 6);
    const behind = camId === 3 || camId === 5;
    const d = attackDir;
    const offset = camId === 6 ? -11 * d : 0;
    toe.set(
      behind ? x - d * dist * zoom : x * 0.91 + offset,
      height * zoom,
      behind ? z : z * 0.91 + dist * zoom,
    );
    if (goal && !replay) {
      const scorer = f.players[m.lastTouch];
      x = scorer.x;
      z = scorer.z;
      toe.set(x + d * 5, 2.4, z + 4);
    }
    if (intro > 0 && f.phase === "restart" && !replay) {
      intro = Math.max(0, intro - dt);
      const k = intro / 1.55;
      toe.lerp(new T.Vector3(-15, 3.8, 24), k * k * (3 - 2 * k));
    } else intro = 0;
    if (first || f.phase === "restart" || replay) camera.position.copy(toe);
    else camera.position.lerp(toe, 1 - Math.exp(-dt * 12));
    camera.lookAt(x, goal ? 1.12 : Math.max(0.25, b.y * 0.44), z);
    first = false;
    update(dt, m.score[0], m.score[1], clock);
    render();
  }
  return {
    tactical: false,
    draw,
    dispose,
    reduce,
    calls: () => renderer.info.render.calls,
  };
}

// Canvas reserve for machines without a WebGL2 context. The match engine and snapshots are shared.
let noGPU = false;
function useCanvas() {
  if (prefs.quality === 3 || noGPU) return true;
  if (!renderer) {
    const test = document.createElement("canvas").getContext("webgl2");
    noGPU = !test;
    test?.getExtension("WEBGL_lose_context")?.loseContext();
  }
  return noGPU;
}
function kitPreview(el: HTMLElement, clubs: Club[]) {
  el.innerHTML =
    '<div style="display:flex;align-items:center;height:85%">' +
    clubs
      .map((c) => {
        const [shirt, shorts, trim] = c.colors;
        return `<svg viewBox="0 0 160 185" width="50%" height="96%"><ellipse cx="80" cy="166" rx="50" ry="5" fill="#051322" opacity=".6"/><path d="M43 95h74l7 55-39 2-5-25-5 25-39-2Z" fill="${shorts}"/><path d="M59 16L26 27 9 60 32 71 42 54 40 104Q80 110 120 104L118 54 128 71 151 60 134 27 101 16Q80 37 59 16" fill="${shirt}" stroke="${trim}" stroke-width="2"/><path d="M44 48L42 103H118L114 46 106 94 52 96Z" fill="#0002"/><text x="80" y="48" font-size="9" text-anchor="middle" fill="${trim}">${c.squad[9].name}</text><text x="80" y="87" font-size="40" text-anchor="middle" fill="${trim}">${c.squad[9].number}</text></svg>`;
      })
      .join("") +
    "</div><small>Тактический вид · Canvas " +
    (noGPU ? " · WebGL 2 недоступен" : "") +
    "</small>";
  return () => {
    el.replaceChildren();
  };
}
function tactical(el: HTMLElement, m: Match, two: boolean) {
  const canvas = document.createElement("canvas"),
    c = canvas.getContext("2d")!;
  el.append(canvas);
  const pitch = document.createElement("canvas");
  pitch.width = 1920;
  pitch.height = 1280;
  const g = pitch.getContext("2d")!;
  g.translate(960, 640);
  g.scale(16, 16);
  g.fillStyle = "#153338";
  g.fillRect(-60, -40, 120, 80);
  const wet = m.config.weather === "rain";
  for (let i = 0; i < 20; i++) {
    g.fillStyle = (wet ? ["#226957", "#28765d"] : ["#2c8046", "#348c4e"])[
      i % 2
    ];
    g.fillRect(-52.5 + i * 5.25, -34, 5.25, 68);
  }
  g.strokeStyle = "#e3f5d4";
  g.lineWidth = 0.14;
  g.strokeRect(-52.5, -34, 105, 68);
  g.strokeRect(0, -34, 0, 68);
  function arc(x: number, z: number, r: number, a = 0, b = Math.PI * 2) {
    g.beginPath();
    g.arc(x, z, r, a, b);
    g.stroke();
  }
  arc(0, 0, 9.15);
  arc(0, 0, 0.19);
  for (const d of [1, -1]) {
    g.save();
    g.scale(d, 1);
    g.strokeRect(-52.5, -20.16, 16.5, 40.32);
    g.strokeRect(-52.5, -9.16, 5.5, 18.32);
    arc(-41.5, 0, 0.17);
    arc(-41.5, 0, 9.15, -0.925, 0.925);
    arc(-52.5, -34, 1, 0, Math.PI / 2);
    arc(-52.5, 34, 1, -Math.PI / 2, 0);
    g.fillStyle = "#ffffff33";
    g.fillRect(-54.5, -3.66, 2, 7.32);
    g.strokeRect(-54.5, -3.66, 2, 7.32);
    g.restore();
  }
  let x = m.ball.x,
    z = m.ball.z,
    time = 0;
  function draw(
    dt: number,
    f: Frame,
    _clock: string,
    prior?: Frame,
    alpha = 1,
    replay = false,
    hint = -1,
    replayCam = 6,
    attackDir = m.dir(0),
  ) {
    const w = el.clientWidth || 1,
      h = el.clientHeight || 1,
      r = Math.min(devicePixelRatio, 1.4, 1800 / w);
    if (
      canvas.width !== Math.round(w * r) ||
      canvas.height !== Math.round(h * r)
    ) {
      canvas.width = Math.round(w * r);
      canvas.height = Math.round(h * r);
    }
    const b = f.ball,
      along = replay ? replayCam === 3 : prefs.cam === 3 || prefs.cam === 5;
    const a = along ? (-attackDir * Math.PI) / 2 : 0;
    const scale =
      (Math.min(w / (along ? 44 : 62), h / (along ? 56 : 40)) * prefs.zoom) /
      100;
    const lag = f.phase === "restart" || replay ? 1 : 1 - Math.exp(-7 * dt);
    x += lag * (b.x + b.vx * 0.12 - x);
    z += lag * (b.z + b.vz * 0.12 - z);
    const rangeX = Math.max(0, 57 - (along ? h : w) / (2 * scale)),
      rangeZ = Math.max(0, 38 - (along ? w : h) / (2 * scale));
    const cx = clamp(x, -rangeX, rangeX),
      cz = clamp(z, -rangeZ, rangeZ);
    c.setTransform(r, 0, 0, r, 0, 0);
    c.fillStyle = "#112633";
    c.fillRect(0, 0, w, h);
    c.translate(w / 2, h / 2);
    c.scale(scale, scale);
    c.rotate(a);
    c.translate(-cx, -cz);
    c.drawImage(pitch, -60, -40, 120, 80);
    const circle = (u: number, v: number, rad: number, color: string) => {
      c.fillStyle = color;
      c.beginPath();
      c.arc(u, v, rad, 0, 7);
      c.fill();
    };
    time += dt;
    for (const p of f.players) {
      if (p.red) continue;
      const q = prior?.players[p.id] ?? p;
      c.save();
      c.translate(q.x + (p.x - q.x) * alpha, q.z + (p.z - q.z) * alpha);
      c.rotate(-a);
      if (hint === p.id) {
        c.strokeStyle = p.team ? "#39ecff" : "#c3ff40";
        c.lineWidth = 0.2;
        c.beginPath();
        c.arc(0, 0, 1.28, 0, 7);
        c.stroke();
      }
      const [shirt, shorts, trim] = p.i
        ? m.config.teams[p.team].colors
        : ["#ffd735", "#201900", "#fff"];
      const stride =
        Math.sin(time * 16 + p.id) *
        Math.min(0.37, Math.hypot(p.vx, p.vz) * 0.055);
      circle(0.1, 0.22, 0.91, "#00121a55");
      c.save();
      c.rotate(a - p.angle);
      for (const side of [-1, 1]) {
        circle(0.34 * side, 0.46 + side * stride, 0.25, shorts);
        circle(0.86 * side, -stride * side, 0.23, trim);
      }
      c.restore();
      circle(0, 0, 0.86, "#081622");
      circle(0, 0, 0.78, shirt);
      c.textAlign = "center";
      c.font = "bold .91px Arial";
      c.lineWidth = 0.13;
      c.strokeStyle = "#091625";
      c.strokeText(String(p.bio.number), 0, 0.31);
      c.fillStyle = "#fff";
      c.fillText(String(p.bio.number), 0, 0.31);
      if (!replay && m.controlled[p.team] === p.id && (!p.team || two)) {
        c.strokeStyle = c.fillStyle = p.team ? "#39ecff" : "#ccff25";
        c.beginPath();
        c.arc(0, 0, 1.1, 0, 7);
        c.stroke();
        c.beginPath();
        c.moveTo(-0.5, -2.1);
        c.lineTo(0.5, -2.1);
        c.lineTo(0, -1.34);
        c.fill();
      }
      c.restore();
    }
    const before = prior?.ball ?? b;
    c.translate(
      before.x + (b.x - before.x) * alpha,
      before.z + (b.z - before.z) * alpha,
    );
    c.rotate(-a);
    circle(0.08, 0.14, 0.42, "#00111d99");
    c.translate(0, -0.55 * (before.y + (b.y - before.y) * alpha));
    const size = 0.39 + Math.min(0.19, 0.035 * b.y);
    circle(0, 0, size + 0.08, "#102030");
    circle(0, 0, size, "white");
    circle(0, 0, size * 0.44, "#142234");
  }
  return {
    draw,
    dispose: () => canvas.remove(),
    reduce: () => {},
    tactical: true,
    calls: () => 0,
  };
}
