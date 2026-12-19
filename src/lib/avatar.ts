// Belajar avatar (PRD F9): plays back recorded landmarks as a drawn figure. Pure TypeScript, no React.
// Clips come from public/learn/signs.json, built by training/make_learn_avatar.py.
// Units: shoulder width = 1, origin = middle of the shoulders, y down, viewer faces the signer
// (the signer's right hand is on the left of the picture).

import type { Point3 } from '../types';

export type SignClip = {
  source: 'mendeley' | 'wl-bisindo';
  /** Per frame: nose, shoulders, elbows, wrists (left before right) as x,y integers. */
  body: number[][];
  /** Left and right hand, per frame 21 × x,y,z integers; null = hand not used in this sign. */
  hands: [number[][] | null, number[][] | null];
};

export type LearnData = { fps: number; scale: number; clips: Record<string, SignClip> };

type Point = { x: number; y: number };
export type AvatarPose = { body: Point[]; hands: [Point3[] | null, Point3[] | null] };
export type AvatarView = { x: number; y: number; width: number; height: number };

/** Facial expressions offered in Belajar; chosen by the learner, not part of the clips. */
export type Mood = 'netral' | 'senang' | 'bertanya';
/** 0–1 amounts: raised brows, smile, open mouth. */
export type Face = { brow: number; smile: number; open: number };
export const MOOD_FACE: Record<Mood, Face> = {
  netral: { brow: 0, smile: 0.25, open: 0 },
  senang: { brow: 0.35, smile: 1, open: 0.75 },
  bertanya: { brow: 1, smile: 0.05, open: 0.3 },
};

const FINGERS = [
  [1, 2, 3, 4],
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [17, 18, 19, 20],
] as const;

/** Catmull-Rom: passes through every recorded frame, smooth at 60 fps from 15 fps data. */
const spline = (p0: number, p1: number, p2: number, p3: number, t: number) =>
  p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));

/** Pose at a fractional frame position, interpolated; clamps to the first and last frame. */
export function poseAt(clip: SignClip, frame: number, scale: number): AvatarPose {
  const last = clip.body.length - 1;
  const at = Math.min(Math.max(frame, 0), last);
  const a = Math.floor(at);
  const mix = (track: number[][], i: number) => {
    const v = (f: number) => track[Math.min(Math.max(f, 0), last)]![i]!;
    return spline(v(a - 1), v(a), v(a + 1), v(a + 2), at - a) / scale;
  };

  return {
    body: Array.from({ length: 7 }, (_, i) => ({
      x: mix(clip.body, i * 2),
      y: mix(clip.body, i * 2 + 1),
    })),
    hands: clip.hands.map((track) =>
      track
        ? Array.from({ length: 21 }, (_, i) => ({
            x: mix(track, i * 3),
            y: mix(track, i * 3 + 1),
            z: mix(track, i * 3 + 2),
          }))
        : null,
    ) as AvatarPose['hands'],
  };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Between two poses, so a repeat or a new word moves on from where the hands are. */
export function blendPose(from: AvatarPose, to: AvatarPose, t: number): AvatarPose {
  return {
    body: to.body.map((p, i) => ({
      x: lerp(from.body[i]!.x, p.x, t),
      y: lerp(from.body[i]!.y, p.y, t),
    })),
    hands: to.hands.map((hand, side) => {
      const old = from.hands[side];
      if (!hand || !old) return t < 0.5 ? old : hand; // a hand only one of the signs uses
      return hand.map((p, i) => ({
        x: lerp(old[i]!.x, p.x, t),
        y: lerp(old[i]!.y, p.y, t),
        z: lerp(old[i]!.z, p.z, t),
      }));
    }) as AvatarPose['hands'],
  };
}

export const blendView = (a: AvatarView, b: AvatarView, t: number): AvatarView => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
  width: lerp(a.width, b.width, t),
  height: lerp(a.height, b.height, t),
});

/** Finger indices (0 = thumb) from far to near, so nearer fingers are drawn on top. */
export function fingerOrder(hand: Point3[]): number[] {
  const depth = FINGERS.map((finger) => finger.reduce((sum, i) => sum + hand[i]!.z, 0));
  return [0, 1, 2, 3, 4].sort((a, b) => depth[b]! - depth[a]!); // smaller z = closer to the camera
}

/** One fixed frame around the whole clip, so the picture does not move while playing. */
export function clipView(clip: SignClip, scale: number): AvatarView {
  let left = -0.85;
  let right = 0.85;
  let top = -1.3;
  const include = (x: number, y: number) => {
    if (y > BOTTOM) return; // a hand resting below the picture
    left = Math.min(left, x - 0.16);
    right = Math.max(right, x + 0.16);
    top = Math.min(top, y - 0.1);
  };
  for (const track of clip.hands) {
    track?.forEach((frame) => {
      for (let i = 0; i < frame.length; i += 3) include(frame[i]! / scale, frame[i + 1]! / scale);
    });
  }
  for (const b of clip.body) {
    include(b[6]! / scale, b[7]! / scale);
    include(b[8]! / scale, b[9]! / scale);
  }
  const size = Math.max(right - left, BOTTOM - top); // square
  return { x: (left + right - size) / 2, y: BOTTOM - size, width: size, height: size };
}

const BOTTOM = 1.35;
const SKIN = {
  dark: '#c97f56',
  light: '#f3bd94',
  palm: '#eeb48a',
  tip: '#ffd0ab',
  edge: '#b86f49',
};
const SHIRT = { dark: '#0a62cf', light: '#4aa6ff', collar: '#7cc0ff' };
const HAIR = { back: '#33211b', dark: '#2d1c17', light: '#6d4a3c' };
const BROW = '#3b261f';

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mixColor = (a: string, b: string, t: number) => {
  const to = rgb(b);
  return `rgb(${rgb(a).map((v, i) => Math.round(lerp(v, to[i]!, t)))})`;
};

export type AvatarLife = {
  face: Face;
  /** 1 = eyes open, 0 = closed. */
  eyes: number;
  /** -1 to 1, the chest rising and falling. */
  breath: number;
};

/** Draw one pose as a soft clay figure on a square transparent canvas of `size` pixels. */
export function drawAvatar(
  ctx: CanvasRenderingContext2D,
  pose: AvatarPose,
  view: AvatarView,
  size: number,
  { face, eyes, breath }: AvatarLife,
): void {
  const [nose, ls, rs, leftElbow, rightElbow, leftWrist, rightWrist] = pose.body as [
    Point,
    Point,
    Point,
    Point,
    Point,
    Point,
    Point,
  ];
  const k = size / view.width;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, size, size);
  ctx.setTransform(k, 0, 0, k, -view.x * k, -view.y * k);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const fill = (color: string | CanvasGradient) => {
    ctx.fillStyle = color;
    ctx.fill();
  };
  const oval = (x: number, y: number, rx: number, ry: number, color: string | CanvasGradient) => {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    fill(color);
  };
  const line = (points: Point[], width: number, color: string) => {
    smoothPath(ctx, points);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  };
  /** A rounded limb: thinner and lighter strokes shifted toward the light at the top left. */
  const tube = (points: Point[], width: number, dark: string, light: string) => {
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      const shift = width * 0.11 * t;
      line(
        points.map((p) => ({ x: p.x - shift, y: p.y - shift })),
        width * (1 - t * 0.72),
        mixColor(dark, light, t),
      );
    }
  };
  const ball = (x: number, y: number, r: number, light: string, dark: string) => {
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.45, r * 0.1, x, y, r * 1.25);
    g.addColorStop(0, light);
    g.addColorStop(1, dark);
    return g;
  };

  const hx = nose.x;
  const hy = nose.y - 0.07;

  // Hair behind the head, neck, shirt
  oval(hx, hy - 0.02, 0.4, 0.45, HAIR.back);
  tube(
    [
      { x: hx * 0.6, y: nose.y + 0.25 },
      { x: 0, y: 0.04 },
    ],
    0.25,
    '#b56d47',
    '#e0a37b',
  );
  const b = breath * 0.008;
  const cloth = ctx.createLinearGradient(-0.6, 0, 0.6, 1.2);
  cloth.addColorStop(0, SHIRT.light);
  cloth.addColorStop(1, SHIRT.dark);
  ctx.beginPath();
  ctx.moveTo(-0.17, -0.1 + b);
  ctx.quadraticCurveTo(0, 0.1 + b, 0.17, -0.1 + b);
  ctx.bezierCurveTo(
    ls.x * 0.8,
    ls.y - 0.14 + b,
    ls.x + 0.13,
    ls.y - 0.06,
    ls.x + 0.12,
    ls.y + 0.16,
  );
  ctx.bezierCurveTo(0.5, 0.8, 0.5, 1.3, 0.54, 2);
  ctx.lineTo(-0.54, 2);
  ctx.bezierCurveTo(-0.5, 1.3, -0.5, 0.8, rs.x - 0.12, rs.y + 0.16);
  ctx.bezierCurveTo(rs.x - 0.13, rs.y - 0.06, rs.x * 0.8, rs.y - 0.14 + b, -0.17, -0.1 + b);
  fill(cloth);
  line(
    [
      { x: -0.19, y: -0.09 + b },
      { x: 0, y: 0.13 + b },
      { x: 0.19, y: -0.09 + b },
    ],
    0.05,
    SHIRT.collar,
  );

  // Head
  oval(hx - 0.315, hy + 0.06, 0.06, 0.085, '#d98f66');
  oval(hx + 0.315, hy + 0.06, 0.06, 0.085, SKIN.dark);
  oval(hx, hy + 0.02, 0.315, 0.365, ball(hx, hy, 0.36, '#ffd5b3', '#dc9870'));
  ctx.beginPath();
  ctx.moveTo(hx - 0.345, hy + 0.02);
  ctx.bezierCurveTo(hx - 0.4, hy - 0.5, hx + 0.4, hy - 0.52, hx + 0.345, hy + 0.02);
  ctx.bezierCurveTo(hx + 0.3, hy - 0.18, hx + 0.16, hy - 0.22, hx + 0.02, hy - 0.23);
  ctx.bezierCurveTo(hx - 0.12, hy - 0.24, hx - 0.28, hy - 0.16, hx - 0.345, hy + 0.02);
  fill(ball(hx, hy - 0.2, 0.42, HAIR.light, HAIR.dark));

  for (const side of [-1, 1]) {
    oval(hx + side * 0.19, hy + 0.15, 0.065, 0.045, `rgba(240,110,90,${0.16 + face.smile * 0.2})`);
    const ex = hx + side * 0.125;
    oval(ex, hy + 0.04, 0.048, 0.058 * Math.max(0.08, eyes), '#2a1a16');
    if (eyes > 0.6) oval(ex - 0.016, hy + 0.018, 0.016, 0.018, '#ffffff');
    const y = hy - 0.075 - face.brow * 0.055;
    line(
      [
        { x: hx + side * 0.185, y: y + 0.015 },
        { x: hx + side * 0.13, y: y - 0.02 },
        { x: hx + side * 0.07, y: y + 0.005 - face.brow * 0.012 },
      ],
      0.03,
      BROW,
    );
  }
  oval(hx, hy + 0.115, 0.03, 0.022, '#d98a62');
  const mw = 0.075 + face.smile * 0.04;
  const my = hy + 0.21 - face.smile * 0.0275;
  const lip = hy + 0.21 + face.smile * 0.0495;
  ctx.beginPath();
  ctx.moveTo(hx - mw, my);
  ctx.quadraticCurveTo(hx, lip, hx + mw, my);
  ctx.quadraticCurveTo(hx, lip + face.open * 0.16, hx - mw, my);
  fill('#7d2a28');
  ctx.lineWidth = 0.022;
  ctx.strokeStyle = '#9c4a3c';
  ctx.stroke();

  // Arms, then hands, so a hand is never hidden by the other arm
  const arms = [
    { shoulder: ls, elbow: leftElbow, wrist: pose.hands[0]?.[0] ?? leftWrist },
    { shoulder: rs, elbow: rightElbow, wrist: pose.hands[1]?.[0] ?? rightWrist },
  ];
  const along = (from: Point, to: Point, t: number) => ({
    x: lerp(from.x, to.x, t),
    y: lerp(from.y, to.y, t),
  });
  arms.forEach(({ shoulder, elbow, wrist }, i) => {
    ctx.shadowColor = 'rgba(10,30,70,.28)';
    ctx.shadowBlur = size * 0.02;
    ctx.shadowOffsetY = size * 0.0075;
    line([shoulder, elbow], 0.25, SHIRT.dark);
    line([elbow, wrist], 0.16, SKIN.dark);
    ctx.shadowColor = 'transparent';
    // A hand the sign does not use: a plain rounded end.
    const end = pose.hands[i] ? wrist : along(elbow, wrist, 1.3);
    tube([elbow, end], 0.16, SKIN.dark, SKIN.light);
    // The elbow is passed twice: smoothPath then bends exactly at the joint.
    tube([shoulder, elbow, elbow, along(elbow, wrist, 0.3)], 0.25, SHIRT.dark, SHIRT.light);
  });
  for (const hand of pose.hands) if (hand) drawHand(hand);

  function drawHand(hand: Point3[]) {
    const palm = [0, 1, 5, 9, 13, 17].map((i) => hand[i]!);
    const fillPalm = (points: Point[], width: number, color: string) => {
      smoothPath(ctx, points, true);
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.stroke();
      fill(color);
    };
    const finger = (f: number) => {
      const points = FINGERS[f]!.map((i) => hand[i]!);
      line(points, 0.086, SKIN.edge);
      tube(points, 0.076, SKIN.dark, SKIN.tip);
    };
    // Fingers behind the palm first, then the palm, then the fingers in front of it.
    const palmDepth = palm.reduce((sum, p) => sum + p.z, 0) / palm.length;
    const isFront = (f: number) =>
      FINGERS[f]!.reduce((sum, i) => sum + hand[i]!.z, 0) / 4 < palmDepth;
    const order = fingerOrder(hand);
    order.filter((f) => !isFront(f)).forEach(finger);
    fillPalm(palm, 0.1, SKIN.dark);
    fillPalm(
      palm.map((p) => ({ x: p.x - 0.012, y: p.y - 0.012 })),
      0.06,
      SKIN.palm,
    );
    order.filter(isFront).forEach(finger);
  }
}

/** Curve near the points (through the first and last one), or a closed soft outline. */
function smoothPath(ctx: CanvasRenderingContext2D, p: Point[], closed = false) {
  const n = p.length;
  const middle = (i: number) => ({
    x: (p[i % n]!.x + p[(i + 1) % n]!.x) / 2,
    y: (p[i % n]!.y + p[(i + 1) % n]!.y) / 2,
  });
  const start = closed ? middle(0) : p[0]!;
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  if (n === 2) ctx.lineTo(p[1]!.x, p[1]!.y);
  for (let i = 1; i < (closed ? n + 1 : n - 1); i++) {
    const end = !closed && i === n - 2 ? p[n - 1]! : middle(i);
    ctx.quadraticCurveTo(p[i % n]!.x, p[i % n]!.y, end.x, end.y);
  }
  if (closed) ctx.closePath();
}
