const axios = /** @type {import("axios").AxiosStatic} */ (
  require("axios").default || require("axios")
);

const AI_FACE_SERVICE_URL =
  process.env.AI_FACE_SERVICE_URL || "http://127.0.0.1:8000";
const REQUEST_TIMEOUT_MS = Number(process.env.AI_FACE_TIMEOUT_MS || 15000);
// Enrollment analyses several photos, which takes longer on a small server.
// Kept under ~50 s so the whole request stays inside nginx's default 60 s.
const ENROLL_TIMEOUT_MS = Number(process.env.AI_FACE_ENROLL_TIMEOUT_MS || 45000);

const client = axios.create({
  baseURL: AI_FACE_SERVICE_URL,
  timeout: REQUEST_TIMEOUT_MS,
  headers: {
    "Content-Type": "application/json",
  },
});

const stripDataUrl = (value) =>
  String(value || "").replace(/^data:image\/\w+;base64,/, "");

const toBase64Payload = (image) => {
  if (!image) {
    return null;
  }

  if (typeof image === "string") {
    return {
      base64: stripDataUrl(image),
    };
  }

  if (typeof image === "object" && image.base64) {
    return {
      filename: image.filename,
      mimetype: image.mimetype,
      base64: stripDataUrl(image.base64),
    };
  }

  if (!image.buffer) {
    return null;
  }

  return {
    filename: image.originalname,
    mimetype: image.mimetype,
    base64: image.buffer.toString("base64"),
  };
};

const normalizeImages = (files = []) =>
  files.map(toBase64Payload).filter(Boolean);

async function registerFace({ userId, images = [], image = null }) {
  const payload = {
    user_id: userId,
    images: normalizeImages(images),
    image: image ? toBase64Payload(image) : null,
  };

  const response = await client.post("/register-face", payload, {
    timeout: ENROLL_TIMEOUT_MS,
  });
  return response.data;
}

async function recognizeFace({ image }) {
  const payload = {
    image: toBase64Payload(image),
  };

  const response = await client.post("/recognize-face", payload);
  return response.data;
}

async function verifyFace({ userId, image }) {
  const payload = {
    user_id: userId,
    image: toBase64Payload(image),
  };

  const response = await client.post("/verify-face", payload);
  return response.data;
}

// Identity + liveness from a head-turn capture: frames = [{ step, base64 }]
async function verifyLiveness({ userId, frames, challenge }) {
  const response = await client.post(
    "/verify-liveness",
    {
      user_id: userId,
      challenge,
      frames: frames.map((frame) => ({ step: frame.step, ...toBase64Payload(frame.image || frame) })),
    },
    { timeout: Number(process.env.AI_LIVENESS_TIMEOUT_MS || 25000) },
  );
  return response.data;
}

async function healthCheck() {
  const response = await client.get("/health");
  return response.data;
}

/** True when the AI request was cut off by our own timeout. */
const isTimeoutError = (err) =>
  !err?.response &&
  (err?.code === "ECONNABORTED" ||
    err?.code === "ETIMEDOUT" ||
    /timeout/i.test(String(err?.message || "")));

module.exports = {
  AI_FACE_SERVICE_URL,
  isTimeoutError,
  registerFace,
  recognizeFace,
  verifyFace,
  verifyLiveness,
  healthCheck,
};