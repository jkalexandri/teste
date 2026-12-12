"use client";

// Aba "Funil" dos leads (layout 2, decisão #366): uma coluna por etapa; arrastar o cartão para outra coluna muda o status
// (mesmas regras da lista: quem pediu para sair só volta com confirmação e só Admin/Individual/Super Admin reativa).
// Cada coluna mostra os leads mais recentes; "Ver todos" abre a Lista já filtrada por aquele status.
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { FotoLead } from "@/components/app/FotoLead";
import RolagemTopo from "@/components/app/RolagemTopo";
import { STATUS_LEAD, type StatusLeadId } from "@/lib/leads-status";
import { mudarStatusLead } from "./actions";
import PainelLead from "./PainelLead";
import { PONTO_STATUS, TEMPERATURA, type LinhaTabela, type Perfil, type Pode } from "./tipos";

const ETAPAS: StatusLeadId[] = ["NOVO", "EM_CONVERSA", "QUALIFICADO", "OBJECAO", "VENDA_CONCLUIDA"];
const FORA: StatusLeadId[] = ["BLOQUEADO_24H", "PEDIU_SAIR"];

export type ColunaFunil = { status: StatusLeadId; total: number; leads: LinhaTabela[]; verTodos: string };

function Cartao({ l, aberto, toque, onAbrir, onArrastar }: { l: LinhaTabela; aberto: boolean; /** Tela de toque: o cartão não é "arrastável" (o arrastar do navegador atrapalhava a rolagem) */ toque: boolean; onAbrir: () => void; onArrastar: (id: string | null) => void }) {
  const t = l.qualificacao ? TEMPERATURA[l.qualificacao] : null;
  return (
    <button type="button" draggable={!toque} data-codigo={l.codigo} data-testid="cartao-lead" aria-label={`Lead ${l.nome || l.codigo}`} onClick={onAbrir}
      onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", l.id); onArrastar(l.id); }} onDragEnd={() => onArrastar(null)}
      className="card p-2.5 grid gap-1.5 text-left w-full min-w-0 cursor-grab active:cursor-grabbing"
      style={{ opacity: l.ativo ? 1 : 0.55, borderColor: aberto ? "var(--primary)" : undefined, boxShadow: aberto ? "0 0 0 2px var(--primary-soft)" : undefined }}>
      <span className="flex items-center gap-2 min-w-0"><FotoLead leadId={l.id} temFoto={l.temFoto} nome={l.nome} tamanho={26} /><b className="text-[13px] truncate">{l.nome || "(sem nome)"}</b></span>
      <span className="flex justify-between gap-2 text-[11.5px]" style={{ color: "var(--muted)" }}><span>{l.telefoneFmt}</span><span>{l.codigo}</span></span>
      {l.qualificacaoMotivo && <span className="text-[12px] leading-snug line-clamp-2">{l.qualificacaoMotivo}</span>}
      <span className="flex flex-wrap gap-1.5 items-center">
        {t && <span className="chip" style={{ background: t.fundo, color: t.cor }}>{t.rotulo}</span>}
        <span className="chip" style={{ background: "var(--surface-3)", color: "var(--muted)" }}>{l.pacote}</span>
        {!l.ativo && <span className="chip" style={{ background: "var(--surface-3)", color: "var(--muted)" }}>Inativo</span>}
      </span>
    </button>
  );
}

export default function FunilLeads({ colunas, perfil, pode, sdrLiberado, mostraDono, mostraConta, limite }: {
  colunas: ColunaFunil[]; perfil: Perfil; pode: Pode; sdrLiberado: boolean; mostraDono: boolean; mostraConta: boolean; limite: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const [, iniciar] = useTransition();
  const [aberto, setAberto] = useState<string | null>(null);
  // Tela de toque (ponteiro "grosso"): sem arrastar do navegador e sem barra espelho, para a rolagem fluir
  const [toque, setToque] = useState(false);
  useEffect(() => setToque(window.matchMedia("(pointer: coarse)").matches), []);
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [alvo, setAlvo] = useState<StatusLeadId | null>(null);
  const todos = colunas.flatMap((c) => c.leads);
  const atual = todos.find((l) => l.id === aberto) ?? null;

  function soltar(id: string, novo: StatusLeadId) {
    setAlvo(null); setArrastando(null);
    const l = todos.find((x) => x.id === id);
    if (!l || l.status === novo) return;
    if (!pode.mudarStatus) { toast("Você não pode mudar o status.", "erro"); return; }
    let confirmar = false;
    if (l.status === "PEDIU_SAIR") {
      if (!pode.desfazerSaida) { toast("Este lead pediu para sair. Só o Admin da Empresa ou o usuário Individual pode reativá-lo.", "erro"); return; }
      if (!window.confirm(`O lead ${l.codigo} pediu para sair e está bloqueado. Reativar mesmo assim? Ele volta a poder receber campanhas e mensagens.`)) return;
      confirmar = true;
    }
    iniciar(async () => { const r = await mudarStatusLead(l.id, novo, confirmar); toast(r.mensagem, r.ok ? "ok" : "erro"); router.refresh(); });
  }

  // Função (e não componente interno): assim a coluna não é recriada a cada arrasto, o que cancelaria o arrastar
  const coluna = (c: ColunaFunil) => (
    <section key={c.status} data-status={c.status} aria-label={STATUS_LEAD[c.status].rotulo} data-testid="coluna-funil"
      onDragOver={(e) => { if (arrastando) { e.preventDefault(); setAlvo(c.status); } }} onDragLeave={() => setAlvo((a) => (a === c.status ? null : a))}
      onDrop={(e) => { e.preventDefault(); soltar(e.dataTransfer.getData("text/plain") || arrastando || "", c.status); }}
      className="rounded-2xl p-2 min-w-0 border-2" style={{ background: alvo === c.status ? "var(--primary-soft)" : "var(--surface-3)", borderColor: alvo === c.status ? "var(--primary)" : "transparent" }}>
      <div className="flex items-center justify-between px-1.5 pt-1 pb-2.5">
        <h2 className="font-display font-bold text-[13.5px] flex items-center gap-2"><i className="w-2.5 h-2.5 rounded-full" style={{ background: PONTO_STATUS[c.status] }} />{STATUS_LEAD[c.status].rotulo}</h2>
        <b className="font-display text-[12.5px] rounded-full px-2.5 py-0.5 tabular-nums" style={{ background: "var(--card, #fff)" }} title="Total de leads da etapa">{c.total.toLocaleString("pt-BR")}</b>
      </div>
      {FORA.includes(c.status) && <p className="px-1.5 pb-2 -mt-1.5 text-[11.5px]" style={{ color: "var(--muted)" }}>Não recebem campanhas agora</p>}
      <div className="grid gap-2">
        {c.leads.length === 0 && <p className="text-[12px] text-center py-3" style={{ color: "var(--muted)" }}>Nenhum lead aqui</p>}
        {c.leads.map((l) => <Cartao key={l.id} l={l} toque={toque} aberto={l.id === aberto} onAbrir={() => setAberto(l.id)} onArrastar={setArrastando} />)}
        {c.total > c.leads.length && (
          <Link href={c.verTodos} className="rounded-xl border border-dashed text-center py-2 text-[12px] font-semibold" style={{ color: "var(--muted)" }} data-testid="ver-todos">Ver todos os {c.total.toLocaleString("pt-BR")} na Lista →</Link>
        )}
      </div>
    </section>
  );

  return (
    <div className="grid gap-3.5 min-w-0" data-testid="conteudo-funil">
      <p className="help">Arraste o cartão para a coluna da etapa para mudar o status. Cada coluna mostra os {limite} leads mais recentes. Role para o lado para ver Bloqueado 24h e Pediu para sair.</p>
      <RolagemTopo className="grid grid-flow-col auto-cols-[minmax(250px,1fr)] max-sm:auto-cols-[82%] gap-2.5 overflow-x-auto pb-2 items-start funil-rolagem" classeBarra="-mb-2" testid="quadro-funil">
        {/* As 5 etapas e, no fim (à direita), as que não recebem campanhas: Bloqueado 24h e Pediu para sair */}
        {[...ETAPAS, ...FORA].map((st) => colunas.find((c) => c.status === st)).filter((c): c is ColunaFunil => !!c).map((c) => coluna(c))}
      </RolagemTopo>

      {atual && (
        <>
          <div className="fixed inset-0 z-40" style={{ background: "rgba(10,20,15,.45)" }} onClick={() => setAberto(null)} aria-hidden />
          <aside className="fixed top-0 right-0 bottom-0 z-50 w-[min(400px,100%)] overflow-y-auto p-4" style={{ background: "var(--card, #fff)", boxShadow: "-10px 0 30px rgba(0,0,0,.18)" }} role="dialog" aria-label={`Lead ${atual.nome || atual.codigo}`}>
            <PainelLead l={atual} pode={pode} perfil={perfil} sdrLiberado={sdrLiberado} mostraDono={mostraDono} mostraConta={mostraConta} onFechar={() => setAberto(null)} />
          </aside>
        </>
      )}
    </div>
  );
}
