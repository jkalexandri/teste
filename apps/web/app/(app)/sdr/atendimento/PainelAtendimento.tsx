"use client";

// Painel de Atendimento do SDR (decisão #317): até 4 telas, SEM lead fixo em cada uma.
// Só aparecem conversas que existem: cada conversa em atendimento ocupa uma tela (e permanece no lugar enquanto estiver ativa,
// para não "pular"); não há telas vazias. Tempo real: o servidor avisa a tela na hora que algo muda (SSE), com consulta de segurança a cada 8 s.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Marcas } from "@/components/app/MarcasEntrega";
import { formatarTelefone } from "@/lib/telefone";
import { ROTULO_STATUS_SDR } from "@/lib/sdr-leads-status";
import type { AtendimentoAoVivo, PainelAoVivo } from "@/lib/sdr-atendimento";

const TELAS = 4;
const COR = { 1: "#7a1f74", 2: "#2e7d1f" } as const; // a cor é só um detalhe visual (dono: "tanto faz")
const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

export default function PainelAtendimento({ inicial }: { inicial: PainelAoVivo }) {
  const [dados, setDados] = useState(inicial);
  const [falhou, setFalhou] = useState(false);
  // Em qual das 4 telas cada lead está (posição estável enquanto ele estiver em atendimento)
  const posicoes = useRef<Record<string, number>>({});

  useEffect(() => {
    let vivo = true;
    // Tempo real: o servidor empurra cada mudança (Server-Sent Events); o navegador reconecta sozinho se cair
    const fluxo = new EventSource("/api/sdr/atendimento/ao-vivo");
    fluxo.onopen = () => { if (vivo) setFalhou(false); };
    fluxo.onmessage = (e) => { if (!vivo) return; try { setDados(JSON.parse(e.data) as PainelAoVivo); setFalhou(false); } catch { /* mensagem inválida: ignora */ } };
    fluxo.onerror = () => { if (vivo) setFalhou(true); };
    // Rede de segurança: se algum intermediário segurar o fluxo, a consulta comum (a cada 8 s) mantém a tela atualizada
    async function buscar() {
      try {
        const r = await fetch("/api/sdr/atendimento", { cache: "no-store" });
        if (r.ok && vivo) { setDados((await r.json()) as PainelAoVivo); setFalhou(false); }
      } catch { /* o fluxo mostra o estado de conexão */ }
    }
    const t = setInterval(buscar, 8000);
    return () => { vivo = false; fluxo.close(); clearInterval(t); };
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
  // Só as conversas existentes, na ordem das posições (sem telas vazias)
  const telas = dados.itens.filter((i) => posicoes.current[i.leadId] !== undefined).sort((x, y) => posicoes.current[x.leadId]! - posicoes.current[y.leadId]!);
  const fora = dados.total - dados.itens.length;

  return (
    <div className="mt-3" data-testid="painel-atendimento">
      <div className="flex flex-wrap items-center gap-3 text-[12.5px] mb-2">
        <span className="chip" style={{ background: falhou ? "#fef3f2" : "#e6f6ec", color: falhou ? "#b42318" : "#067647" }} data-testid="estado-ao-vivo">{falhou ? "Sem conexão com o servidor" : "● Ao vivo"}</span>
        <span data-testid="total-atendimento"><b>{dados.total}</b> em atendimento agora</span>
        {fora > 0 && <Link href="/sdr/leads" className="underline" data-testid="mais-atendimentos">+{fora} fora das 4 telas (ver Leads)</Link>}
      </div>
      {telas.length === 0 ? (
        <p className="help card p-4" data-testid="sem-atendimento">Nenhuma conversa em atendimento agora. Quando um lead falar com a IA, a conversa aparece aqui sozinha.</p>
      ) : (
        <div className={`grid gap-4 ${telas.length === 1 ? "grid-cols-1" : "grid-cols-1 md:grid-cols-2"}`}>
          {telas.map((t, n) => <div key={t.leadId} className={telas.length === 3 && n === 2 ? "md:col-span-2" : ""}><Tela a={t} /></div>)}
        </div>
      )}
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
