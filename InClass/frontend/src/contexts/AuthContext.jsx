import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import apiClient from "../utils/apiClient";

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem("inclass_token"));
  const [role, setRole] = useState(() => localStorage.getItem("user_role"));
  const [loading, setLoading] = useState(true);

  // Fetch full profile from backend
  const fetchProfile = useCallback(async (authToken) => {
    const activeToken = authToken || localStorage.getItem("inclass_token");
    if (!activeToken) {
      setUser(null);
      setRole(null);
      setLoading(false);
      return null;
    }

    try {
      const response = await apiClient.get("/auth/profile");
      const profile = response.data;
      setUser(profile);
      const userRole = profile.role || localStorage.getItem("user_role");
      setRole(userRole);
      localStorage.setItem("user_role", userRole);
      return profile;
    } catch (error) {
      console.warn("AuthContext: Could not fetch profile with current token", error.message);
      // If unauthorized token, clear session
      if (error.response?.status === 401) {
        localStorage.removeItem("inclass_token");
        localStorage.removeItem("user_role");
        setUser(null);
        setRole(null);
        setToken(null);
      }
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  // Listen to storage events to sync across tabs
  useEffect(() => {
    const handleStorageChange = (e) => {
      if (e.key === "inclass_token") {
        setToken(e.newValue);
        if (e.newValue) {
          fetchProfile(e.newValue);
        } else {
          setUser(null);
          setRole(null);
          setLoading(false);
        }
      } else if (e.key === "user_role") {
        setRole(e.newValue);
      }
    };

    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, [fetchProfile]);

  // Initial load
  useEffect(() => {
    const savedToken = localStorage.getItem("inclass_token");
    if (savedToken) {
      fetchProfile(savedToken);
    } else {
      setLoading(false);
    }
  }, [fetchProfile]);

  const login = useCallback(async (authToken, userRole, initialProfile = null) => {
    localStorage.setItem("inclass_token", authToken);
    localStorage.setItem("user_role", userRole);
    setToken(authToken);
    setRole(userRole);
    if (initialProfile) {
      setUser(initialProfile);
      setLoading(false);
    } else {
      await fetchProfile(authToken);
    }
  }, [fetchProfile]);

  const logout = useCallback(() => {
    localStorage.removeItem("inclass_token");
    localStorage.removeItem("user_role");
    setToken(null);
    setRole(null);
    setUser(null);
    setLoading(false);
    // Optional backend logout notification
    apiClient.post("/auth/logout").catch(() => {});
  }, []);

  const refreshProfile = useCallback(() => {
    return fetchProfile(token);
  }, [fetchProfile, token]);

  const value = {
    user,
    role,
    token,
    isAuthenticated: Boolean(token && (user || role)),
    loading,
    login,
    logout,
    refreshProfile,
    setUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};

export default AuthContext;

