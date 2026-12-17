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

const FINGERS = [
  [1, 2, 3, 4],
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [17, 18, 19, 20],
] as const;

/** Pose at a fractional frame position, interpolated; clamps to the first and last frame. */
export function poseAt(clip: SignClip, frame: number, scale: number): AvatarPose {
  const at = Math.min(Math.max(frame, 0), clip.body.length - 1);
  const a = Math.floor(at);
  const b = Math.min(a + 1, clip.body.length - 1);
  const mix = (track: number[][], i: number) => {
    const from = track[a]![i]!;
    return (from + (track[b]![i]! - from) * (at - a)) / scale;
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

/** Finger indices (0 = thumb) from far to near, so nearer fingers are drawn on top. */
export function fingerOrder(hand: Point3[]): number[] {
  const depth = FINGERS.map((finger) => finger.reduce((sum, i) => sum + hand[i]!.z, 0));
  return [0, 1, 2, 3, 4].sort((a, b) => depth[b]! - depth[a]!); // smaller z = closer to the camera
}

/** One fixed frame around the whole clip, so the picture does not move while playing. */
export function clipView(clip: SignClip, scale: number): AvatarView {
  let halfWidth = 0.85;
  let top = -1.25;
  const include = (x: number, y: number) => {
    if (y > BOTTOM) return; // a hand resting below the picture
    halfWidth = Math.max(halfWidth, Math.abs(x) + 0.1);
    top = Math.min(top, y - 0.1);
  };
  for (const track of clip.hands) {
    track?.forEach((frame) => {
      for (let i = 0; i < frame.length; i += 3) include(frame[i]! / scale, frame[i + 1]! / scale);
    });
  }
  const size = Math.max(halfWidth * 2, BOTTOM - top); // square
  return { x: -size / 2, y: BOTTOM - size, width: size, height: size };
}

const BOTTOM = 1.35;
const SKIN = '#e8b08a';
const OUTLINE = '#6b3a22';
const SHIRT = '#1e3a5f';
const SLEEVE = '#2b5080';
const HAIR = '#2a1d18';
const BACKGROUND = '#cbd5e1';

/** Draw one pose on a square canvas of `size` pixels. */
export function drawAvatar(
  ctx: CanvasRenderingContext2D,
  pose: AvatarPose,
  view: AvatarView,
  size: number,
): void {
  const [nose, leftShoulder, rightShoulder, leftElbow, rightElbow, leftWrist, rightWrist] =
    pose.body as [Point, Point, Point, Point, Point, Point, Point];
  const k = size / view.width;
  ctx.setTransform(k, 0, 0, k, -view.x * k, -view.y * k);
  ctx.fillStyle = BACKGROUND;
  ctx.fillRect(view.x, view.y, view.width, view.height);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const line = (points: Point[], width: number, color: string) => {
    ctx.beginPath();
    points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  };
  const outlined = (points: Point[], width: number, color: string) => {
    line(points, width + 0.03, OUTLINE);
    line(points, width, color);
  };
  const oval = (x: number, y: number, rx: number, ry: number, color: string) => {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  };

  // Torso and neck
  line(
    [
      { x: nose.x * 0.5, y: nose.y * 0.4 },
      { x: 0, y: 0.05 },
    ],
    0.26,
    SKIN,
  );
  ctx.beginPath();
  ctx.moveTo(-0.14, -0.1);
  ctx.quadraticCurveTo(0, 0.08, 0.14, -0.1);
  ctx.lineTo(leftShoulder.x + 0.06, leftShoulder.y - 0.06);
  ctx.lineTo(0.44, 2.4);
  ctx.lineTo(-0.44, 2.4);
  ctx.lineTo(rightShoulder.x - 0.06, rightShoulder.y - 0.06);
  ctx.closePath();
  ctx.fillStyle = SHIRT;
  ctx.fill();

  // Head. The face stays neutral: expressions are not in the clips.
  const face = { x: nose.x, y: nose.y - 0.04 };
  oval(face.x, face.y - 0.06, 0.31, 0.39, HAIR);
  oval(face.x, face.y + 0.03, 0.26, 0.33, SKIN);
  oval(face.x - 0.1, face.y, 0.025, 0.03, OUTLINE);
  oval(face.x + 0.1, face.y, 0.025, 0.03, OUTLINE);
  line(
    [
      { x: face.x - 0.06, y: face.y + 0.19 },
      { x: face.x + 0.06, y: face.y + 0.19 },
    ],
    0.018,
    OUTLINE,
  );

  const arms = [
    { shoulder: leftShoulder, elbow: leftElbow, wrist: leftWrist, hand: pose.hands[0] },
    { shoulder: rightShoulder, elbow: rightElbow, wrist: rightWrist, hand: pose.hands[1] },
  ];
  for (const { shoulder, elbow, wrist, hand } of arms) {
    outlined([elbow, hand?.[0] ?? wrist], 0.13, SKIN);
    outlined([shoulder, elbow], 0.22, SLEEVE);
  }
  for (const { hand } of arms) if (hand) drawHand(hand);

  function drawHand(hand: Point3[]) {
    const palm = [0, 1, 5, 9, 13, 17].map((i) => hand[i]!);
    const fillPalm = () => {
      outlined([...palm, palm[0]!], 0.06, SKIN);
      ctx.beginPath();
      palm.forEach((p) => ctx.lineTo(p.x, p.y));
      ctx.fillStyle = SKIN;
      ctx.fill();
    };
    // Fingers behind the palm first, then the palm, then the fingers in front of it.
    const palmDepth = palm.reduce((sum, p) => sum + p.z, 0) / palm.length;
    const isFront = (f: number) =>
      FINGERS[f]!.reduce((sum, i) => sum + hand[i]!.z, 0) / 4 < palmDepth;
    const order = fingerOrder(hand);
    const finger = (f: number) =>
      outlined(
        FINGERS[f]!.map((i) => hand[i]!),
        0.065,
        SKIN,
      );
    order.filter((f) => !isFront(f)).forEach(finger);
    fillPalm();
    order.filter(isFront).forEach(finger);
  }
}
