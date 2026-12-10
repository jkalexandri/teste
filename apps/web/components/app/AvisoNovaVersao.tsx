"use client";

// Aviso de versão nova: depois de uma atualização do sistema, a aba que ficou aberta continua com o código antigo
// e dá "Application error" ao usar algumas funções (ex.: importar leads). Aqui a tela confere a versão do servidor
// a cada 30 s (e quando a aba volta a ser vista) e, se mudou, mostra o botão "Atualizar agora".
// Não recarrega sozinha: a pessoa pode estar digitando ou com algo em andamento.
import { useEffect, useState } from "react";

const MINHA = process.env.NEXT_PUBLIC_BUILD ?? "";

export default function AvisoNovaVersao() {
  const [nova, setNova] = useState(false);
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
  if (!nova) return null;
  return (
    <div className="fixed left-0 right-0 bottom-3 z-[90] flex justify-center px-3 pointer-events-none" data-testid="aviso-nova-versao">
      <div className="card pointer-events-auto flex items-center gap-3 px-3.5 py-2.5 max-w-[460px] w-full" role="status" style={{ boxShadow: "0 8px 28px rgba(0,0,0,.28)" }}>
        <p className="flex-1 text-[12.5px] font-semibold leading-snug">Há uma versão nova do sistema. Atualize a página para continuar sem erros.</p>
        <button type="button" className="btn-primary !py-1.5 !px-3 text-[12.5px] whitespace-nowrap" data-testid="atualizar-agora" onClick={() => window.location.reload()}>Atualizar agora</button>
      </div>
    </div>
  );
}
