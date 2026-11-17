import axios from "axios";

// Which backend the frontend talks to. Set in frontend/.env (or .env.local):
//   VITE_API_BASE_URL=http://localhost:4000/api   -> your local backend
// Leave it unset to use production.
const PRODUCTION_ORIGIN = "https://api.inclass.siddharthp.com";
const fromEnv = (import.meta.env?.VITE_API_BASE_URL || "").trim().replace(/\/+$/, "");
export const BASE_URL = fromEnv ? fromEnv.replace(/\/api$/, "") : PRODUCTION_ORIGIN;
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