"""Build public/learn/signs.json: one landmark clip per sign for the Belajar avatar (PRD F9).

Usage (not part of the app build; needs: pip install numpy mediapipe opencv-python-headless):
  python training/make_learn_avatar.py --mendeley mendeley.zip --wl <folder of WL-BISINDO mp4> \
      --pose-model pose_landmarker_full.task --cache <folder>

Words in the Mendeley set use its landmarks directly; the other words are extracted from WL-BISINDO
videos. Per word the most typical take (medoid) is picked, never an average: averaging blurs fingers.
Coordinates: origin = middle of the shoulders, unit = shoulder width, y down, viewer faces the signer.
"""
import argparse
import io
import json
import re
import zipfile
from collections import defaultdict
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
FPS = 15  # same as TARGET_FPS in train_signs.ipynb
SCALE = 200  # integers in the JSON = shoulder widths x 200
BODY = [0, 11, 12, 13, 14, 15, 16]  # nose, shoulders, elbows, wrists (left first, subject's side)
HANDS = (slice(33, 54), slice(54, 75))  # left, right inside our 75-point frame
MENDELEY_ASPECT = 16 / 9  # bone lengths are most stable at 1.8-2.1 (DECISIONS #29)
MENDELEY_SIGNER = slice(40, 60)  # takes 41-60 are one signer, with the fewest missing hands


def load_mendeley(path, labels):
    clips = defaultdict(list)
    with zipfile.ZipFile(path) as archive:
        for name in sorted(n for n in archive.namelist() if n.endswith(".npy")):
            gloss = labels[re.sub(r"_\d+\.npy$", "", name.rsplit("/", 1)[-1])]
            raw = np.load(io.BytesIO(archive.read(name)), allow_pickle=False).reshape(30, 149, 3)
            points = np.concatenate([raw[:, :33], raw[:, 107:149]], axis=1) * [MENDELEY_ASPECT, 1, MENDELEY_ASPECT]
            for hand in HANDS:
                points[np.abs(points[:, hand]).sum(axis=(1, 2)) == 0, hand] = np.nan
            clips[gloss].append(prepare(points, FPS))
    return {gloss: [t for t in takes[MENDELEY_SIGNER] if t is not None] for gloss, takes in clips.items()}


def extract_video(path, pose_model):
    """Video -> (frames resampled to FPS, 75, 3); NaN where nothing was detected."""
    import cv2
    import mediapipe as mp
    from mediapipe.tasks import python as tasks
    from mediapipe.tasks.python import vision

    def base(model):
        return tasks.BaseOptions(model_asset_buffer=Path(model).read_bytes())

    hand_options = vision.HandLandmarkerOptions(
        base_options=base(ROOT / "public/models/hand_landmarker.task"), running_mode=vision.RunningMode.VIDEO,
        num_hands=2, min_hand_detection_confidence=0.3, min_hand_presence_confidence=0.3, min_tracking_confidence=0.3)
    pose_options = vision.PoseLandmarkerOptions(base_options=base(pose_model), running_mode=vision.RunningMode.VIDEO)
    capture = cv2.VideoCapture(str(path))
    fps = capture.get(cv2.CAP_PROP_FPS) or 30
    frames = []
    with vision.HandLandmarker.create_from_options(hand_options) as hand_model, \
            vision.PoseLandmarker.create_from_options(pose_options) as body_model:
        while True:
            ok, image = capture.read()
            if not ok:
                break
            height, width = image.shape[:2]
            aspect, ratio = width / height, 640 / max(height, width)
            image = cv2.cvtColor(cv2.resize(image, None, fx=ratio, fy=ratio), cv2.COLOR_BGR2RGB)
            mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=image)
            t_ms = int(len(frames) * 1000 / fps)
            bodies = body_model.detect_for_video(mp_image, t_ms).pose_landmarks
            found = hand_model.detect_for_video(mp_image, t_ms).hand_landmarks

            def to_array(points):
                return np.array([(p.x * aspect, p.y, p.z * aspect) for p in points])

            frame = np.full((75, 3), np.nan)
            if bodies:
                frame[:33] = to_array(bodies[0])
                hands = [to_array(h) for h in found]

                def gap(hand, wrist):
                    return np.linalg.norm(hand[0, :2] - frame[wrist, :2])

                # Assign by the nearest body wrist (15 left, 16 right): steadier than the handedness label.
                if len(hands) == 2:
                    if gap(hands[0], 15) + gap(hands[1], 16) > gap(hands[1], 15) + gap(hands[0], 16):
                        hands.reverse()
                    frame[HANDS[0]], frame[HANDS[1]] = hands
                elif hands:
                    frame[HANDS[0 if gap(hands[0], 15) < gap(hands[0], 16) else 1]] = hands[0]
            frames.append(frame)
    capture.release()
    return np.array(frames), fps


def load_wl(folder, names, needed, pose_model, cache):
    clips = defaultdict(list)
    cache.mkdir(parents=True, exist_ok=True)
    for path in sorted(Path(folder).glob("signer*_label*_sample*.mp4")):
        gloss = names[int(re.search(r"label(\d+)", path.stem).group(1))]
        if gloss not in needed:
            continue
        saved = cache / f"{path.stem}.npz"
        if not saved.exists():
            points, fps = extract_video(path, pose_model)
            np.savez_compressed(saved, a=points, fps=fps)
        data = np.load(saved)
        clip = prepare(data["a"], float(data["fps"]))
        if clip is not None:
            clips[gloss].append(clip)
    return clips


def prepare(points, fps):
    """Shoulder-normalise, resample to FPS and cut the part before and after the sign."""
    points = points[~np.isnan(points[:, 11, 0])]
    if len(points) < 10:
        return None
    shoulders = points[:, 11:13]
    width = np.median(np.linalg.norm(shoulders[:, 0, :2] - shoulders[:, 1, :2], axis=1))
    points = (points - np.median(shoulders.mean(axis=1), axis=0)) / width
    points = points[np.round(np.arange(0, len(points) - 1, fps / FPS)).astype(int)]
    wrists = smooth(points[:, 15:17, :2])
    raised = wrists[..., 1].min(axis=1) < 1.35  # above the bottom edge of the drawn picture
    speed = np.linalg.norm(np.diff(wrists, axis=0), axis=2).max(axis=1) * FPS
    active = np.where(raised[1:] & (speed > 0.6))[0]
    if len(active) < 4:
        return None
    return points[max(0, active[0] - 1):active[-1] + 5]


def smooth(values):
    """[1 2 1]/4 over time; edges repeat."""
    padded = np.concatenate([values[:1], values, values[-1:]])
    return (padded[:-2] + 2 * padded[1:-1] + padded[2:]) / 4


def fill_hands(points):
    """Fill gaps from the neighbouring hand shapes, attached to the body wrist. None = hand never seen."""
    hands = []
    for side, hand in enumerate(HANDS):
        seen = np.where(~np.isnan(points[:, hand.start, 0]))[0]
        if len(seen) < 3:
            hands.append(None)
            continue
        offset = points[:, hand] - points[:, [15 + side]]
        flat = offset.reshape(len(points), -1)
        t = np.arange(len(points))
        flat = np.stack([np.interp(t, seen, flat[seen, c]) for c in range(flat.shape[1])], axis=1)
        hands.append(flat.reshape(offset.shape) + points[:, [15 + side]])
    return hands


def raised_but_missing(points):
    """Share of (frame, hand) where the wrist is at signing height but no hand was detected."""
    share = 0.0
    for side, hand in enumerate(HANDS):
        raised = points[:, 15 + side, 1] < 1.0
        share += (raised & np.isnan(points[:, hand.start, 0])).mean()
    return share


def pick(takes):
    """Medoid: the take closest to all others, with a penalty for undetected hands."""
    features = []
    for take in takes:
        hands = fill_hands(take)
        parts = [take[:, 15:17, :2]] + [
            (take[:, [15 + s]] if h is None else h)[:, [0] if h is None else [4, 8, 12, 16, 20], :2]
            .repeat(5 if h is None else 1, axis=1) for s, h in enumerate(hands)]
        flat = np.concatenate(parts, axis=1).reshape(len(take), -1)
        t = np.linspace(0, len(take) - 1, 30)
        features.append(np.stack([np.interp(t, np.arange(len(take)), flat[:, c]) for c in range(flat.shape[1])], 1))
    features = np.array(features)
    spread = np.array([np.median(np.abs(features - f).mean(axis=(1, 2))) for f in features])
    missing = np.array([raised_but_missing(t) for t in takes])
    best = int(np.argmin(spread + missing))
    return best, float(missing[best])


def encode(points):
    def ints(values):
        return np.round(values * SCALE).astype(int).reshape(len(values), -1).tolist()

    return {"body": ints(smooth(points[:, BODY, :2])),
            "hands": [None if hand is None else ints(smooth(hand)) for hand in fill_hands(points)]}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--mendeley", required=True)
    parser.add_argument("--wl", required=True)
    parser.add_argument("--pose-model", required=True)
    parser.add_argument("--cache", type=Path, required=True)
    args = parser.parse_args()

    vocab = json.loads((ROOT / "src/data/vocab.json").read_text(encoding="utf-8"))
    signs = [s for s in vocab["signs"] if s != "_IDLE"]
    labels = vocab["datasetLabels"]
    mendeley = load_mendeley(args.mendeley, labels["mendeley-yzhzkzbnmw"])
    wl = load_wl(args.wl, list(labels["wl-bisindo"].values()), set(signs) - set(mendeley), args.pose_model, args.cache)

    clips = {}
    for gloss in signs:
        source, takes = ("mendeley", mendeley[gloss]) if gloss in mendeley else ("wl-bisindo", wl[gloss])
        best, missing = pick(takes)
        clips[gloss] = {"source": source, **encode(takes[best])}
        print(f"{gloss:15s} {source:10s} take {best + 1}/{len(takes)} frames {len(takes[best]):3d} missing {missing:.0%}")
    out = ROOT / "public/learn/signs.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({"fps": FPS, "scale": SCALE, "clips": clips}, separators=(",", ":")), encoding="utf-8")
    print(len(clips), "kata,", out.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
