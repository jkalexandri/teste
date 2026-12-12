"use client";

// Tema claro é o padrão; para o Super Admin o padrão é o ESCURO (decisão #202). A preferência escolhida pelo botão fica salva no navegador e vale sempre.
// O botão lua/sol aplica o tema na tela inteira (atributo data-theme no <html>).
import { useEffect, useRef, useState } from "react";

export type Theme = "light" | "dark";
import { THEME_KEY } from "./theme-key";

// Grava o tema também num cookie, para o servidor já entregar a primeira tela no tema certo (sem piscar).
function gravarCookie(t: Theme) {
  try {
    document.cookie = `${THEME_KEY}=${t}; path=/; max-age=31536000; samesite=lax`;
  } catch {
    /* ignora */
  }
}

export function useTheme(padrao: Theme = "light", inicial?: Theme) {
  // O estado já começa no tema que o servidor calculou; assim a primeira pintura não troca de tema.
  const [theme, setTheme] = useState<Theme>(inicial ?? padrao);
  // Só escreve o atributo depois de ler o tema salvo, para não sobrescrever com o padrão.
  const lido = useRef(false);

  // Lê a preferência salva ao abrir a página; sem preferência salva, vale o padrão do perfil.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      const t: Theme = saved === "dark" || saved === "light" ? saved : padrao;
      setTheme(t);
      gravarCookie(t);
    } catch {
      setTheme(padrao);
    }
    lido.current = true;
  }, [padrao]);

  useEffect(() => {
    if (!lido.current) return;
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  function toggleTheme() {
    const next: Theme = theme === "light" ? "dark" : "light";
    setTheme(next);
    gravarCookie(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      /* ignora */
    }
  }

  return { theme, toggleTheme };
}
