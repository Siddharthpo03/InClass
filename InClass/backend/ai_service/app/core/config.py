import os
from pydantic import BaseModel

class Settings(BaseModel):
    database_url: str = os.getenv("DATABASE_URL", "postgresql://postgres:postgres@127.0.0.1:5432/inclass")
    face_similarity_threshold: float = float(os.getenv("FACE_SIMILARITY_THRESHOLD", "0.35"))
    face_match_margin: float = 0.08
    api_title: str = "InClass AI Face Service"
    api_version: str = "1.0.0"
    insightface_model_name: str = "buffalo_l"
    insightface_providers: str = "CPUExecutionProvider"
    min_face_size_ratio: float = float(os.getenv("MIN_FACE_SIZE_RATIO", "0.03"))
    max_face_size_ratio: float = 0.55
    min_brightness: float = float(os.getenv("MIN_BRIGHTNESS", "20.0"))
    min_blur: float = float(os.getenv("MIN_BLUR", "50.0"))

    # ---- Liveness (head-turn challenge + anti-spoofing model) ----
    antispoof_enabled: bool = os.getenv("ANTISPOOF_ENABLED", "true").lower() != "false"
    antispoof_model_path: str = os.getenv("ANTISPOOF_MODEL_PATH", "")
    # real-face probability needed (0..1) from the anti-spoofing model
    liveness_min_real_score: float = float(os.getenv("LIVENESS_MIN_REAL_SCORE", "0.5"))
    # how far the head must turn (nose offset / eye distance)
    liveness_min_yaw: float = float(os.getenv("LIVENESS_MIN_YAW", "0.15"))
    liveness_center_max_yaw: float = float(os.getenv("LIVENESS_CENTER_MAX_YAW", "0.25"))
    # turned faces match a bit less: required similarity = threshold x factor
    liveness_turn_similarity_factor: float = float(os.getenv("LIVENESS_TURN_SIMILARITY_FACTOR", "0.75"))
    liveness_det_size: int = int(os.getenv("LIVENESS_DET_SIZE", "320"))
    liveness_max_area_ratio: float = float(os.getenv("LIVENESS_MAX_AREA_RATIO", "2.2"))
    # set to -1 only if a camera delivers mirrored frames
    liveness_yaw_sign: float = float(os.getenv("LIVENESS_YAW_SIGN", "1"))

settings = Settings()