"use client";

// Conversas compartilhadas com o Admin da Empresa (decisão #371): lista dos leads que os usuários compartilharam por um tempo.
// Clicar abre a conversa num popup, somente leitura e ao vivo. Quando o tempo acaba, o popup avisa e o lead sai da lista.
import { useCallback, useEffect, useRef, useState } from "react";

type Item = { id: string; leadNome: string; codigo: string; usuarioNome: string; minutos: number; restanteSeg: number };
type Msg = { id: string; autor: "LEAD" | "IA" | "USUARIO" | "CAMPANHA"; texto: string; tipo: string; arquivoNome: string | null; criadoEm: string };
type Conversa = { lead: { nome: string; telefone: string; codigo: string }; usuarioNome: string; restanteSeg: number; mensagens: Msg[] };

const AUTOR = { LEAD: "", IA: "IA", USUARIO: "Usuário", CAMPANHA: "Campanha" } as const;
const TIPO: Record<string, string> = { imagem: "📷 Imagem", audio: "🎤 Áudio", video: "🎬 Vídeo", documento: "📄 Documento", outro: "Mensagem" };

/** 7:05 */
function mmss(seg: number) {
  const s = Math.max(0, Math.floor(seg));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Contagem regressiva na tela a partir do que o servidor informou (o servidor é quem manda: a cada consulta o valor é refeito) */
function useRestante(inicial: number | null) {
  const [t0, setT0] = useState<{ seg: number; em: number } | null>(inicial === null ? null : { seg: inicial, em: Date.now() });
  const [, forcar] = useState(0);
  useEffect(() => { setT0(inicial === null ? null : { seg: inicial, em: Date.now() }); }, [inicial]);
  useEffect(() => { const t = setInterval(() => forcar((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  return t0 === null ? null : Math.max(0, t0.seg - (Date.now() - t0.em) / 1000);
}

function Restam({ seg }: { seg: number | null }) {
  const r = useRestante(seg);
  return <>{r === null ? "—" : mmss(r)}</>;
}

export default function CompartilhadasAdmin() {
  const [itens, setItens] = useState<Item[] | null>(null);
  const [aberta, setAberta] = useState<string | null>(null);

  const ler = useCallback(async () => {
    const r = await fetch("/api/compartilhadas", { cache: "no-store" }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    if (r) setItens(r.itens);
  }, []);
  useEffect(() => {
    void ler();
    const t = setInterval(ler, 5000);
    return () => clearInterval(t);
  }, [ler]);

  return (
    <div className="mt-3" data-testid="compartilhadas">
      {itens === null ? (
        <p className="text-[13px]" style={{ color: "var(--muted)" }}>Carregando…</p>
      ) : itens.length === 0 ? (
        <div className="card p-4 text-[13px]" style={{ color: "var(--muted)" }} data-testid="compartilhadas-vazio">
          Nenhuma conversa compartilhada com você agora. Quando alguém da equipe compartilhar uma conversa, ela aparece aqui por 5, 10 ou 30 minutos — o tempo começa a contar quando ela aparece para você.
        </div>
      ) : (
        <div className="card overflow-hidden">
          <ul>
            {itens.map((i) => (
              <li key={i.id} style={{ borderBottom: "1px solid var(--border)" }}>
                <button type="button" className="w-full text-left px-4 py-3 flex items-center gap-3" onClick={() => setAberta(i.id)} data-testid="item-compartilhado">
                  <span className="w-9 h-9 rounded-full inline-flex items-center justify-center font-bold shrink-0" style={{ background: "var(--primary-soft)", color: "var(--primary)" }}>{(i.leadNome[0] ?? "?").toUpperCase()}</span>
                  <span className="min-w-0 flex-1">
                    <b className="text-[14px] block truncate">{i.leadNome}</b>
                    <span className="text-[12px]" style={{ color: "var(--muted)" }}>Compartilhado por {i.usuarioNome} • {i.codigo}</span>
                  </span>
                  <span className="chip !text-[12px] shrink-0" style={{ background: "#fff7e0", color: "#8a5a00" }}>Restam <Restam seg={i.restanteSeg} /></span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {aberta && <Popup id={aberta} aoFechar={() => { setAberta(null); void ler(); }} />}
    </div>
  );
}

/** Conversa compartilhada, somente leitura, atualizada a cada 4 s */
function Popup({ id, aoFechar }: { id: string; aoFechar: () => void }) {
  const [c, setC] = useState<Conversa | null>(null);
  const [encerrada, setEncerrada] = useState(false);
  const fim = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let vivo = true;
    const ler = async () => {
      const r = await fetch(`/api/compartilhadas/${id}`, { cache: "no-store" }).catch(() => null);
      if (!vivo || !r) return;
      if (r.status === 410 || r.status === 404) { setEncerrada(true); return; }
      if (r.ok) setC(await r.json());
    };
    void ler();
    const t = setInterval(() => { if (!encerrada) void ler(); }, 4000);
    return () => { vivo = false; clearInterval(t); };
  }, [id, encerrada]);
  // Quando acaba o tempo, mostra o aviso por alguns segundos e fecha sozinho
  useEffect(() => { if (!encerrada) return; const t = setTimeout(aoFechar, 4000); return () => clearTimeout(t); }, [encerrada, aoFechar]);
  useEffect(() => { const el = fim.current?.parentElement; if (el) el.scrollTop = el.scrollHeight; }, [c?.mensagens.length]);
  const restante = useRestante(c ? c.restanteSeg : null);
  // O contador chegou em zero antes da próxima consulta: encerra na hora
  useEffect(() => { if (restante !== null && restante <= 0 && !encerrada) setEncerrada(true); }, [restante, encerrada]);

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,.55)" }} role="dialog" aria-modal="true" aria-label="Conversa compartilhada" data-testid="popup-compartilhada">
      <div className="card w-full max-w-[640px] max-h-[88vh] flex flex-col overflow-hidden" style={{ background: "var(--surface, #fff)" }}>
        <div className="px-4 py-3 flex items-center gap-3" style={{ borderBottom: "1px solid var(--border)" }}>
          <div className="min-w-0 flex-1">
            <b className="text-[15px] block truncate">{c?.lead.nome ?? "Conversa compartilhada"}</b>
            <span className="text-[12px]" style={{ color: "var(--muted)" }}>{c ? `${c.lead.telefone} • compartilhada por ${c.usuarioNome} • somente leitura` : "Carregando…"}</span>
          </div>
          {!encerrada && c && <span className="chip !text-[12px]" style={{ background: "#fff7e0", color: "#8a5a00" }} data-testid="popup-restam">Restam {restante === null ? "—" : mmss(restante)}</span>}
          <button type="button" className="btn-ghost !py-1 !px-3" onClick={aoFechar} aria-label="Fechar">✕</button>
        </div>
        {encerrada ? (
          <p className="p-6 text-center text-[14px] font-bold" data-testid="popup-encerrado">Compartilhamento encerrado. Esta conversa não está mais disponível para você.</p>
        ) : (
          <div className="flex-1 min-h-[240px] overflow-y-auto p-3 space-y-2 cm-papel">
            {c?.mensagens.map((m) => {
              const doLead = m.autor === "LEAD";
              return (
                <div key={m.id} className={`flex ${doLead ? "justify-start" : "justify-end"}`}>
                  <div className={`max-w-[80%] rounded-xl px-3 py-2 text-[14px] shadow-sm ${doLead ? "bolha-recebida cm-lead" : "cm-eu"}`} style={doLead ? undefined : { background: m.autor === "IA" ? "#e7f8ef" : "#dcf8c6", color: "#13221a" }}>
                    {!doLead && <p className="text-[11px] font-bold mb-0.5" style={{ color: "var(--primary-dark)" }}>{AUTOR[m.autor]}</p>}
                    {m.tipo !== "texto" && <p className="text-[13px] font-bold">{TIPO[m.tipo] ?? "Arquivo"}{m.arquivoNome ? `: ${m.arquivoNome}` : ""}</p>}
                    {m.texto && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.texto}</p>}
                    <p className="text-[11px] text-right mt-0.5" style={{ color: "#5b6b62" }}>{new Date(m.criadoEm).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</p>
                  </div>
                </div>
              );
            })}
            <div ref={fim} />
          </div>
        )}
      </div>
    </div>
  );
}
