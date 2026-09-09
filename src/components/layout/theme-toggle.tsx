"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "@/components/ui/icons";
import { flipTheme } from "@/lib/theme";

export function ThemeToggle() {
  const [theme, setTheme] = useState<"dark" | "light">("light");

  useEffect(() => {
    const read = () => {
      const t = document.documentElement.getAttribute("data-theme");
      setTheme(t === "light" ? "light" : "dark");
    };
    read();
    const obs = new MutationObserver(read);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => obs.disconnect();
  }, []);

  return (
    <button
      type="button"
      onClick={flipTheme}
      aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      title={theme === "dark" ? "Light mode" : "Dark mode"}
      className="icon-btn"
    >
      {theme === "dark" ? (
        <Sun className="size-[18px]" strokeWidth={1.9} />
      ) : (
        <Moon className="size-[18px]" strokeWidth={1.9} />
      )}
    </button>
  );
}
