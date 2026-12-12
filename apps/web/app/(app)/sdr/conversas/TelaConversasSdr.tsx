"use client";

// Conversas IA do SDR (decisão #361), no mesmo modelo das Conversas IA do FilaPro: lista à esquerda e a conversa à direita.
// Só acompanhamento: não há caixa de escrever. O único controle é "Assumir conversa" (para a IA) e "Devolver para a IA".
// Atualiza sozinha a cada 5 s para mostrar as mensagens novas e as respostas da IA.
import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { FotoLead } from "@/components/app/FotoLead";
import { BalaoAudio } from "@/components/app/BalaoAudio";
import { Marcas } from "@/components/app/MarcasEntrega";
import { COR_STATUS_SDR, ROTULO_STATUS_SDR } from "@/lib/sdr-leads-status";
import { marcarAudioSdrOuvido } from "../leads/actions";
import { assumirConversaSdr, devolverConversaSdr } from "./actions";

type Item = {
  id: string; nome: string; telefone: string; status: string; iaPausada: boolean; quando: string; responsavel: string | null;
  ultima: { texto: string; tipo: string; de: "lead" | "ia"; entrega: number } | null;
};
type Aberto = {
  id: string; nome: string; telefone: string; status: string; iaPausada: boolean; iaPausaMotivo: string | null; acao: string; responsavel: string;
  whatsapp: 1 | 2; transferido: boolean;
};
type Msg = { id: string; de: "lead" | "ia" | "sistema"; texto: string; tipo: string; arquivoId: string | null; voz: boolean; audioSeg: number | null; ouvido: boolean; entrega: number; criadoEm: string };

const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
/** Data na lista, igual ao WhatsApp: hoje = hora; ontem = "Ontem"; antes disso = dia/mês/ano */
const dataLista = (iso: string) => {
  const d = new Date(iso), hoje = new Date();
  const dia = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dif = Math.round((dia(hoje) - dia(d)) / 86400000);
  if (dif <= 0) return hora(iso);
  if (dif === 1) return "Ontem";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
};
const previa = (u: Item["ultima"]) => (!u ? "" : `${u.de === "ia" ? "IA: " : ""}${u.tipo === "audio" ? "🎤 Áudio" : u.texto}`);

function ChipStatus({ s }: { s: string }) {
  const c = COR_STATUS_SDR[s] ?? { bg: "#eef2f0", fg: "#51615a" };
  return <span className="chip !text-[11px] !py-0.5" style={{ background: c.bg, color: c.fg }} data-testid="status-sdr-conversa">{ROTULO_STATUS_SDR[s] ?? s}</span>;
}

export default function TelaConversasSdr(p: {
  filtros: { status: string; q: string; ver: string }; pausadasTotal: number; dono: boolean;
  lista: Item[]; aberto: Aberto | null; mensagens: Msg[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const [busca, setBusca] = useState(p.filtros.q);
  const fim = useRef<HTMLDivElement>(null);
  const a = p.aberto;

  // Atualiza a cada 5 s (mensagens novas e respostas da IA)
  useEffect(() => {
    const t = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(t);
  }, [router]);
  // Abre (e recebe mensagem nova) mostrando a mais recente; rola só a área das mensagens
  useEffect(() => {
    const area = fim.current?.parentElement;
    if (area) area.scrollTop = area.scrollHeight;
  }, [a?.id, p.mensagens.length]);

  const ir = (mudar: Record<string, string>) => {
    const q = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(mudar)) if (v) q.set(k, v); else q.delete(k);
    router.push(`${pathname}?${q.toString()}`);
  };
  // Apagou a pesquisa: volta sozinho para a lista completa
  useEffect(() => {
    if (busca.trim() === "" && p.filtros.q) ir({ q: "" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busca]);
  const rodar = (acao: () => Promise<{ ok: boolean; mensagem: string }>) =>
    iniciar(async () => {
      const r = await acao();
      toast(r.mensagem, r.ok ? "ok" : "erro");
      router.refresh();
    });

  const pilulas = (
    <div className="flex flex-wrap gap-2 mt-2" role="tablist" aria-label="Mostrar conversas" data-testid="botoes-ver-sdr">
      {([["todos", "Todos", ""], ["pausadas", `IA pausada${p.pausadasTotal ? ` (${p.pausadasTotal})` : ""}`, "pausadas"]] as const).map(([k, rotulo, valor]) => {
        const ativo = p.filtros.ver === valor;
        return (
          <button key={k} type="button" role="tab" aria-selected={ativo} data-testid={`botao-sdr-${k}`} onClick={() => ir({ ver: valor })}
            className="rounded-full px-2.5 text-[13px] font-bold whitespace-nowrap max-md:py-1 max-md:text-[14px]"
            style={{ border: `1px solid ${ativo ? "var(--primary)" : "var(--border)"}`, background: ativo ? "var(--primary-soft)" : "transparent", color: ativo ? "var(--primary)" : "inherit" }}>{rotulo}</button>
        );
      })}
    </div>
  );

  return (
    <div className="flex flex-col min-h-[420px] mt-3 h-[calc(100dvh-220px)]" data-testid="area-conversas-sdr">
      <div className="card p-3 flex flex-wrap items-center gap-2 shrink-0">
        <form className="flex gap-2 flex-1 min-w-[200px]" onSubmit={(e) => { e.preventDefault(); ir({ q: busca.trim() }); }}>
          <input className="input !py-1.5" placeholder="Buscar por nome ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar conversa" data-testid="busca-sdr" />
          <button className="btn-ghost !py-1.5">Buscar</button>
        </form>
        <select className="input !py-1.5 !w-auto max-md:!w-full" value={p.filtros.status} onChange={(e) => ir({ status: e.target.value })} aria-label="Filtrar por status">
          <option value="">Todos os status</option>
          {Object.entries(ROTULO_STATUS_SDR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <div className="shrink-0 px-1">{pilulas}</div>

      <div className="card mt-3 flex-1 min-h-0 grid grid-rows-[minmax(0,1fr)] max-md:grid-cols-[minmax(0,1fr)] md:grid-cols-[320px_1fr] overflow-hidden">
        {/* Lista de conversas */}
        <aside className={`${a ? "hidden md:flex" : "flex"} flex-col min-h-0`} style={{ borderRight: "1px solid var(--border)" }}>
          {p.lista.length === 0 ? (
            <p className="text-[13px] p-4" style={{ color: "var(--muted)" }}>Nenhuma conversa ainda. Elas aparecem quando a IA faz o primeiro contato com um lead.</p>
          ) : (
            <ul className="overflow-y-auto flex-1" data-testid="lista-conversas-sdr">
              {p.lista.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => ir({ lead: c.id })} className="w-full text-left px-3 py-2.5 max-md:py-3 flex gap-2 max-md:gap-3" data-testid="conversa-sdr-item"
                    style={{ borderBottom: "1px solid var(--border)", background: a?.id === c.id ? "var(--primary-soft)" : undefined }}>
                    <FotoLead leadId={c.id} temFoto={false} nome={c.nome} tamanho={38} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <b className="text-[14px] max-md:text-[16px] truncate min-w-0">{c.nome || c.telefone}</b>
                        {c.iaPausada && <span className="text-[11px] font-bold shrink-0 whitespace-nowrap" style={{ color: "#b54708" }} data-testid="ia-pausada-lista">IA pausada</span>}
                      </div>
                      <p className="text-[13px] max-md:text-[14px] flex items-center min-w-0" style={{ color: "var(--muted)" }}>
                        {c.ultima && c.ultima.de === "ia" && <span className="shrink-0 mr-1 -ml-1"><Marcas n={c.ultima.entrega} /></span>}
                        <span className="truncate">{previa(c.ultima)}</span>
                      </p>
                      <div className="flex items-center gap-1.5 mt-0.5"><ChipStatus s={c.status} />{c.responsavel && <span className="text-[11px]" style={{ color: "var(--muted)" }}>Responsável: {c.responsavel}</span>}</div>
                    </div>
                    <span className="text-[11px] max-md:text-[12px] whitespace-nowrap shrink-0" style={{ color: "var(--muted)" }}>{dataLista(c.quando)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        {/* Conversa aberta */}
        {a ? (
          <div className="flex flex-col min-h-0" data-testid="conversa-sdr">
            <div className="px-3 py-2 flex flex-wrap items-center gap-2" style={{ borderBottom: "1px solid var(--border)" }}>
              <button type="button" className="btn-ghost !py-1 !px-2 md:hidden !border-0 !bg-transparent text-[21px]" onClick={() => ir({ lead: "" })} aria-label="Voltar">←</button>
              <FotoLead leadId={a.id} temFoto={false} nome={a.nome} tamanho={40} />
              <div className="min-w-0 flex-1">
                <b className="text-[15px] max-md:text-[16px]">{a.nome || a.telefone}</b>
                <p className="text-[12px]" style={{ color: "var(--muted)" }}>{a.telefone} • {a.acao} • pelo WhatsApp {a.whatsapp} do SDR{p.dono && ` • Responsável: ${a.responsavel}`}</p>
              </div>
              <ChipStatus s={a.status} />
              {a.transferido ? null : a.iaPausada ? (
                <button type="button" className="btn-primary !py-1 !text-[13px]" disabled={pendente} onClick={() => rodar(() => devolverConversaSdr(a.id))} data-testid="devolver-ia-sdr">Devolver para a IA</button>
              ) : (
                <button type="button" className="btn-ghost !py-1 !text-[13px]" disabled={pendente} onClick={() => rodar(() => assumirConversaSdr(a.id))} data-testid="assumir-sdr">Assumir conversa</button>
              )}
            </div>
            {a.iaPausada && (
              <p className="px-3 py-1.5 text-[13px] font-bold" style={{ background: "#fff7e0", color: "#8a5a00" }} data-testid="aviso-pausa-sdr">
                IA pausada nesta conversa{a.iaPausaMotivo ? `: ${a.iaPausaMotivo}` : "."} Continue pelo seu WhatsApp.
              </p>
            )}
            {a.transferido && <p className="px-3 py-1.5 text-[13px]" style={{ background: "var(--surface-3)" }}>Lead já resgatado: a conversa continua nas Conversas IA do FilaPro.</p>}

            <div className="flex-1 overflow-y-auto p-3 space-y-2" style={{ background: "var(--surface-2, rgba(0,0,0,.03))" }}>
              {p.mensagens.map((m) => {
                const doLead = m.de === "lead";
                return (
                  <div key={m.id} className={`flex ${doLead ? "justify-start" : "justify-end"}`}>
                    <div className={`max-w-[78%] rounded-xl max-md:rounded-lg px-3 max-md:px-2.5 py-2 max-md:py-1.5 text-[14px] shadow-sm ${doLead ? "bolha-recebida" : ""}`} data-de={m.de} data-testid="msg-sdr-conversa"
                      style={doLead ? undefined : { background: m.de === "ia" ? "#e7f8ef" : "#eef2f0", color: "#13221a" }}>
                      {!doLead && <p className="text-[11px] font-bold mb-0.5" style={{ color: "var(--primary-dark)" }}>{m.de === "ia" ? "IA" : "Sistema"}</p>}
                      {m.tipo === "audio" ? (
                        <BalaoAudio id={m.id} arquivoId={m.arquivoId} voz={m.voz} seg={m.audioSeg} ouvido={m.ouvido} minha={false} rotuloFoto={(a.nome.trim().charAt(0) || "👤").toUpperCase()}
                          aoOuvir={() => { void marcarAudioSdrOuvido(m.id); }} />
                      ) : <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.texto}</p>}
                      <p className="text-[11px] text-right mt-0.5" style={{ color: "#5b6b62" }}>
                        {new Date(m.criadoEm).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                        {m.de === "ia" && <Marcas n={m.entrega} />}
                      </p>
                    </div>
                  </div>
                );
              })}
              <div ref={fim} />
            </div>
            <p className="p-3 text-[13px]" style={{ borderTop: "1px solid var(--border)", color: "var(--muted)" }}>Somente acompanhamento: quem responde é a IA. Para falar você mesmo, assuma a conversa e continue pelo seu WhatsApp.</p>
          </div>
        ) : (
          <div className="hidden md:flex items-center justify-center p-6 text-[14px]" style={{ color: "var(--muted)" }}>Escolha uma conversa.</div>
        )}
      </div>
    </div>
  );
}
