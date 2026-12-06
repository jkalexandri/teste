"use client";

// Painel de Atendimento do SDR (decisão #317): 4 telas fixas no espaço, mas SEM lead fixo em cada uma.
// Toda conversa em atendimento ocupa uma tela livre (e permanece nela enquanto estiver ativa, para não "pular");
// sem atendimento, a tela fica vazia. Atualiza sozinho a cada 3 segundos.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Marcas } from "@/components/app/MarcasEntrega";
import { formatarTelefone } from "@/lib/telefone";
import { ROTULO_STATUS_SDR } from "@/lib/sdr-leads-status";
import type { AtendimentoAoVivo, PainelAoVivo } from "@/lib/sdr-atendimento";

const TELAS = 4;
const COR = { 1: "#7a1f74", 2: "#2e7d1f" } as const;
const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

export default function PainelAtendimento({ inicial }: { inicial: PainelAoVivo }) {
  const [dados, setDados] = useState(inicial);
  const [falhou, setFalhou] = useState(false);
  // Em qual das 4 telas cada lead está (posição estável enquanto ele estiver em atendimento)
  const posicoes = useRef<Record<string, number>>({});

  useEffect(() => {
    let vivo = true;
    async function buscar() {
      try {
        const r = await fetch("/api/sdr/atendimento", { cache: "no-store" });
        if (!r.ok) throw new Error();
        const j = (await r.json()) as PainelAoVivo;
        if (vivo) { setDados(j); setFalhou(false); }
      } catch { if (vivo) setFalhou(true); }
    }
    const t = setInterval(buscar, 3000);
    return () => { vivo = false; clearInterval(t); };
  }, []);

  // Distribui as conversas nas telas livres
  const ativos = new Set(dados.itens.map((i) => i.leadId));
  for (const id of Object.keys(posicoes.current)) if (!ativos.has(id)) delete posicoes.current[id];
  const ocupadas = new Set(Object.values(posicoes.current));
  for (const i of dados.itens) {
    if (posicoes.current[i.leadId] !== undefined) continue;
    const livre = [...Array(TELAS).keys()].find((n) => !ocupadas.has(n));
    if (livre !== undefined) { posicoes.current[i.leadId] = livre; ocupadas.add(livre); }
  }
  const telas: (AtendimentoAoVivo | null)[] = [...Array(TELAS).keys()].map((n) => dados.itens.find((i) => posicoes.current[i.leadId] === n) ?? null);
  const fora = dados.total - dados.itens.length;

  return (
    <div className="mt-3" data-testid="painel-atendimento">
      <div className="flex flex-wrap items-center gap-3 text-[12.5px] mb-2">
        <span className="chip" style={{ background: falhou ? "#fef3f2" : "#e6f6ec", color: falhou ? "#b42318" : "#067647" }} data-testid="estado-ao-vivo">{falhou ? "Sem conexão com o servidor" : "● Ao vivo"}</span>
        <span data-testid="total-atendimento"><b>{dados.total}</b> em atendimento agora</span>
        {fora > 0 && <Link href="/sdr/leads" className="underline" data-testid="mais-atendimentos">+{fora} fora das 4 telas (ver Leads)</Link>}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {telas.map((t, n) => (t ? <Tela key={t.leadId} a={t} /> : <Vazia key={`v${n}`} n={n + 1} />))}
      </div>
    </div>
  );
}

function Vazia({ n }: { n: number }) {
  return (
    <div className="rounded-[22px] border-2 border-dashed border-[var(--border)] bg-white/50 min-h-[300px] flex items-center justify-center text-[var(--muted)] text-[13px]" data-testid="tela-vazia">
      Tela {n} livre
    </div>
  );
}

function Tela({ a }: { a: AtendimentoAoVivo }) {
  const fim = useRef<HTMLDivElement>(null);
  const caixa = useRef<HTMLDivElement>(null);
  // Rola para a última mensagem a cada atualização
  useEffect(() => { if (caixa.current) caixa.current.scrollTop = caixa.current.scrollHeight; }, [a.mensagens.length, a.ultima]);
  const cor = COR[a.whatsapp];
  return (
    <div className="rounded-[22px] overflow-hidden border border-[var(--border)] bg-white flex flex-col min-h-[300px]" data-testid={`tela-${a.nome}`}>
      <Link href={`/sdr/leads/${a.leadId}`} className="px-3 py-2.5 flex items-center gap-2.5 text-white" style={{ background: "#075e54" }}>
        <span className="w-8 h-8 rounded-full bg-white text-[#075e54] font-extrabold flex items-center justify-center">{(a.nome || "?").charAt(0).toUpperCase()}</span>
        <span className="min-w-0">
          <span className="block font-bold text-[13.5px] truncate">{a.nome || "(sem nome)"} - {ROTULO_STATUS_SDR[a.status] ?? a.status}</span>
          <span className="block text-[11px] opacity-80 truncate">{/^\d{10,15}$/.test(a.telefone) ? formatarTelefone(a.telefone) : a.telefone} · {a.acao}</span>
        </span>
      </Link>
      <div ref={caixa} className="flex-1 overflow-y-auto p-3 flex flex-col gap-1.5 max-h-[340px]" style={{ background: "#fff" }}>
        {a.mensagens.map((m) => (
          <div key={m.id} className={`max-w-[78%] rounded-lg px-2.5 py-1.5 text-[12.5px] border ${m.de === "lead" ? "self-start bg-white border-[var(--border)]" : "self-end"}`} style={m.de === "lead" ? undefined : { background: "#dcf8c6", borderColor: "#cfe9bf" }}>
            <div className="whitespace-pre-wrap break-words">{m.texto}</div>
            <div className="text-[10px] text-right mt-0.5" style={{ color: "#667781" }}>{hora(m.hora)}{m.de !== "lead" && <Marcas n={m.entrega} />}</div>
          </div>
        ))}
        <div ref={fim} />
      </div>
      <div className="px-4 pb-3 pt-1" style={{ color: cor }} data-testid="rotulo-whatsapp" data-whatsapp={a.whatsapp}>
        <div className="font-extrabold text-[17px] underline decoration-wavy decoration-red-400/0">Whatsapp {a.whatsapp}</div>
        <div className="text-[15px]">{a.numeroWhatsapp ? formatarTelefone(a.numeroWhatsapp.replace(/\D/g, "")) : "—"}</div>
      </div>
    </div>
  );
}
