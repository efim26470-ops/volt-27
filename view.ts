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
function model(team: Club, i: number, t: number) {
  const p = team.squad[i],
    [shirt, shorts, accent] = i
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
  const v = init(el),
    { scene, camera } = v;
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
export function capture(m: Match) {
  return {
    ball: { ...m.ball },
    players: m.players.map((p) => ({ ...p })),
    phase: m.phase,
  };
}
export type Frame = ReturnType<typeof capture>;
export function field(el: HTMLElement, m: Match, two: boolean) {
  const { scene, camera, render, dispose, reduce } = init(el, true);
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
  ) {
    const b = f.ball;
    for (const p of f.players) {
      const i = p.id;
      if (seeds[i] !== p.bio.seed) {
        const old = players[i].root;
        scene.remove(old);
        free(old);
        players[i] = model(teams[p.team], p.i, p.team);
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
      b.y + 0.054,
      before.z + (b.z - before.z) * alpha,
    );
    ball.rotation.z -= dt * b.vx * 6;
    ball.rotation.x += dt * b.vz * 6;
    shadows[23].position.set(b.x, 0.03, b.z);
    const camId = replay ? 6 : prefs.cam,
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
    const s = first || f.phase === "restart" ? 1 : 1 - Math.exp(-dt * 5.7);
    x += s * (clamp(focus.x + focus.vx * 0.19, -49, 49) - x);
    z += s * (clamp(focus.z + focus.vz * 0.14, -31, 31) - z);
    x = clamp(x, focus.x - 7, focus.x + 7);
    z = clamp(z, focus.z - 6, focus.z + 6);
    const behind = camId === 3 || camId === 5;
    const d = m.dir(0);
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
  return { draw, dispose, reduce, calls: () => renderer.info.render.calls };
}
