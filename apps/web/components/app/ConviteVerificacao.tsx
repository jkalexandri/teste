"use client";

// Convite discreto para ativar a verificação em duas etapas (decisão #166): só para o dono da conta que ainda não ativou.
// "Agora não" esconde por 14 dias neste navegador (conveniência de cada pessoa; o armazenamento do navegador pode falhar).
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { ShieldCheck, X } from "@/components/icons";

const CHAVE = "filapro-convite-2fa";
const DIAS_ESCONDIDO = 14;

export default function ConviteVerificacao() {
  const caminho = usePathname();
  const [visivel, setVisivel] = useState(false);
  useEffect(() => {
    try {
      const ate = Number(window.localStorage.getItem(CHAVE) || 0);
      setVisivel(Date.now() > ate);
    } catch {
      setVisivel(true);
    }
  }, []);
  if (!visivel || caminho === "/seguranca") return null;
  function esconder() {
    try { window.localStorage.setItem(CHAVE, String(Date.now() + DIAS_ESCONDIDO * 86400_000)); } catch { /* sem armazenamento: só fecha agora */ }
    setVisivel(false);
  }
  return (
    <div className="flex items-center gap-2 rounded-xl px-3 py-2 mb-3 text-[12.5px] sm:flex-wrap" style={{ background: "var(--primary-soft)", border: "1px solid var(--border)", color: "var(--primary-dark)" }} data-testid="convite-2fa">
      <ShieldCheck size={16} className="shrink-0" />
      <span className="font-semibold min-w-0 max-sm:truncate"><span className="max-sm:hidden">Proteja a sua conta: ative a verificação em duas etapas.</span><span className="sm:hidden">Ative a verificação em 2 etapas</span></span>
      <Link href="/seguranca" className="font-bold underline shrink-0">Ativar<span className="max-sm:hidden"> agora</span></Link>
      <button type="button" onClick={esconder} className="ml-auto flex items-center gap-1 font-semibold" style={{ color: "var(--muted)" }} aria-label="Agora não">
        <X size={14} /> <span className="max-sm:hidden">Agora não</span>
      </button>
    </div>
  );
}
