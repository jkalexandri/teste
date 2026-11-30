"use client";

// Cadeado do cofre (decisão #214): pede a senha de uso único (leads dos usuários) ou a senha de login (Número da plataforma).
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { Lock } from "@/components/icons";
import { entrarLeads, entrarPlataforma, fecharLeads, pedirSenhaLeads } from "@/app/(app)/cofre-actions";

export default function CofreCadeado({ modo, titulo, descricao, senhaPendente = false }: { modo: "leads" | "plataforma"; titulo: string; descricao: string; senhaPendente?: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const [senha, setSenha] = useState("");
  const [enviada, setEnviada] = useState(senhaPendente); // já pediu e a senha ainda vale: mostra o campo
  const [espera, setEspera] = useState(0);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => { if (espera <= 0) return; const t = setTimeout(() => setEspera((e) => e - 1), 1000); return () => clearTimeout(t); }, [espera]);

  function pedir() {
    iniciar(async () => {
      const r = await pedirSenhaLeads();
      setMsg({ ok: r.ok, texto: r.mensagem });
      if (r.ok) { setEnviada(true); setEspera(30); setSenha(""); } else if (r.aguardeSeg) setEspera(r.aguardeSeg);
    });
  }
  function entrar() {
    iniciar(async () => {
      const r = modo === "leads" ? await entrarLeads(senha) : await entrarPlataforma(senha);
      setMsg({ ok: r.ok, texto: r.mensagem });
      setSenha("");
      if (r.ok) { toast(r.mensagem, "ok"); router.refresh(); }
    });
  }

  return (
    <div className="card p-5 mt-3 max-w-xl" data-testid="cofre-cadeado" data-modo={modo}>
      <div className="flex items-center gap-2">
        <Lock size={18} />
        <b className="text-[15px]">{titulo}</b>
      </div>
      <p className="text-[12px] mt-1" style={{ color: "var(--muted)" }}>{descricao}</p>
      <form className="mt-3 flex flex-wrap gap-2 items-center" onSubmit={(e) => { e.preventDefault(); if (modo === "plataforma" || enviada || senha) entrar(); }} autoComplete="off">
        {modo === "leads" && (
          <button type="button" className="btn-ghost" disabled={pendente || espera > 0} onClick={pedir} data-testid="cofre-pedir">
            {enviada ? (espera > 0 ? `Pedir outra senha (${espera}s)` : "Pedir outra senha") : "Pedir senha"}
          </button>
        )}
        {(modo === "plataforma" || enviada) && (
          <>
            <input
              className="input !w-44" type="password" inputMode={modo === "leads" ? "numeric" : undefined} autoComplete="new-password"
              maxLength={modo === "leads" ? 6 : 200} value={senha} onChange={(e) => setSenha(e.target.value)}
              placeholder={modo === "leads" ? "Senha de 6 números" : "Sua senha de login"} aria-label={modo === "leads" ? "Senha enviada ao WhatsApp" : "Senha de login"} data-testid="cofre-senha" autoFocus
            />
            <button type="submit" className="btn-primary" disabled={pendente || !senha} data-testid="cofre-entrar">{modo === "leads" ? "Entrar" : "Liberar"}</button>
          </>
        )}
      </form>
      {msg && <p className="text-[12px] mt-2" role="status" data-testid="cofre-msg" style={{ color: msg.ok ? "#18864b" : "#b42318" }}>{msg.texto}</p>}
    </div>
  );
}

/** Faixa "acesso liberado até HH:MM" com botão para fechar; quando acaba, a tela recarrega e o cadeado volta. */
export function AcessoAberto({ ateIso, modo, rotulo }: { ateIso: string; modo: "leads" | "plataforma"; rotulo: string }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const ate = new Date(ateIso).getTime();
  const [resta, setResta] = useState(() => Math.max(0, Math.ceil((ate - Date.now()) / 1000)));
  useEffect(() => {
    const t = setInterval(() => {
      const r = Math.max(0, Math.ceil((ate - Date.now()) / 1000));
      setResta(r);
      if (r === 0) router.refresh();
    }, 1000);
    return () => clearInterval(t);
  }, [ate, router]);
  const mm = String(Math.floor(resta / 60)).padStart(2, "0"), ss = String(resta % 60).padStart(2, "0");
  return (
    <div className="flex flex-wrap items-center gap-2 text-[12px] rounded-lg px-3 py-1.5 mt-2" style={{ background: "var(--surface-3)", border: "1px solid var(--border)" }} data-testid="cofre-aberto">
      <Lock size={13} /> <span>{rotulo}: acesso liberado por mais <b data-testid="cofre-tempo">{mm}:{ss}</b></span>
      {modo === "leads" && <button className="btn-ghost !py-0.5 !px-2 !text-[11px]" disabled={pendente} onClick={() => iniciar(async () => { await fecharLeads(); router.refresh(); })}>Fechar agora</button>}
    </div>
  );
}
