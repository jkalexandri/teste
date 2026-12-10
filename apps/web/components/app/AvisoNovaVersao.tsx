"use client";

// Versão nova do sistema: depois de uma atualização, a aba que ficou aberta continua com o código antigo e dá
// "Application error" em algumas funções (ex.: importar leads). Aqui a tela confere a versão do servidor a cada 30 s
// (e quando a aba volta a ser vista) e, se mudou, ATUALIZA SOZINHA — mas só quando é seguro, para ninguém perder o que está fazendo:
//  - a pessoa está parada há pelo menos 10 s (sem digitar, clicar ou tocar);
//  - nenhuma janela (popup) está aberta, nenhum campo de texto tem algo digitado e nenhum arquivo foi escolhido.
// Se não for seguro, fica o aviso embaixo da tela com o botão "Atualizar agora". Para nunca ficar recarregando em
// círculos, a atualização automática acontece no máximo 1 vez a cada 2 minutos.
import { useEffect, useRef, useState } from "react";

const MINHA = process.env.NEXT_PUBLIC_BUILD ?? "";
const PARADA_MS = 10_000;
const CHAVE_ULTIMA = "filapro:atualizacao-automatica";

/** Tem algo em andamento que se perderia ao recarregar? */
function temAlgoEmAndamento(): boolean {
  // Janela (popup/gaveta) aberta e VISÍVEL: algumas ficam no código da página mesmo fechadas
  const visivel = (el: Element) => { const r = (el as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden"; };
  if (Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"]')).some(visivel)) return true;
  for (const el of Array.from(document.querySelectorAll<HTMLInputElement>("textarea, input"))) {
    if (el.type === "file") { if (el.files && el.files.length) return true; continue; }
    if (["checkbox", "radio", "button", "submit", "hidden", "search"].includes(el.type)) continue;
    if (el.value && el.value.trim() !== "" && !el.disabled && !el.readOnly) return true; // texto digitado (rascunho)
  }
  return false;
}

export default function AvisoNovaVersao() {
  const [nova, setNova] = useState(false);
  const ultimaAcao = useRef(Date.now());

  // Quando foi a última vez que a pessoa mexeu na tela
  useEffect(() => {
    const marca = () => { ultimaAcao.current = Date.now(); };
    const evs = ["keydown", "pointerdown", "touchstart", "wheel", "input"] as const;
    evs.forEach((e) => window.addEventListener(e, marca, { passive: true }));
    return () => evs.forEach((e) => window.removeEventListener(e, marca));
  }, []);

  // Confere a versão do servidor
  useEffect(() => {
    if (!MINHA) return;
    let vivo = true;
    const conferir = () => {
      if (document.hidden) return;
      fetch("/api/versao", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (vivo && d && typeof d.build === "string" && d.build && d.build !== MINHA) setNova(true); })
        .catch(() => undefined); // site reiniciando ou sem rede: tenta de novo depois
    };
    const t = setInterval(conferir, 30_000);
    document.addEventListener("visibilitychange", conferir);
    return () => { vivo = false; clearInterval(t); document.removeEventListener("visibilitychange", conferir); };
  }, []);

  // Com versão nova: atualiza sozinho quando for seguro
  useEffect(() => {
    if (!nova) return;
    const tentar = () => {
      let ultima = 0;
      try { ultima = Number(sessionStorage.getItem(CHAVE_ULTIMA) ?? 0); } catch { /* sem armazenamento: segue */ }
      if (Date.now() - ultima < 120_000) return; // já atualizou há pouco: deixa o botão
      if (Date.now() - ultimaAcao.current < PARADA_MS) return; // a pessoa está usando
      if (temAlgoEmAndamento()) return;
      try { sessionStorage.setItem(CHAVE_ULTIMA, String(Date.now())); } catch { /* ignora */ }
      window.location.reload();
    };
    const t = setInterval(tentar, 3_000);
    tentar();
    return () => clearInterval(t);
  }, [nova]);

  if (!nova) return null;
  return (
    <div className="fixed left-0 right-0 bottom-3 z-[90] flex justify-center px-3 pointer-events-none" data-testid="aviso-nova-versao">
      <div className="card pointer-events-auto flex items-center gap-3 px-3.5 py-2.5 max-w-[460px] w-full" role="status" style={{ boxShadow: "0 8px 28px rgba(0,0,0,.28)" }}>
        <p className="flex-1 text-[12.5px] font-semibold leading-snug">Há uma versão nova do sistema. A página atualiza sozinha quando você parar de usar.</p>
        <button type="button" className="btn-primary !py-1.5 !px-3 text-[12.5px] whitespace-nowrap" data-testid="atualizar-agora" onClick={() => window.location.reload()}>Atualizar agora</button>
      </div>
    </div>
  );
}
