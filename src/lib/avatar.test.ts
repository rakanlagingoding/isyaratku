import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { blendPose, clipView, fingerOrder, poseAt, type LearnData, type SignClip } from './avatar';
import vocab from '../data/vocab.json';

const hand = (value: number) => Array.from({ length: 63 }, () => value);
const clip: SignClip = {
  source: 'mendeley',
  body: [Array(14).fill(0), Array(14).fill(100)],
  hands: [null, [hand(0), hand(200)]],
};

describe('poseAt', () => {
  it('interpolates between frames and converts to shoulder widths', () => {
    const pose = poseAt(clip, 0.5, 200);
    expect(pose.body[0]).toEqual({ x: 0.25, y: 0.25 });
    expect(pose.hands[0]).toBeNull();
    expect(pose.hands[1]?.[20]).toEqual({ x: 0.5, y: 0.5, z: 0.5 });
  });

  it('holds the last frame after the end', () => {
    expect(poseAt(clip, 99, 200).body[6]).toEqual({ x: 0.5, y: 0.5 });
  });
});

describe('blendPose', () => {
  it('moves from one pose to the next and swaps a hand only one of them uses', () => {
    const a = poseAt(clip, 0, 200);
    const b = { ...poseAt(clip, 1, 200), hands: [a.hands[1], null] as typeof a.hands };
    expect(blendPose(a, b, 0.5).body[0]).toEqual({ x: 0.25, y: 0.25 });
    expect(blendPose(a, b, 0.2).hands).toEqual(a.hands);
    expect(blendPose(a, b, 1).hands).toEqual(b.hands);
  });
});

describe('fingerOrder', () => {
  it('puts the finger nearest to the camera (smallest z) last', () => {
    const points = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
    for (const i of [5, 6, 7, 8]) points[i]!.z = -1; // index in front
    for (const i of [17, 18, 19, 20]) points[i]!.z = 1; // little finger behind
    const order = fingerOrder(points);
    expect(order[0]).toBe(4);
    expect(order[4]).toBe(1);
  });
});

describe('clipView', () => {
  it('widens for a far hand but ignores a hand resting below the picture', () => {
    const at = (x: number, y: number): SignClip => ({
      ...clip,
      hands: [null, [Array.from({ length: 63 }, (_, i) => [x, y, 0][i % 3]!)]],
    });
    const far = clipView(at(400, 0), 200);
    expect(far.x).toBeLessThanOrEqual(-0.85); // the body stays in the picture too
    expect(far.x + far.width).toBeGreaterThan(2);
    expect(clipView(at(400, 600), 200).x + 2.65).toBeLessThan(2);
  });
});

describe('public/learn/signs.json', () => {
  const data = JSON.parse(readFileSync('public/learn/signs.json', 'utf8')) as LearnData;

  it('has one well-formed clip for every camera sign', () => {
    const signs = vocab.signs.filter((s) => s !== '_IDLE');
    expect(Object.keys(data.clips).sort()).toEqual([...signs].sort());
    for (const [gloss, { body, hands }] of Object.entries(data.clips)) {
      expect(body.length, gloss).toBeGreaterThanOrEqual(8);
      expect(
        body.every((f) => f.length === 14 && f.every(Number.isInteger)),
        gloss,
      ).toBe(true);
      expect(hands.some(Boolean), gloss).toBe(true);
      for (const track of hands) {
        if (!track) continue;
        expect(track.length, gloss).toBe(body.length);
        expect(
          track.every((f) => f.length === 63 && f.every(Number.isInteger)),
          gloss,
        ).toBe(true);
      }
    }
  });
});
