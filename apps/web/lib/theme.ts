"use client";

// Tema claro é o padrão; para o Super Admin o padrão é o ESCURO (decisão #202). A preferência escolhida pelo botão fica salva no navegador e vale sempre.
// O botão lua/sol aplica o tema na tela inteira (atributo data-theme no <html>).
import { useEffect, useState } from "react";

export type Theme = "light" | "dark";
import { THEME_KEY } from "./theme-key";

export function useTheme(padrao: Theme = "light") {
  const [theme, setTheme] = useState<Theme>(padrao);

  // Lê a preferência salva ao abrir a página; sem preferência salva, vale o padrão do perfil.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      setTheme(saved === "dark" || saved === "light" ? saved : padrao);
    } catch {
      setTheme(padrao);
    }
  }, [padrao]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  function toggleTheme() {
    const next: Theme = theme === "light" ? "dark" : "light";
    setTheme(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      /* ignora */
    }
  }

  return { theme, toggleTheme };
}
