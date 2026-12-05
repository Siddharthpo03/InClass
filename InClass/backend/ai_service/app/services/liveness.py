"""Liveness: is a real person in front of the camera right now?

Two independent checks, both must pass:

1. Active challenge (head turns)
   The server picks a random order, e.g. LEFT then RIGHT. The phone captures
   one straight frame and a few frames while the student turns each way.
   A printed photo or a still picture on another phone can't turn, and a
   pre-recorded video is unlikely to turn in the order asked for this attempt.

   Head direction comes from the 5 face points the detector already returns:
       yaw = (nose_x - eye_mid_x) / eye_distance
   On an unmirrored camera frame, turning to YOUR left moves the nose to the
   right side of the image (positive yaw); turning right gives negative yaw.

2. Passive anti-spoofing (MiniFASNet V2, ~1.7 MB ONNX)
   Looks at texture / screen / paper cues around the face and returns the
   probability that the face is real. Model: Minivision Silent-Face
   Anti-Spoofing, ONNX export from yakhyo/face-anti-spoofing. It downloads
   once on first start (SHA-256 checked) to ~/.insightface/models/antispoof/.

Identity is checked on the same frames, so one capture proves both
"it's the right person" and "it's a live person".
"""

from __future__ import annotations

import hashlib
import logging
import os
import urllib.request
from functools import lru_cache
from typing import Any, Optional

import cv2
import numpy as np
from insightface.app.common import Face

from app.core.config import settings
from app.services.face_pipeline import get_face_app

logger = logging.getLogger("inclass.liveness")

ANTISPOOF_URL = (
    "https://github.com/yakhyo/face-anti-spoofing/releases/download/weights/MiniFASNetV2.onnx"
)
ANTISPOOF_SHA256 = "b32929adc2d9c34b9486f8c4c7bc97c1b69bc0ea9befefc380e4faae4e463907"
ANTISPOOF_SCALE = 2.7  # crop context around the face used by MiniFASNet V2

STEPS = ("left", "right")


# ---------------------------------------------------------------------------
# Anti-spoofing model
# ---------------------------------------------------------------------------
def _model_path() -> str:
    if settings.antispoof_model_path:
        return settings.antispoof_model_path
    return os.path.join(os.path.expanduser("~"), ".insightface", "models", "antispoof", "MiniFASNetV2.onnx")


def _sha256(path: str) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _ensure_model() -> str:
    path = _model_path()
    if os.path.exists(path) and _sha256(path) == ANTISPOOF_SHA256:
        return path
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".download"
    logger.info("Downloading anti-spoofing model to %s", path)
    urllib.request.urlretrieve(ANTISPOOF_URL, tmp)  # noqa: S310 (fixed https URL)
    if _sha256(tmp) != ANTISPOOF_SHA256:
        os.remove(tmp)
        raise RuntimeError("Anti-spoofing model checksum mismatch")
    os.replace(tmp, path)
    return path


@lru_cache(maxsize=1)
def get_antispoof_session():
    """ONNX session, or None when the model can't be loaded (check skipped)."""
    if not settings.antispoof_enabled:
        return None
    try:
        import onnxruntime as ort

        session = ort.InferenceSession(_ensure_model(), providers=["CPUExecutionProvider"])
        logger.info("Anti-spoofing model loaded")
        return session
    except Exception as error:  # noqa: BLE001
        logger.error("Anti-spoofing model unavailable: %s", error)
        return None


def real_probability(image: np.ndarray, bbox) -> Optional[float]:
    """Probability (0..1) that this face is a live person. None = check skipped."""
    session = get_antispoof_session()
    if session is None:
        return None

    input_cfg = session.get_inputs()[0]
    height, width = int(input_cfg.shape[2]), int(input_cfg.shape[3])

    src_h, src_w = image.shape[:2]
    x1, y1, x2, y2 = [float(v) for v in bbox[:4]]
    box_w, box_h = max(1.0, x2 - x1), max(1.0, y2 - y1)
    scale = min((src_h - 1) / box_h, (src_w - 1) / box_w, ANTISPOOF_SCALE)
    new_w, new_h = box_w * scale, box_h * scale
    cx, cy = x1 + box_w / 2, y1 + box_h / 2
    left = max(0, int(cx - new_w / 2))
    top = max(0, int(cy - new_h / 2))
    right = min(src_w - 1, int(cx + new_w / 2))
    bottom = min(src_h - 1, int(cy + new_h / 2))

    crop = image[top : bottom + 1, left : right + 1]
    if crop.size == 0:
        return None
    crop = cv2.resize(crop, (width, height)).astype(np.float32)  # BGR, no normalisation
    tensor = np.expand_dims(np.transpose(crop, (2, 0, 1)), axis=0)

    logits = session.run(None, {input_cfg.name: tensor})[0][0]
    exp = np.exp(logits - np.max(logits))
    probs = exp / exp.sum()
    return float(probs[1])  # class 1 = real face


# ---------------------------------------------------------------------------
# Geometry + identity helpers
# ---------------------------------------------------------------------------
def yaw_ratio(kps) -> float:
    """Head turn from the 5 face points. 0 = straight, >0 = turned to their left."""
    left_eye, right_eye, nose = kps[0], kps[1], kps[2]
    eye_mid_x = (left_eye[0] + right_eye[0]) / 2.0
    eye_distance = max(1e-6, abs(right_eye[0] - left_eye[0]))
    return float((nose[0] - eye_mid_x) / eye_distance) * settings.liveness_yaw_sign


def _cosine(a, b) -> float:
    a = np.asarray(a, dtype=np.float32)
    b = np.asarray(b, dtype=np.float32)
    return float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-8))


def _detect(image: np.ndarray) -> dict[str, Any]:
    """Main (largest) face in a frame: bbox, kps, score, area, count."""
    face_app = get_face_app()
    # Selfie frames have one big face: a 320 px detector pass is plenty and
    # ~4x faster than the 640 px pass used for enrollment photos.
    bboxes, kpss = face_app.det_model.detect(
        image, input_size=(settings.liveness_det_size, settings.liveness_det_size), max_num=0, metric="default"
    )
    if bboxes is None or len(bboxes) == 0:
        return {"count": 0}

    areas = (bboxes[:, 2] - bboxes[:, 0]) * (bboxes[:, 3] - bboxes[:, 1])
    order = np.argsort(-areas)
    main = int(order[0])
    # a second face counts only if it is reasonably big (not a poster far away)
    big = [i for i in order if areas[i] >= 0.25 * areas[main]]
    return {
        "count": len(big),
        "bbox": bboxes[main, :4],
        "score": float(bboxes[main, 4]),
        "kps": kpss[main] if kpss is not None else None,
        "area": float(areas[main]),
    }


def _embedding(image: np.ndarray, det: dict[str, Any]) -> list[float]:
    face_app = get_face_app()
    face = Face(bbox=det["bbox"], kps=det["kps"], det_score=det["score"])
    face_app.models["recognition"].get(image, face)
    return face.embedding.astype(np.float32).tolist()


# ---------------------------------------------------------------------------
# Main check
# ---------------------------------------------------------------------------
def check_liveness(
    stored_embedding: list[float],
    frames: list[tuple[str, np.ndarray]],
    challenge: list[str],
) -> dict[str, Any]:
    """
    frames: [(step, image)], step in {"center", "left", "right"}
    challenge: the order the server asked for, e.g. ["right", "left"]
    """
    reasons: list[str] = []
    threshold = settings.face_similarity_threshold

    detections: list[tuple[str, np.ndarray, dict[str, Any]]] = []
    for step, image in frames:
        det = _detect(image)
        if det["count"] >= 1 and det.get("kps") is not None and det["score"] >= 0.5:
            det["yaw"] = yaw_ratio(det["kps"])
            detections.append((step, image, det))
        if det.get("count", 0) > 1:
            reasons.append("multiple_faces")

    centers = [d for d in detections if d[0] == "center"]
    if not centers:
        return {
            "verified": False,
            "live": False,
            "passed": False,
            "similarity": 0.0,
            "reasons": ["no_face"],
            "instruction": "We couldn't see your face. Hold the phone at eye level in good light and try again.",
        }

    # Straightest centre frame
    center_step, center_img, center = min(centers, key=lambda d: abs(d[2]["yaw"]))
    similarity = _cosine(stored_embedding, _embedding(center_img, center))
    verified = similarity >= threshold

    if abs(center["yaw"]) > settings.liveness_center_max_yaw:
        reasons.append("not_facing_camera")

    # Each requested turn: best frame for that step in the asked direction
    turns: dict[str, dict[str, Any]] = {}
    for step in STEPS:
        candidates = [d for d in detections if d[0] == step]
        if not candidates:
            reasons.append(f"no_{step}_frames")
            continue
        sign = 1.0 if step == "left" else -1.0
        best = max(candidates, key=lambda d: sign * d[2]["yaw"])
        turned_by = sign * (best[2]["yaw"] - center["yaw"])
        turns[step] = {"yaw": round(best[2]["yaw"], 3), "turned_by": round(turned_by, 3), "frame": best}
        if sign * best[2]["yaw"] < settings.liveness_min_yaw or turned_by < settings.liveness_min_yaw:
            reasons.append(f"{step}_turn_missing")
        # same person while turning (turned faces match a little less)
        turn_similarity = _cosine(stored_embedding, _embedding(best[1], best[2]))
        turns[step]["similarity"] = round(turn_similarity, 3)
        if turn_similarity < threshold * settings.liveness_turn_similarity_factor:
            reasons.append(f"{step}_different_person")

    # Order: the first requested turn must appear in the frames captured first
    if len(challenge) == 2 and all(step in turns for step in challenge):
        first, second = challenge
        first_index = frames.index(next(f for f in frames if f[0] == first))
        second_index = frames.index(next(f for f in frames if f[0] == second))
        if first_index > second_index:
            reasons.append("wrong_order")

    # Same distance from the camera the whole time (no swapping devices)
    areas = [d[2]["area"] for d in detections]
    if areas and max(areas) / max(1.0, min(areas)) > settings.liveness_max_area_ratio:
        reasons.append("face_size_jump")

    # Passive anti-spoofing on the straight frame + both turns
    scored = [center_img, *[t["frame"][1] for t in turns.values()]]
    dets = [center, *[t["frame"][2] for t in turns.values()]]
    probs = [p for p in (real_probability(img, det["bbox"]) for img, det in zip(scored, dets)) if p is not None]
    real_score = float(np.mean(probs)) if probs else None
    if real_score is not None and real_score < settings.liveness_min_real_score:
        reasons.append("spoof_suspected")

    live = not reasons
    instruction = "Live check passed."
    if not verified:
        instruction = "Face did not match your account. Face the camera in good light and try again."
    elif "multiple_faces" in reasons:
        instruction = "Only you should be in the frame. Try again."
    elif "spoof_suspected" in reasons:
        instruction = "This looks like a photo or a screen. Use your real face, in good light, and try again."
    elif any(r.endswith("_turn_missing") for r in reasons) or "wrong_order" in reasons:
        instruction = "Turn your head the way the arrow shows, slowly, then come back to the centre. Try again."
    elif "not_facing_camera" in reasons:
        instruction = "Look straight at the camera at the start. Try again."
    elif reasons:
        instruction = "We couldn't confirm a live face. Hold the phone steady at eye level and try again."

    return {
        "verified": verified,
        "live": live,
        "passed": verified and live,
        "similarity": round(similarity, 4),
        "threshold": threshold,
        "real_score": None if real_score is None else round(real_score, 4),
        "yaw": {
            "center": round(center["yaw"], 3),
            **{step: {k: v for k, v in t.items() if k != "frame"} for step, t in turns.items()},
        },
        "reasons": reasons,
        "instruction": instruction,
    }