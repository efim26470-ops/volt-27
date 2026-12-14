import type { Ball } from "./types";

export const DT = 1 / 60;
export const PITCH = {
  length: 105,
  width: 68,
  goal: 7.32,
  bar: 2.44,
  postRadius: 0.06,
} as const;
export const BALL = {
  radius: 0.11,
  mass: 0.43,
  gravity: 9.81,
  air: 0.0037,
  magnus: 0.0024,
  rolling: 2.65,
  bounce: 0.59,
} as const;
const R = BALL.radius,
  frameR = PITCH.postRadius + R;
export const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(v, hi));
export type Boundary = "goal" | "end" | "side";
export function line(b: Ball): Boundary | undefined {
  if (Math.abs(b.x) > 52.5 + R)
    return Math.abs(b.z) + R < 3.66 && b.y + R < 2.44 ? "goal" : "end";
  if (Math.abs(b.z) > 34 + R) return "side";
}

// Resolve a sphere against the rounded goal frame in the two axes perpendicular to the pipe.
function pipe(b: Ball, x: number, axis: "y" | "z", a: number) {
  const v = axis === "y" ? "vy" : "vz";
  const dx = b.x - x,
    da = b[axis] - a;
  const d2 = dx * dx + da * da;
  if (d2 >= frameR * frameR) return;
  const d = Math.sqrt(d2) || 1e-8,
    nx = dx / d,
    na = da / d;
  const vn = b.vx * nx + b[v] * na;
  b.x += nx * (frameR - d);
  b[axis] += na * (frameR - d);
  if (vn < 0) {
    b.vx -= 1.73 * vn * nx;
    b[v] -= 1.73 * vn * na;
    b.spin *= 0.66;
  }
}

// Subdivide by travel distance (including high-speed shots) rather than render frame rate.
// The callback checks player contacts on each segment and may end a play immediately.
export function flight(
  b: Ball,
  rain: boolean,
  contact?: () => boolean,
  inNet = false,
): Boundary | undefined {
  const subdivisions = Math.max(
    1,
    Math.ceil((Math.hypot(b.vx, b.vy, b.vz) * DT) / (R * 0.68)),
  );
  const h = DT / subdivisions;
  for (let i = 0; i < subdivisions; i++) {
    const speed = Math.hypot(b.vx, b.vy, b.vz);
    const drag = BALL.air * speed,
      curve = BALL.magnus * b.spin;
    const ax = -drag * b.vx - curve * b.vz,
      az = -drag * b.vz + curve * b.vx;
    b.vx += h * ax;
    b.vz += h * az;
    b.vy -= h * (BALL.gravity + drag * b.vy);
    b.spin *= 1 - h * (b.y > R + 0.002 ? 0.53 : 3.2);
    b.x += b.vx * h;
    b.z += b.vz * h;
    b.y += b.vy * h;
    if (b.y <= R) {
      b.y = R;
      if (b.vy < -0.95) {
        b.vy *= -BALL.bounce * (rain ? 0.8 : 1);
        b.vx *= rain ? 0.94 : 0.87;
        b.vz *= rain ? 0.94 : 0.87;
      } else {
        b.vy = 0;
        const loss = BALL.rolling * h * (rain ? 0.78 : 1);
        const friction = Math.max(
          0,
          1 - loss / (Math.hypot(b.vx, b.vz) || 0.001),
        );
        b.vx *= friction;
        b.vz *= friction;
      }
    }
    if (inNet) {
      // Net absorbs almost all of the normal impulse, then releases the ball.
      if (Math.abs(b.x) > 54.26) {
        b.x = 54.26 * Math.sign(b.x);
        b.vx *= -0.19;
        b.vz *= 0.3;
        b.vy *= 0.35;
      }
      if (Math.abs(b.z) > 3.54) {
        b.z = 3.54 * Math.sign(b.z);
        b.vz *= -0.2;
        b.vx *= 0.5;
      }
      if (b.y > 2.33) {
        b.y = 2.33;
        b.vy *= -0.2;
      }
      continue;
    }
    if (Math.abs(Math.abs(b.x) - 52.5) < frameR) {
      const gx = 52.5 * Math.sign(b.x);
      if (b.y < 2.44) pipe(b, gx, "z", 3.66 * Math.sign(b.z || 1));
      if (Math.abs(b.z) < 3.72) pipe(b, gx, "y", 2.44);
    }
    const boundary = line(b);
    if (boundary) return boundary;
    if (contact?.()) return;
  }
}
