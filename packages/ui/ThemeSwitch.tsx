import React from "react";
import { Moon, Sun } from "lucide-react";
import { useLayoutEffect, useState } from "react";

const preference = "dimarak-console-theme";

export function ThemeSwitch() {
  const [dark, setDark] = useState(() => {
    if (typeof window === "undefined") return false;
    const saved = localStorage.getItem(preference);
    return saved ? saved === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  });

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    return () => {
      delete document.documentElement.dataset.theme;
    };
  }, [dark]);

  function toggle() {
    localStorage.setItem(preference, dark ? "light" : "dark");
    setDark(!dark);
  }

  return (
    <button
      className="theme-switch"
      role="switch"
      aria-checked={dark}
      aria-label="Dark mode"
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={toggle}
    >
      <Sun size={16} />
      <Moon size={16} />
    </button>
  );
}
