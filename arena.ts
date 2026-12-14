import * as T from "three";

type Sky = "day" | "sunset" | "night" | "rain";
type Point = [number, number, number];

function canvas(w: number, h: number) {
  const surface = document.createElement("canvas");
  surface.width = w;
  surface.height = h;
  return surface.getContext("2d")!;
}
function texture(ctx: CanvasRenderingContext2D) {
  const t = new T.CanvasTexture(ctx.canvas);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Bake the groundskeeper's work in metres, with different patches at four spatial scales.
function turf(random: () => number, sky: Sky, low: boolean, training: boolean) {
  const q = low ? 12 : 20,
    w = q * 128,
    h = q * 88,
    c = canvas(w, h);
  c.scale(q, q);
  c.translate(64, 44);
  const wet = sky === "rain";
  const tint = {
    day: ["#58a344", "#65ae4a"],
    rain: ["#347943", "#418649"],
    night: ["#338244", "#409345"],
    sunset: ["#619447", "#71a24a"],
  }[sky];
  c.fillStyle = tint[0];
  c.fillRect(-64, -44, 128, 88);
  let x = -52.5;
  for (let i = 0; i < 18; i++) {
    const d = i < 5 || i >= 13 ? 5.5 : 6.25;
    c.fillStyle = tint[i % 2];
    c.fillRect(x, -34, d + 0.02, 68);
    x += d;
  }
  c.fillStyle = "rgba(20,66,33,.06)";
  for (let z = -34; z < 33; z += 11.33) c.fillRect(-52.5, z, 105, 5.67);
  for (let i = 0; i < 1700; i++) {
    const s = random() < 0.5 ? 1 : -1;
    const x = s * (52.5 - 14 * random() ** 3),
      z = (random() - 0.5) * (random() * 22 + 6);
    c.fillStyle =
      random() < 0.4 ? "rgba(152,121,59,.18)" : "rgba(34,63,29,.12)";
    c.fillRect(x, z, 0.1 + random() * 0.42, 0.09 * random() + 0.055);
  }
  // Low-frequency soil variation and fine grass/direction noise.
  const img = c.getImageData(0, 0, w, h),
    data = img.data;
  const noise = Float32Array.from({ length: 65536 }, () => random() - 0.5);
  function sample(x: number, z: number) {
    const f = Math.floor(x),
      g = Math.floor(z),
      k = f + g * 171;
    const a = x - f,
      b = z - g;
    return (
      (1 - b) * ((1 - a) * noise[k & 65535] + a * noise[(k + 1) & 65535]) +
      b * ((1 - a) * noise[(k + 171) & 65535] + a * noise[(k + 172) & 65535])
    );
  }
  for (let z = 0, i = 0; z < h; z++) {
    const dz = (z / h - 0.5) * 88;
    const sheen = wet ? Math.max(0, 1 - Math.abs(dz + 21) * 0.05) * 12 : 0;
    for (let x = 0; x < w; x++, i += 4) {
      const dx = (x / w - 0.5) * 128;
      const n =
        (random() - 0.5) * 33 +
        sample(x / 3, z / 6) * 10 +
        sample(x / 22, z / 18) * 9 +
        sample(x / 96, z / 124) * 12;
      const v = 1 - 0.09 * ((dx / 58) ** 2 + (dz / 36) ** 2);
      data[i] = v * data[i] + n + sheen;
      data[i + 1] = v * data[i + 1] + n + sheen;
      data[i + 2] = v * data[i + 2] + n * 0.72 + sheen * 1.6;
    }
  }
  c.putImageData(img, 0, 0);
  c.strokeStyle = c.fillStyle = "#f9fff1";
  c.lineWidth = 0.135;
  c.strokeRect(-52.5, -34, 105, 68);
  function ring(x: number, z: number, r: number, a = 0, b = 2 * Math.PI) {
    c.beginPath();
    c.arc(x, z, r, a, b);
    c.stroke();
  }
  function spot(x: number) {
    c.beginPath();
    c.arc(x, 0, 0.14, 0, 2 * Math.PI);
    c.fill();
  }
  c.fillRect(-0.067, -34, 0.134, 68);
  ring(0, 0, 9.15);
  spot(0);
  for (const s of [-1, 1]) {
    c.save();
    c.scale(s, 1);
    c.strokeRect(-52.5, -20.16, 16.5, 40.32);
    c.strokeRect(-52.5, -9.16, 5.5, 18.32);
    spot(-41.5);
    let arc = Math.acos(5.5 / 9.15);
    ring(-41.5, 0, 9.15, -arc, arc);
    ring(-52.5, -34, 1, 0, Math.PI / 2);
    ring(-52.5, 34, 1, -Math.PI / 2, 0);
    c.lineWidth = 0.08;
    c.strokeRect(4, -38.5, 11, 3.2);
    c.restore();
  }
  // Daylight spilling through the open roof, diffuse occlusion on the run-off.
  let shade = c.createLinearGradient(0, -42, 0, -29);
  shade.addColorStop(0, "rgba(9,24,44,.52)");
  shade.addColorStop(0.8, "rgba(9,24,44,.07)");
  shade.addColorStop(1, "rgba(9,24,44,0)");
  c.fillStyle = shade;
  c.fillRect(-64, -44, 128, 15);
  if (!training && (sky === "sunset" || sky === "day")) {
    c.fillStyle = sky === "day" ? "#10213b52" : "#10213b60";
    c.beginPath();
    c.moveTo(-64, -44);
    c.lineTo(64, -44);
    c.lineTo(64, -34);
    c.lineTo(-64, sky === "day" ? -29 : -18);
    c.fill();
  }
  return texture(c);
}

class Batch {
  pos: number[] = [];
  col: number[] = [];
  uv: number[] = [];
  quad(
    a: Point,
    b: Point,
    c: Point,
    d: Point,
    color: string,
    u0 = 0,
    u1 = 1,
    v0 = 0,
    v1 = 1,
  ) {
    const t = new T.Color(color);
    this.pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let i = 0; i < 6; i++) this.col.push(t.r, t.g, t.b);
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
  }
  mesh(mat: T.Material) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(this.col, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(this.uv, 2));
    return new T.Mesh(g, mat);
  }
}

function supporters(random: () => number, accent: string) {
  const ctx = canvas(512, 512);
  const tones = ["#f8c393", "#804630", "#dc8753", "#f7a274", "#4c281e"];
  for (let i = 0; i < 64; i++) {
    ctx.save();
    ctx.translate((i % 8) * 64, Math.floor(i / 8) * 64);
    const skin = tones[Math.floor(random() * tones.length)];
    const kit = [
      accent,
      accent,
      "#899bc4",
      "#17203f",
      "#121828",
      "#faf5f2",
      "#faf5f2",
      "#30426b",
      "#191d28",
      "#d12c42",
    ][Math.floor(random() * 10)];
    const y = 16 + random() * 5;
    function oval(x: number, y: number, w: number, h: number, color: string) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(x, y, w, h, 0, 0, 2 * Math.PI);
      ctx.fill();
    }
    for (const s of [-1, 1]) {
      ctx.fillStyle = "#121721";
      ctx.fillRect(25 + 8 * s, 38, 12, 26);
      const cheer = random() < 0.26;
      ctx.strokeStyle = skin;
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(32 + 14 * s, 30);
      ctx.lineTo(32 + 21 * s, cheer ? 10 : 43);
      ctx.stroke();
    }
    oval(32, 32, 18, 14, kit);
    ctx.fillStyle = kit;
    ctx.fillRect(19, 31, 26, 17);
    ctx.fillStyle = "#0714275c";
    ctx.fillRect(19, 41, 26, 7);
    oval(32, y - 4, 9, 10, skin);
    oval(32, y - 10, 9, 5, random() < 0.86 ? "#1a1424" : "#ac702b");
    ctx.restore();
  }
  const tex = texture(ctx);
  tex.anisotropy = 1;
  return tex;
}

function banner(brand: string) {
  const c = canvas(2048, 128);
  c.fillStyle = "#0c1525";
  c.fillRect(0, 0, 2048, 128);
  c.fillStyle = brand;
  c.fillRect(1024, 0, 1024, 128);
  c.transform(1, 0, -0.17, 1, 0, 0);
  c.font = "900 96px Arial, sans-serif";
  c.textAlign = "center";
  for (let i = 0; i < 4; i++) {
    c.fillStyle = i >= 2 ? "#0c1525" : "#f4fcff";
    c.fillText(i % 2 ? "///   PLAY" : "VOLT 27", 266 + i * 512, 97);
  }
  const t = texture(c);
  t.wrapS = T.RepeatWrapping;
  return t;
}

export function addArena(
  scene: T.Scene,
  stadium: number,
  weather: Sky,
  low = false,
) {
  const training = stadium === 0;
  let seed = 683;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const night = weather === "night",
    rainy = weather === "rain",
    sunset = weather === "sunset";
  const sky = {
    night: 0x101b33,
    rain: 0x889daf,
    sunset: 0xffb387,
    day: 0xafd9f6,
  }[weather];
  scene.background = new T.Color(sky);
  scene.fog = new T.Fog(sky, rainy ? 26 : 64, rainy ? 234 : 375);
  scene.add(
    new T.HemisphereLight(
      night ? 0xe2edff : sunset ? 0xffefe0 : 0xffffff,
      0xacc7ad,
      rainy ? 2.45 : 1.9,
    ),
  );
  const sun = new T.DirectionalLight(
    sunset ? 0xffd0a6 : night ? 0xeff4ff : 0xfff9f1,
    rainy ? 1.15 : 2.1,
  );
  sun.position.set(-38, sunset ? 40 : 76, 37);
  sun.castShadow = !low;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {
    left: -68,
    right: 68,
    top: 60,
    bottom: -60,
    near: 1,
    far: 198,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.035;
  sun.shadow.bias = -0.00015;
  scene.add(sun);
  const surface = new T.Mesh(
    new T.PlaneGeometry(128, 88),
    new T.MeshLambertMaterial({ map: turf(rand, weather, low, training) }),
  );
  surface.rotation.x = -Math.PI / 2;
  surface.receiveShadow = true;
  scene.add(surface);
  const accent = ["#8deac9", "#fe5865", "#4ccdfa", "#f19a39", "#b298ff"][
    stadium
  ];
  const solid = new T.MeshBasicMaterial({
    side: T.DoubleSide,
    vertexColors: true,
  });
  const panels = new T.MeshBasicMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    map: banner(accent),
  });
  const fans = new T.MeshBasicMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    map: supporters(rand, accent),
    alphaTest: 0.32,
  });
  const time = { value: 0 };
  fans.onBeforeCompile = (shader) => {
    shader.uniforms.seconds = time;
    shader.vertexShader =
      "uniform float seconds;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
   #include <begin_vertex>
   float phase = seconds*3.0+floor(position.y*2.0)*.79+position.x*.45+position.z*.48;
   transformed.y += .035*sin(phase)+.095*pow(max(0.,sin(phase*.5)),5.);
   `,
      );
  };
  const score = canvas(768, 288),
    scoreMap = texture(score);
  const screen = new T.MeshBasicMaterial({
    map: scoreMap,
    vertexColors: true,
    side: T.DoubleSide,
  });
  const boards = new Batch();
  const rows = [4, 19, 29, 39, 48][stadium];
  const walls: T.Group[] = [];
  for (let side = 0; side < 4; side++) {
    const end = side % 2 === 1,
      extent = end ? 42 : 60;
    const b = new Batch(),
      ad = new Batch(),
      people = new Batch();
    const group = new T.Group();
    scene.add(group);
    walls.push(group);
    // Coordinates along a side, upwards and away from the grass.
    const point = (x: number, y: number, d: number): Point => {
      const r = (end ? 60 : 42) + d;
      if (side === 0) return [x, y, -r];
      if (side === 1) return [r, y, x];
      if (side === 2) return [-x, y, r];
      return [-r, y, -x];
    };
    function face(
      x: number,
      r: number,
      y: number,
      h: number,
      d: number,
      color: string,
      batch = b,
      repeat = 1,
    ) {
      batch.quad(
        point(x, y, d),
        point(r, y, d),
        point(r, h, d),
        point(x, h, d),
        color,
        0,
        repeat,
      );
    }
    function deck(y: number, d: number, e: number, color: string) {
      b.quad(
        point(-extent - d, y, d),
        point(extent + d, y, d),
        point(extent + e, y, e),
        point(-extent - e, y, e),
        color,
      );
    }
    const adDist = end ? -3.2 : side === 0 ? -1.35 : -4.7;
    face(
      -extent - adDist,
      extent + adDist,
      0,
      1.08,
      adDist,
      "#ffffff",
      ad,
      Math.round(extent / 8.5),
    );
    face(-extent - adDist, extent + adDist, 1.08, 1.16, adDist, "#30364a");
    deck(-0.03, 0, 90, "#252939");
    face(-extent, extent, 0, 1, 0, "#2d3747");
    let depth = 0,
      level = 1;
    for (let i = 0; i < rows; i++) {
      if (i === 14 || i === 30) {
        face(
          -extent - depth,
          extent + depth,
          level,
          level + 1.25,
          depth,
          "#d3d4ff",
          ad,
          9,
        );
        face(
          -extent - depth,
          extent + depth,
          level + 1.25,
          level + 3.1,
          depth,
          "#101521",
        );
        for (let p = 1 - extent - depth; p < extent + depth - 2; p += 3) {
          face(
            p,
            p + 2.7,
            level + 1.48,
            level + 2.94,
            depth - 0.08,
            rand() < 0.4 ? "#657487" : "#37455f",
          );
        }
        level += 3.1;
      }
      const step = 0.415 + i * 0.002,
        span = extent + depth;
      face(-span, span, level, level + step, depth, "#333b4e");
      level += step;
      deck(level, depth, depth + 0.76, i % 2 ? "#454e67" : "#344158");
      const bayWidth = span / (end ? 4 : 6);
      for (let j = 0; j < (2 * span) / bayWidth; j++) {
        const base = -span + j * bayWidth;
        face(base, base + 1, level - step, level, depth - 0.02, "#a8a699");
        const skip = side === 0 && i < 6;
        const per = Math.floor((bayWidth - 1) / (low ? 0.88 : 0.6));
        const w = (bayWidth - 1) / per;
        for (let k = 0; k < per; k++) {
          const sx = base + 1 + k * w;
          if (
            (skip && Math.abs(sx) < 2.6) ||
            rand() < (training ? 0.77 : 0.035)
          )
            continue;
          const tile = Math.floor(rand() * 64),
            u = (tile % 8) / 8,
            v = Math.floor(tile / 8) / 8;
          const x = sx + 0.035 * rand(),
            d = depth + 0.23 + rand() * 0.16,
            y = level + rand() * 0.12;
          const shade = i > 14 ? "#b9bcca" : "#ece9e7";
          people.quad(
            point(x, y, d),
            point(x + w, y, d),
            point(x + w, y + 1.46, d),
            point(x, y + 1.46, d),
            shade,
            u + 0.002,
            u + 0.123,
            v + 0.002,
            v + 0.123,
          );
        }
      }
      depth += 0.76;
    }
    const length = extent + depth;
    face(-length, length, level, level + 4, depth, "#151c2d");
    const roof = level + 4,
      edge = depth - (training ? 2 : Math.min(26, depth + 0.5));
    if (!training || side === 0) {
      deck(roof, edge, depth + 1, "#2e3645");
      face(
        -extent - edge,
        extent + edge,
        roof - 0.55,
        roof + 0.35,
        edge,
        "#727f8f",
      );
      for (let p = -extent - edge + 1; p < extent + edge - 1; p += 4) {
        b.quad(
          point(p, roof - 0.5, edge),
          point(p + 0.18, roof - 0.5, edge),
          point(p + 0.18, roof - 0.5, depth),
          point(p, roof - 0.5, depth),
          "#7a8698",
        );
        for (let j = 0; j < 6; j++) {
          const x = p + j * 0.48;
          face(
            x,
            x + 0.42,
            roof - 0.47,
            roof + 0.08,
            edge - 0.05,
            night || rainy ? "#fbffff" : "#e2edf6",
          );
        }
      }
    }
    if (end && !training) {
      face(-6, 6, level - 0.86, level + 3.8, depth - 3, "#ffffff", boards);
    }
    if (side === 0) {
      face(-2.8, 2.8, 0, 3.8, -0.25, "#4e5864");
      face(-2.4, 2.4, 0, 3.55, -0.26, "#10151f");
      for (const a of [-14, 5]) {
        face(a, a + 9, 0, 2.22, -2.16, "#202a44");
        b.quad(
          point(a, 2.22, -2.16),
          point(a + 9, 2.22, -2.16),
          point(a + 9, 2.14, -3.9),
          point(a, 2.14, -3.9),
          "#8092af",
        );
        face(a, a + 9, 1.98, 2.16, -3.91, accent);
        for (let i = 0; i < 11; i++)
          face(
            a + i * 0.8 + 0.1,
            a + i * 0.8 + 0.74,
            0.38,
            1.28,
            -2.78,
            accent,
          );
      }
    }
    group.add(b.mesh(solid), ad.mesh(panels), people.mesh(fans));
  }
  if (!training) scene.add(boards.mesh(screen));
  // Remove the stand between a high broadcast camera and the near touchline.
  const prev = scene.onBeforeRender;
  scene.onBeforeRender = function (renderer, sc, camera, ...args) {
    prev.call(this, renderer, sc, camera, ...args);
    const { x, z } = camera.position;
    walls[0].visible = z > -41;
    walls[2].visible = z < 41;
    walls[1].visible = x < 59;
    walls[3].visible = x > -59;
  };
  const posts = new Batch(),
    net: number[] = [];
  function pole(a: Point, b: Point, r: number, color = "#ffffff") {
    const A = new T.Vector3(...a),
      B = new T.Vector3(...b);
    const dir = B.clone().sub(A).normalize();
    const u = new T.Vector3(dir.y, -dir.x, 0);
    if (u.lengthSq() < 0.01) u.set(1, 0, 0);
    u.normalize().multiplyScalar(r);
    const v = dir.clone().cross(u);
    function point(o: T.Vector3, i: number): Point {
      const angle = (i * Math.PI) / 6;
      return o
        .clone()
        .addScaledVector(u, Math.cos(angle))
        .addScaledVector(v, Math.sin(angle))
        .toArray();
    }
    for (let i = 0; i < 12; i++)
      posts.quad(
        point(A, i),
        point(A, i + 1),
        point(B, i + 1),
        point(B, i),
        i < 6 ? color : "#dce3e6",
      );
  }
  for (const s of [-1, 1]) {
    const x = s * 52.5,
      t = x + 1.6 * s,
      f = x + 2.17 * s;
    pole([x, 2.5, -3.72], [x, 2.5, 3.72], 0.06);
    for (const z of [-3.72, 3.72]) {
      pole([x, 0, z], [x, 2.56, z], 0.06);
      pole([x, 0.02, z], [f, 0.02, z], 0.025);
      pole([t, 2.48, z], [f, 0, z], 0.015);
      const corner = 34 * Math.sign(z);
      pole([x, 0, corner], [x, 1.66, corner], 0.024, "#fff6a3");
      posts.quad(
        [x, 1.32, corner],
        [x + s * 0.47, 1.29, corner + 0.17],
        [x + s * 0.42, 1.62, corner + 0.17],
        [x, 1.65, corner],
        "#ff5531",
      );
      for (let n = 0; n <= 12; n++) {
        const a = x + ((t - x) * n) / 12,
          b = x + ((f - x) * n) / 12;
        net.push(b, 0, z, a, 2.48, z);
      }
    }
    for (let n = 0; n <= 17; n++) {
      const y = (2.48 * n) / 17,
        b = f + ((t - f) * n) / 17;
      net.push(
        b,
        y,
        -3.72,
        b,
        y,
        3.72,
        x,
        y,
        -3.72,
        b,
        y,
        -3.72,
        x,
        y,
        3.72,
        b,
        y,
        3.72,
      );
    }
    for (let n = 0; n <= 52; n++) {
      const z = (7.44 * n) / 52 - 3.72;
      net.push(f, 0, z, t, 2.48, z, t, 2.48, z, x, 2.48, z);
    }
    for (let n = 0; n <= 12; n++) {
      const b = x + ((t - x) * n) / 12;
      net.push(b, 2.48, -3.72, b, 2.48, 3.72);
    }
  }
  const frame = posts.mesh(solid);
  frame.castShadow = true;
  const meshNet = new T.BufferGeometry();
  meshNet.setAttribute("position", new T.Float32BufferAttribute(net, 3));
  scene.add(
    frame,
    new T.LineSegments(
      meshNet,
      new T.LineBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.37,
        depthWrite: false,
      }),
    ),
  );
  let drops: T.LineSegments | undefined;
  if (rainy) {
    const lines: number[] = [];
    for (let i = 0; i < (low ? 950 : 5600); i++) {
      const x = rand() * 126 - 63,
        y = rand() * 23,
        z = rand() * 82 - 41;
      lines.push(x, y, z, x + 0.054, y - 0.39, z + 0.015);
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(lines, 3));
    drops = new T.LineSegments(
      g,
      new T.LineBasicMaterial({
        color: 0xe9f5ff,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      }),
    );
    scene.add(drops);
  }
  let last = "";
  return (dt: number, home = 0, away = 0, clock = "00:00") => {
    time.value += dt;
    if (drops) {
      const attr = drops.geometry.getAttribute("position");
      for (let i = 0; i < attr.count; i += 2) {
        const y = attr.getY(i) - dt * 18,
          x = attr.getX(i) + dt * 2.5;
        if (y < 0 || x > 63) {
          const xx = rand() * 126 - 63;
          attr.setX(i, xx);
          attr.setX(i + 1, xx + 0.054);
          attr.setY(i, 23);
          attr.setY(i + 1, 22.61);
        } else {
          attr.setX(i, x);
          attr.setX(i + 1, x + 0.054);
          attr.setY(i, y);
          attr.setY(i + 1, y - 0.39);
        }
      }
      attr.needsUpdate = true;
    }
    const key = home + "/" + away + "/" + clock;
    if (!training && key !== last) {
      score.fillStyle = "#0c1525";
      score.fillRect(0, 0, 768, 288);
      score.fillStyle = "#ffffff";
      score.textAlign = "center";
      score.font = "bold 146px Arial";
      score.fillText(home + "  –  " + away, 384, 146);
      score.fillStyle = accent;
      score.font = "bold 72px Arial";
      score.fillText("VOLT 27     " + clock, 384, 240);
      last = key;
      scoreMap.needsUpdate = true;
    }
  };
}
