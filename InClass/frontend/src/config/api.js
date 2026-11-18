import axios from "axios";

// Which backend the frontend talks to.
//
//   * Live builds (npm run build) ALWAYS use the production API, even if
//     frontend/.env points at localhost. A live site must never depend on
//     a laptop being switched on.
//   * During development (npm run dev) you may point at a local backend:
//       frontend/.env.development.local  ->  VITE_API_BASE_URL=http://localhost:4000/api
//     Leave it unset to develop against the production API.
//   * A different non-local API for live builds (e.g. staging) can still be
//     set with VITE_API_BASE_URL.
const PRODUCTION_ORIGIN = "https://api.inclass.siddharthp.com";

const isLocalUrl = (url) => /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:|\/|$)/i.test(url);

function resolveOrigin() {
  const fromEnv = String(import.meta.env?.VITE_API_BASE_URL || "")
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/api$/, "");
  if (!fromEnv) return PRODUCTION_ORIGIN;
  if (import.meta.env?.PROD && isLocalUrl(fromEnv)) return PRODUCTION_ORIGIN;
  return fromEnv;
}

export const BASE_URL = resolveOrigin();
export const API_BASE_URL = `${BASE_URL}/api`;

// Shared axios instance for endpoints mounted under /api
export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

// Reusable axios instance for non-/api mounted routes (e.g. /inclass/admin/*).
export const adminApi = axios.create({
  baseURL: BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

// Attach JWT token to adminApi requests as well
adminApi.interceptors.request.use((config) => {
  const token = localStorage.getItem("inclass_token");
  if (token) {
    config.headers["Authorization"] = `Bearer ${token}`;
  }
  return config;
});

export default BASE_URL;