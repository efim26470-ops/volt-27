import * as T from "three";

type Kit = {
  shirt: string;
  shorts: string;
  accent: string;
  name: string;
  number: number;
  seed: number;
  keeper: boolean;
};
const { PI, sin, cos, min, max, abs, atan2, acos, hypot } = Math;
const sat = (x: number) => min(1, max(0, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const tint = (c: string, f: number) =>
  "#" + new T.Color(c).multiplyScalar(f).getHexString();
const contrast = (c: string) => {
  const a = new T.Color(c);
  return 0.21 * a.r + 0.72 * a.g + 0.07 * a.b > 0.4 ? "#101723" : "#ffffff";
};

// Cylindrical jersey UVs fill the upper 304 rows. The lower left maps the face.
// All unprinted vertices sample a white texel in the opposite corner.
function printKit(k: Kit, skin: string, hair: string, beard: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#fff";
  c.fillRect(0, 0, 512, 512);
  c.fillStyle = k.shirt;
  c.fillRect(0, 0, 512, 306);
  c.fillStyle = k.accent;
  // Angled panels and fine fabric pinstripes
  for (const x of [0, 256, 512]) {
    c.beginPath();
    c.moveTo(x - 54, 0);
    c.lineTo(x + 54, 0);
    c.lineTo(x + 16, 164);
    c.lineTo(x + 4, 304);
    c.lineTo(x - 4, 304);
    c.lineTo(x - 16, 164);
    c.fill();
  }
  c.globalAlpha = 0.08;
  for (let x = 10; x < 512; x += 12) c.fillRect(x, 0, 3, 304);
  c.globalAlpha = 1;
  const ink = contrast(k.shirt);
  function write(s: string, x: number, y: number, n: number, w: number) {
    c.fillStyle = ink;
    c.textAlign = "center";
    c.font = "900 " + n + "px Arial,sans-serif";
    c.fillText(s, x, y, w);
  }
  const last = k.name.trim().split(/\s+/).pop() || "";
  write(last.toUpperCase(), 384, 92, 25, 129);
  write(String(k.number), 384, 221, 146, 116);
  write("V O L T", 128, 163, 31, 126);
  write(String(k.number), 96, 96, 23, 27);
  // Original chevron crest
  c.fillStyle = ink;
  c.beginPath();
  c.moveTo(145, 76);
  c.lineTo(175, 76);
  c.lineTo(173, 96);
  c.lineTo(160, 105);
  c.lineTo(147, 96);
  c.fill();
  c.fillStyle = k.shirt;
  c.beginPath();
  c.moveTo(150, 80);
  c.lineTo(170, 80);
  c.lineTo(160, 97);
  c.fill();
  // Eye sockets, lashes, mouth, jaw
  c.fillStyle = skin;
  c.fillRect(0, 308, 352, 204);
  const ellipse = (
    x: number,
    y: number,
    a: number,
    b: number,
    color: string,
  ) => {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, a, b, 0, 0, 2 * PI);
    c.fill();
  };
  if (beard) {
    c.globalAlpha = 0.83;
    c.fillStyle = hair;
    c.beginPath();
    c.moveTo(55, 386);
    c.lineTo(101, 454);
    c.lineTo(128, 449);
    c.lineTo(155, 454);
    c.lineTo(201, 386);
    c.lineTo(201, 512);
    c.lineTo(55, 512);
    c.fill();
    c.globalAlpha = 1;
    ellipse(128, 465, 17, 10, skin);
  }
  for (const s of [-1, 1]) {
    const x = 128 + s * 14;
    ellipse(x, 408, 13, 9, tint(skin, 0.62));
    ellipse(x, 410, 7.8, 3.8, "#efe3db");
    ellipse(x, 410, 3.7, 4.2, "#432d1b");
    ellipse(x, 410, 2.1, 2.6, "#110e0e");
    ellipse(x + 1, 409, 1, 0.9, "#fff");
    c.strokeStyle = tint(hair, 0.66);
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(x - 8 * s, 401);
    c.lineTo(x + 6 * s, 397);
    c.lineTo(x + 11 * s, 400);
    c.stroke();
    ellipse(128 + s * 4, 442, 1.8, 1.4, tint(skin, 0.38));
  }
  ellipse(128, 462, 11, 4, tint(skin, 0.54));
  ellipse(128, 461, 12, 1.3, tint(skin, 0.25));
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// Rings from bottom to top: height, half-width, depth, forward offset,
// lateral offset, parent bone weight. Coordinates are in bind-pose metres.
type Row = [number, number, number, number?, number?, number?];
export function athlete(k: Kit) {
  let seed = (k.seed * 173 + 7963) >>> 0;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const pick = (a: string[]) => a[Math.floor(rand() * a.length)];
  const skin = pick([
    "#9f5331",
    "#d18b5c",
    "#663821",
    "#c67d51",
    "#f0b389",
    "#904d31",
    "#efad82",
    "#b97548",
  ]);
  const hair = pick([
    "#32251e",
    "#180f11",
    "#1d1617",
    "#57331f",
    "#151518",
    "#af7846",
  ]);
  const shoe = pick([
    "#ff6022",
    "#daf744",
    "#1a2030",
    "#faf7eb",
    "#12d9e8",
    "#f63863",
  ]);
  const { shirt, shorts, accent, keeper } = k;
  const bootTrim = contrast(shoe);
  const style = Math.floor(rand() * 5);
  const root = new T.Group();
  root.scale.set(0.96 + rand() * 0.1, 0.95 + rand() * 0.08, 1);
  const bones: T.Bone[] = [];
  const offsets: number[][] = [];
  function bone(name: string, parent: number, x: number, y: number, z = 0) {
    const b = new T.Bone();
    b.name = name;
    offsets.push([x, y, z]);
    const p = offsets[parent] ?? [0, 0, 0];
    b.position.set(x - p[0], y - p[1], z - p[2]);
    if (parent >= 0) bones[parent].add(b);
    return bones.push(b) - 1;
  }
  const hip = bone("pelvis", -1, 0, 0.96);
  const chest = bone("spine", hip, 0, 1.05);
  const skull = bone("head", chest, 0, 1.577, 0.01);
  const pos: number[] = [],
    colors: number[] = [],
    uv: number[] = [],
    ids: number[] = [],
    weights: number[] = [],
    tris: number[] = [];
  function loft(
    j: number,
    color: string,
    rows: Row[],
    n = 10,
    print = "",
    parent = 0,
  ) {
    const base = pos.length / 3,
      col = new T.Color(color);
    for (let r = 0; r < rows.length; r++) {
      const [y, rx, rz, z = 0, x = 0, w = 0] = rows[r];
      for (let i = 0; i <= n; i++) {
        const u = i / n,
          a = PI * (2 * u - 0.5);
        let yy = y,
          zz = z + cos(a) * rz;
        if (print === "hair")
          yy +=
            0.055 * cos(a) * (1 - r / (rows.length - 1)) + 0.005 * sin(4 * a);
        if (print === "shirt") zz += 0.003 * sin(5 * a + 2 * y) * cos(a);
        pos.push(x + rx * sin(a), yy, zz);
        colors.push(col.r, col.g, col.b);
        ids.push(j, parent, 0, 0);
        weights.push(1 - w, w, 0, 0);
        if (print === "shirt") uv.push(u, 1 - (1.524 - y) * 1.02);
        else if (print === "face")
          uv.push(u < 0.5 ? u : 0.5 + (u - 0.5) * 0.3, (y - 1.566) * 1.65);
        else uv.push(0.83, 0.19);
        if (i < n && r + 1 < rows.length) {
          const l = base + r * (n + 1) + i;
          tris.push(l, l + 1, l + n + 1, l + 1, l + n + 2, l + n + 1);
        }
      }
    }
  }
  function oval(
    j: number,
    color: string,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    n = 7,
  ) {
    const rows: Row[] = [];
    for (let i = 0; i <= 5; i++) {
      const a = (PI * i) / 5;
      rows.push([y - ry * cos(a), rx * sin(a), rz * sin(a), z, x]);
    }
    loft(j, color, rows, n);
  }
  loft(
    hip,
    shorts,
    [
      [0.876, 0.05, 0.062],
      [0.923, 0.161, 0.12, -0.009],
      [0.991, 0.163, 0.118, -0.012],
      [1.046, 0.151, 0.108],
      [1.06, 0, 0],
    ],
    14,
  );
  loft(
    chest,
    "#ffffff",
    [
      [0.962, 0.144, 0.123, 0, 0, 0.85],
      [0.984, 0.177, 0.14, -0.003, 0, 0.72],
      [1.01, 0.167, 0.123, 0, 0, 0.55],
      [1.039, 0.176, 0.129, 0, 0, 0.38],
      [1.068, 0.16, 0.121, 0, 0, 0.25],
      [1.092, 0.166, 0.117, 0, 0, 0.15],
      [1.181, 0.153, 0.113],
      [1.282, 0.176, 0.13, 0.006],
      [1.358, 0.202, 0.144, 0.009],
      [1.421, 0.215, 0.132, 0.007],
      [1.478, 0.217, 0.108],
      [1.506, 0.127, 0.089],
      [1.521, 0.062, 0.06],
    ],
    20,
    "shirt",
    hip,
  );
  loft(
    chest,
    skin,
    [
      [1.506, 0.088, 0.083],
      [1.555, 0.066, 0.071, 0.006],
      [1.618, 0.068, 0.07, 0.009],
      [1.66, 0.063, 0.061, 0.012],
    ],
    12,
  );
  loft(
    chest,
    accent,
    [
      [1.504, 0.114, 0.103],
      [1.515, 0.113, 0.1],
      [1.531, 0.079, 0.077],
    ],
    16,
  );
  const width = 0.086 + rand() * 0.009;
  loft(
    skull,
    "#ffffff",
    [
      [1.568, 0, 0, 0.06],
      [1.578, 0.044, 0.058, 0.048],
      [1.61, 0.069, 0.081, 0.028],
      [1.658, 0.082, 0.099, 0.016],
      [1.693, width, 0.106, 0.009],
      [1.724, width, 0.109, 0.005],
      [1.763, 0.085, 0.097, 0.003],
      [1.796, 0.059, 0.069, 0.002],
      [1.807, 0, 0, 0],
    ],
    20,
    "face",
  );
  loft(
    skull,
    skin,
    [
      [1.642, 0.012, 0.008, 0.113],
      [1.651, 0.019, 0.018, 0.116],
      [1.665, 0.012, 0.015, 0.118],
      [1.7, 0.009, 0.007, 0.111],
    ],
    8,
  );
  for (const s of [-1, 1])
    oval(skull, skin, s * width, 1.67, 0.008, 0.013, 0.028, 0.017);
  const h = [0, 0.012, 0.027, 0.02, 0.005][style];
  loft(
    skull,
    hair,
    [
      [1.686, 0.093, 0.112, 0.006],
      [1.698, 0.097, 0.118, 0.004],
      [1.72, 0.099 + h * 0.23, 0.121, 0.005],
      [1.774 + h * 0.8, 0.088, 0.106, 0.003, h * 0.62],
      [1.807 + h, 0.057, 0.075, 0.002, h * 0.68],
      [1.82 + h, 0, 0, 0.009],
    ],
    18,
    "hair",
  );
  if (style === 3) oval(skull, hair, 0, 1.788, -0.096, 0.055, 0.05, 0.051, 10);
  if (style === 2)
    for (let i = 0; i < 11; i++)
      oval(
        skull,
        hair,
        0.071 * sin(i * 2.4),
        1.785 + rand() * 0.02,
        0.086 * cos(i * 2.4),
        0.036,
        0.034,
        0.036,
      );
  const sides = [-1, 1].map((s) => {
    const x = 0.091 * s,
      a = 0.214 * s;
    const arm = bone("shoulder" + s, chest, a, 1.426);
    const elbow = bone("elbow" + s, arm, a, 1.13);
    const leg = bone("thigh" + s, hip, x, 0.96);
    const knee = bone("shin" + s, leg, x, 0.525);
    const foot = bone("ankle" + s, knee, x, 0.09);
    loft(arm, keeper ? shirt : skin, [
      [1.087, 0.038, 0.038, -0.007, a],
      [1.133, 0.045, 0.045, -0.008, a],
      [1.18, 0.047, 0.05, 0, a],
      [1.255, 0.056, 0.064, 0.005, a],
      [1.34, 0.054, 0.056, 0, a],
    ]);
    loft(
      arm,
      shirt,
      [
        [1.252, 0.068, 0.071, 0, a],
        [1.268, 0.065, 0.076, 0, a],
        [1.331, 0.072, 0.089, 0, a],
        [1.406, 0.078, 0.099, 0, a],
        [1.458, 0.06, 0.085, 0, a],
        [1.485, 0.026, 0.057, 0, a * 0.97],
        [1.492, 0, 0, 0, a * 0.92],
      ],
      12,
    );
    loft(arm, accent, [
      [1.25, 0.069, 0.076, 0, a],
      [1.271, 0.069, 0.079, 0, a],
    ]);
    loft(
      elbow,
      keeper ? shirt : skin,
      [
        [0.854, 0.028, 0.031, 0, a],
        [0.909, 0.029, 0.03, 0, a],
        [1.039, 0.046, 0.048, 0, a],
        [1.092, 0.046, 0.047, 0, a, 0.13],
        [1.134, 0.043, 0.045, -0.005, a, 0.7],
        [1.167, 0.036, 0.038, 0, a, 1],
      ],
      10,
      "",
      arm,
    );
    if (keeper || s === 1)
      loft(elbow, "#f3f5ff", [
        [0.837, 0.037, 0.036, 0, a],
        [keeper ? 0.912 : 0.878, 0.036, 0.038, 0, a],
      ]);
    const palm = keeper ? "#eff4eb" : skin;
    loft(elbow, palm, [
      [0.71, 0, 0, 0.016, a],
      [0.727, 0.021, 0.03, 0.008, a],
      [0.793, keeper ? 0.04 : 0.029, keeper ? 0.056 : 0.045, 0, a],
      [0.84, 0.026, 0.039, 0, a],
      [0.864, 0.029, 0.032, 0, a],
    ]);
    oval(elbow, palm, a - s * 0.018, 0.804, 0.036, 0.018, 0.042, 0.016);
    if (keeper)
      oval(elbow, accent, a + s * 0.026, 0.79, 0, 0.018, 0.061, 0.046);
    loft(
      leg,
      skin,
      [
        [0.475, 0.045, 0.04, 0, x],
        [0.519, 0.055, 0.059, 0.01, x],
        [0.56, 0.058, 0.056, 0.003, x],
        [0.611, 0.069, 0.07, -0.005, x],
        [0.685, 0.082, 0.091, -0.008, x],
        [0.767, 0.087, 0.1, -0.005, x],
      ],
      12,
    );
    loft(
      leg,
      shorts,
      [
        [0.684, 0.072, 0.082, 0, x],
        [0.688, 0.092, 0.111, -0.003, x],
        [0.752, 0.089, 0.109, -0.006, x],
        [0.872, 0.093, 0.118, -0.009, x, 0.16],
        [0.944, 0.086, 0.117, -0.009, x, 0.58],
        [0.99, 0.069, 0.094, 0, x, 1],
      ],
      12,
      "",
      hip,
    );
    loft(
      leg,
      accent,
      [
        [0.689, 0.093, 0.113, -0.003, x],
        [0.702, 0.093, 0.113, -0.003, x],
      ],
      12,
    );
    loft(
      knee,
      skin,
      [
        [0.4, 0.046, 0.048, 0, x],
        [0.484, 0.052, 0.054, 0.002, x, 0.11],
        [0.529, 0.054, 0.056, 0.008, x, 0.55],
        [0.578, 0.05, 0.043, 0, x, 1],
      ],
      10,
      "",
      leg,
    );
    loft(
      knee,
      shirt,
      [
        [0.066, 0.037, 0.043, 0, x],
        [0.122, 0.034, 0.04, 0, x],
        [0.165, 0.038, 0.043, 0, x],
        [0.196, 0.036, 0.04, 0, x],
        [0.299, 0.047, 0.06, -0.015, x],
        [0.378, 0.058, 0.062, -0.015, x],
        [0.458, 0.052, 0.057, -0.004, x],
        [0.465, 0.049, 0.048, 0, x],
      ],
      10,
    );
    loft(knee, accent, [
      [0.428, 0.056, 0.061, -0.008, x],
      [0.451, 0.055, 0.06, -0.005, x],
    ]);
    loft(
      foot,
      shoe,
      [
        [0.014, 0.045, 0.125, 0.061, x],
        [0.021, 0.052, 0.134, 0.061, x],
        [0.051, 0.053, 0.133, 0.061, x],
        [0.063, 0.05, 0.125, 0.056, x],
        [0.086, 0.045, 0.083, 0.016, x],
        [0.106, 0.039, 0.049, 0, x],
        [0.109, 0.032, 0.037, 0, x],
      ],
      12,
    );
    loft(
      foot,
      bootTrim,
      [
        [0.008, 0.044, 0.124, 0.061, x],
        [0.022, 0.052, 0.135, 0.061, x],
      ],
      12,
    );
    for (let j = 0; j < 3; j++)
      oval(
        foot,
        bootTrim,
        x,
        0.092 - j * 0.007,
        0.071 + j * 0.022,
        0.029,
        0.004,
        0.005,
        5,
      );
    return {
      s,
      arm: bones[arm],
      elbow: bones[elbow],
      leg: bones[leg],
      knee: bones[knee],
      foot: bones[foot],
    };
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geo.setAttribute("skinIndex", new T.Uint16BufferAttribute(ids, 4));
  geo.setAttribute("skinWeight", new T.Float32BufferAttribute(weights, 4));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(tris);
  geo.computeVertexNormals();
  const model = new T.SkinnedMesh(
    geo,
    new T.MeshStandardMaterial({
      map: printKit(k, skin, hair, rand() > 0.54),
      roughness: 0.8,
      vertexColors: true,
    }),
  );
  model.add(bones[hip]);
  model.bind(new T.Skeleton(bones));
  model.boundingSphere = new T.Sphere(new T.Vector3(0, 0.96, 0), 1.71);
  model.castShadow = true;
  model.receiveShadow = true;
  root.add(model);
  // Analytic two-link leg IK. During support the shoe travels backwards at
  // ground speed. During recovery the heel rises and swings past the hip.
  let phase = rand(),
    clock = phase * 4,
    motion = 0;
  const kickSide = rand() > 0.76 ? 1 : -1;
  const pelvis = bones[hip],
    torso = bones[chest],
    head = bones[skull];
  function animate(
    dt: number,
    speed: number,
    action: string,
    progress: number,
  ) {
    const t = sat(progress);
    const v = min(abs(speed), 10) / root.scale.y;
    motion = mix(motion, sat(v * 1.6), 1 - Math.exp(-20 * dt));
    clock += dt;
    const stride = 1.14 + 0.31 * v;
    phase = (phase + (dt * v) / stride) % 1;
    const run = sat(v / 7),
      idle = 1 - motion,
      ratio = 0.57 - 0.32 * run;
    const wave = sin(2 * PI * phase),
      breath = sin(clock * 2.7) * idle;
    const load = (phase % 0.5) / ratio;
    const dz = load <= 1 ? (load - 0.5) * ratio * stride : 0;
    const lift = load <= 1 ? 0 : sin((PI * (load - 1)) / (0.5 / ratio - 1));
    const base = mix(
      0.949 + 0.005 * breath - (keeper ? 0.079 : 0),
      0.09 + Math.sqrt(max(0.3, 0.859 ** 2 - dz * dz)) + 0.056 * lift,
      motion,
    );
    const pulse = sin(PI * t),
      hold = sat(pulse * 1.75);
    const kick = action === "kick" ? pulse : 0;
    const slide = action === "slide" ? hold : 0;
    const dive = action === "dive" ? hold : 0;
    const fall = action === "fall" ? hold : 0;
    const jump = action === "jump" ? pulse : 0;
    const cheer = action === "celebrate" ? hold : 0;
    const tackle = action === "tackle" ? pulse : 0;
    const prone = dive + fall + slide;
    const effort = kick + tackle;
    pelvis.position.y =
      base * (1 - prone) + 0.239 * prone + 0.43 * jump - 0.057 * effort;
    pelvis.rotation.set(
      1.47 * dive + 1.49 * fall - 0.56 * slide,
      0.102 * wave * motion - 0.3 * kick * kickSide,
      0.035 * wave * motion - 0.18 * effort * kickSide,
    );
    torso.rotation.set(
      0.052 +
        0.19 * run +
        0.009 * breath +
        (keeper ? 0.16 * idle : 0) -
        0.16 * cheer -
        0.2 * dive +
        0.18 * tackle,
      -0.24 * wave * motion + 0.47 * kick * kickSide,
      0.022 * breath,
    );
    head.rotation.set(
      -0.04 - 0.166 * run - 0.17 * fall - 0.26 * dive + 0.35 * slide,
      0.19 * wave * motion + 0.21 * idle * sin(1.5 * clock),
      0.017 * breath,
    );
    for (const { s, leg, knee, foot, arm, elbow } of sides) {
      const f = (phase + (s > 0 ? 0.5 : 0)) % 1;
      const recovery = sat((f - ratio) / (1 - ratio));
      const swing = sin(PI * recovery);
      const z =
        f < ratio
          ? (0.5 * ratio - f) * stride
          : -(0.5 * ratio * stride) * cos(PI * recovery) -
            0.18 * sin(2 * PI * recovery) * run;
      const footZ = 0.076 * s * idle + z * motion;
      const footY =
        0.09 + motion * swing * (0.071 + 0.345 * run * (1.55 - recovery));
      const dy = base - footY;
      const flex = 2 * acos(sat(hypot(footZ, dy) / 0.87));
      const angle = atan2(footZ, dy);
      let thigh = -angle - flex * 0.5,
        shin = flex,
        ankle = -thigh - shin + 0.59 * swing * run;
      if (s === kickSide) {
        const extension = sin(PI * t - 1.09);
        thigh = mix(thigh, -1.31 * extension, kick);
        shin = mix(shin, 1.3 * sat(1 - 2 * t) + 0.07, kick);
        ankle = mix(ankle, 0.32, kick);
        thigh = mix(thigh, -1.07, tackle);
        shin *= 1 - tackle;
      }
      thigh = mix(thigh, -1.05 - 0.17 * s, slide);
      shin = mix(shin, 0.13, slide);
      thigh = mix(thigh, -0.08 * (s + 1), dive + fall);
      shin = mix(shin, 0.23 - 0.1 * s, dive + fall);
      thigh -= jump * (0.49 + s * 0.51);
      shin += 0.6 * jump;
      leg.rotation.set(
        thigh,
        0.095 * s,
        s * (0.064 + 0.073 * idle + 0.24 * slide),
      );
      knee.rotation.x = shin;
      foot.rotation.set(ankle * (1 - prone) + 0.28 * prone, 0, -s * 0.09);
      const armWave = s * cos(2 * PI * (phase - 0.022)) * motion;
      arm.rotation.set(
        0.119 +
          0.45 * run +
          0.79 * armWave +
          0.13 * idle * Number(keeper) -
          1.36 * dive -
          0.66 * fall -
          0.5 * jump +
          0.2 * slide,
        -s * 0.069,
        s *
          (0.155 +
            0.04 * breath +
            0.061 * run +
            0.5 * effort +
            2.35 * cheer +
            1.01 * jump +
            0.21 * fall +
            0.35 * slide +
            0.45 * Number(keeper) * idle +
            0.41 * dive),
      );
      elbow.rotation.x =
        -0.26 -
        1.05 * run +
        0.21 * armWave -
        0.45 * effort +
        0.15 * cheer -
        0.24 * Number(keeper) * idle;
    }
  }
  animate(0, 0, "idle", 0);
  return { root, animate };
}
