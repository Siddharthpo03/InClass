import React, { createContext, useContext, useEffect, useState } from "react";

const ThemeContext = createContext(null);

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
};

export const ThemeProvider = ({ children }) => {
  const getInitialTheme = () => {
    if (typeof window === "undefined") {
      return false;
    }

    const savedTheme = localStorage.getItem("inclass-theme");
    const prefersDark = window.matchMedia(
      "(prefers-color-scheme: dark)",
    ).matches;

    return savedTheme !== null ? savedTheme === "dark" : prefersDark;
  };

  const [isDarkMode, setIsDarkMode] = useState(getInitialTheme);

  useEffect(() => {
    applyTheme(isDarkMode);
  }, [isDarkMode]);

  // Follow the device's light/dark setting live, until the person picks one
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return undefined;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (event) => {
      if (localStorage.getItem("inclass-theme") === null) setIsDarkMode(event.matches);
    };
    media.addEventListener?.("change", onChange);
    return () => media.removeEventListener?.("change", onChange);
  }, []);

  const applyTheme = (dark) => {
    const htmlElement = document.documentElement;
    const bodyElement = document.body;
    if (dark) {
      htmlElement.classList.add("dark");
      htmlElement.setAttribute("data-theme", "dark");
      bodyElement?.classList.add("darkMode");
    } else {
      htmlElement.classList.remove("dark");
      htmlElement.setAttribute("data-theme", "light");
      bodyElement?.classList.remove("darkMode");
    }
  };

  const toggleTheme = () => {
    setIsDarkMode((prev) => {
      const newValue = !prev;
      localStorage.setItem("inclass-theme", newValue ? "dark" : "light");
      applyTheme(newValue);
      return newValue;
    });
  };

  return (
    <ThemeContext.Provider value={{ isDarkMode, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export default ThemeContext;