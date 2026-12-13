"use client";

// Campanhas no CELULAR (decisão #399, script de design mobile do dono): uma lista só no lugar das 6 abas.
// Tocar no cartão abre os detalhes por baixo; cada situação tem 1 ação principal (Pausar, Retomar, Continuar, Duplicar).
// Rascunho: toca → detalhes com "Continuar" e "Excluir" (o excluir não ficaria em lugar nenhum se fosse direto ao editor).
import { useMemo, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { MODOS } from "@filapro/db/src/envio";
import { useVoltarFecha } from "../conversas/MovelWhats";
import { type CampanhaLinha, RelatorioCampanha } from "./ListaCampanhas";
import TrocarWhatsapp, { AvisoTroca } from "./TrocarWhatsapp";
import { cancelarCampanha, duplicarCampanha, excluirRascunho, pausarCampanha, reenviarFalhas, retomarCampanha } from "./actions";

type Filtro = "todas" | "em-andamento" | "pausada" | "rascunho" | "concluida" | "cancelada";
const FILTROS: { id: Filtro; rotulo: string }[] = [
  { id: "todas", rotulo: "Todas" },
  { id: "em-andamento", rotulo: "Em andamento" },
  { id: "pausada", rotulo: "Pausadas" },
  { id: "rascunho", rotulo: "Rascunhos" },
  { id: "concluida", rotulo: "Concluídas" },
  { id: "cancelada", rotulo: "Canceladas" },
];
/** Situação (status do banco) → grupo de filtro */
const GRUPO: Record<string, Filtro> = { EM_ANDAMENTO: "em-andamento", AGENDADA: "em-andamento", PAUSADA: "pausada", RASCUNHO: "rascunho", CONCLUIDA: "concluida", CANCELADA: "cancelada" };
const ROTULO: Record<string, string> = { EM_ANDAMENTO: "Em andamento", AGENDADA: "Agendada", PAUSADA: "Pausada", RASCUNHO: "Rascunho", CONCLUIDA: "Concluída", CANCELADA: "Cancelada" };
const COR_STATUS: Record<string, string> = { EM_ANDAMENTO: "var(--primary)", AGENDADA: "var(--primary)", PAUSADA: "#8a5a00", RASCUNHO: "var(--muted)", CONCLUIDA: "var(--muted)", CANCELADA: "var(--muted)" };

const data = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const dia = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
const pct = (c: CampanhaLinha) => (c.total ? Math.round(((c.enviados + c.falhas) / c.total) * 100) : 0);

export default function CampanhasCelular({ campanhas, filtroInicial = "todas" }: { campanhas: CampanhaLinha[]; filtroInicial?: Filtro }) {
  const [filtro, setFiltro] = useState<Filtro>(filtroInicial);
  const [busca, setBusca] = useState("");
  // Guarda só o id e busca a campanha atual na lista: a folha acompanha as atualizações (ex.: aviso da troca de WhatsApp)
  const [abertaId, setAbertaId] = useState<string | null>(null);
  const aberta = abertaId ? campanhas.find((x) => x.id === abertaId) ?? null : null;
  const router = useRouter();

  const contagem = useMemo(() => {
    const c: Record<string, number> = { todas: campanhas.length };
    for (const x of campanhas) c[GRUPO[x.status] ?? "todas"] = (c[GRUPO[x.status] ?? "todas"] ?? 0) + 1;
    return c;
  }, [campanhas]);
  const lista = campanhas.filter((c) => (filtro === "todas" || GRUPO[c.status] === filtro) && (!busca.trim() || c.assunto.toLowerCase().includes(busca.trim().toLowerCase())));

  return (
    <div data-testid="campanhas-celular">
      <div className="shrink-0">
        <h1 className="font-display font-extrabold text-[26px] leading-tight">Campanhas</h1>
        <p className="text-[13px] mt-0.5" style={{ color: "var(--muted)" }}>Toque numa campanha para ver os detalhes</p>
        <input className="input mt-3 !h-[46px] !rounded-[14px] !text-[14px]" placeholder="Buscar pelo assunto" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar campanha" data-testid="busca-cel" />
        <nav className="flex gap-2 overflow-x-auto no-scrollbar mt-3 pb-1" aria-label="Situação das campanhas">
          {FILTROS.map((f) => {
            const on = f.id === filtro;
            return (
              <button key={f.id} type="button" data-testid={`filtro-${f.id}`} onClick={() => setFiltro(f.id)} aria-pressed={on}
                className="shrink-0 rounded-full border px-3.5 py-2 text-[13px] font-bold"
                style={on ? { background: "var(--primary)", color: "#fff", borderColor: "var(--primary)" } : { background: "var(--surface)", borderColor: "var(--border)" }}>
                {f.rotulo}<span className="ml-1 opacity-70">{contagem[f.id] ?? 0}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="mt-2 grid gap-2.5">
        {lista.length === 0 && (
          <p className="rounded-2xl p-4 text-[14px]" style={{ background: "var(--surface)", color: "var(--muted)" }} data-testid="vazio-cel">
            Nenhuma campanha aqui. Toque em “+ Nova campanha” para criar a primeira.
          </p>
        )}
        {lista.map((c) => {
          const comBarra = c.status !== "RASCUNHO" && c.status !== "CANCELADA" && c.status !== "CONCLUIDA";
          const pausada = c.status === "PAUSADA";
          return (
            <button key={c.id} type="button" data-testid="cartao-campanha" data-campanha={c.assunto}
              onClick={() => setAbertaId(c.id)}
              className="w-full rounded-2xl border p-4 text-left" style={{ background: "var(--surface)", borderColor: "var(--border)" }}>
              <span className="flex items-center justify-between gap-2">
                <b className="text-[15.5px] leading-snug [overflow-wrap:anywhere]">{c.assunto}</b>
                <span className="shrink-0 text-[12px] font-extrabold" style={{ color: COR_STATUS[c.status] }}>● {ROTULO[c.status] ?? c.status}</span>
              </span>
              {(comBarra || pausada) && (
                <span className="block mt-3 h-[7px] overflow-hidden rounded-full" style={{ background: "var(--border)" }}>
                  <i className="block h-full rounded-full" style={{ width: `${pct(c)}%`, background: pausada ? "#8a5a00" : "var(--primary)", transition: "width .6s ease" }} />
                </span>
              )}
              <span className="block mt-2 text-[13px]" style={{ color: "var(--muted)" }}>
                {c.status === "RASCUNHO" ? `Criado em ${dia(c.criadoEm)}`
                  : c.status === "CONCLUIDA" ? `${c.enviados} enviados • ${dia(c.criadoEm)}`
                  : c.status === "CANCELADA" ? `${c.enviados} enviados • cancelada`
                  : c.status === "AGENDADA" && c.agendadaPara ? `Agendada para ${data(c.agendadaPara)}`
                  : `${c.enviados} enviados • ${c.fila} na fila`}
              </span>
            </button>
          );
        })}
      </div>

      {/* Botão principal fixo, acima do menu de baixo (não cobre o botão "Criar") */}
      <div className="fixed inset-x-4 z-[45]" style={{ bottom: "calc(100px + env(safe-area-inset-bottom))" }}>
        <button type="button" data-testid="nova-campanha-cel" onClick={() => router.push("/campanhas?aba=nova")}
          className="grid h-[54px] w-full place-items-center rounded-2xl text-[16px] font-extrabold text-white"
          style={{ background: "var(--primary)", boxShadow: "0 6px 18px color-mix(in srgb, var(--primary) 35%, transparent)" }}>
          ＋ Nova campanha
        </button>
      </div>

      {aberta && <Detalhes c={aberta} aoFechar={() => setAbertaId(null)} />}
    </div>
  );
}

/** Folha de detalhes que sobe por baixo. O botão "voltar" do aparelho também fecha. */
function Detalhes({ c, aoFechar }: { c: CampanhaLinha; aoFechar: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const fechar = useVoltarFecha(aoFechar);
  const [pendente, iniciar] = useTransition();
  const [pedido, setPedido] = useState<null | "pausar" | "cancelar" | "excluir">(null);
  const [motivo, setMotivo] = useState("");
  const [msgAberta, setMsgAberta] = useState(false);

  const agir = (fn: () => Promise<{ ok: boolean; mensagem: string; id?: string }>, depois?: (id?: string) => void) =>
    iniciar(async () => {
      const r = await fn();
      toast(r.mensagem, r.ok ? "ok" : "erro");
      if (r.ok) { depois?.(r.id); if (!depois) fechar(); }
      router.refresh();
    });

  const andamento = c.status === "EM_ANDAMENTO" || c.status === "AGENDADA";
  const p = pct(c);
  const naoEnviados = c.status === "CONCLUIDA" || c.status === "CANCELADA";
  const btnPrincipal = "grid h-[54px] w-full place-items-center rounded-2xl text-[16px] font-extrabold text-white disabled:opacity-60";
  const estiloPrincipal = { background: "var(--primary)" } as const;

  // Portal no <body>: a folha precisa ficar acima do menu de baixo (que está fora do contêiner da página)
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`Detalhes de ${c.assunto}`} className="fixed inset-0 z-[70] flex items-end" style={{ background: "rgba(0,0,0,.45)" }} data-testid="detalhes-campanha" onClick={fechar}>
      <div className="w-full max-h-[88dvh] overflow-y-auto rounded-t-3xl px-5 pt-2.5" style={{ background: "var(--surface)", paddingBottom: "calc(22px + env(safe-area-inset-bottom))" }} onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-3.5 h-[5px] w-11 rounded-full" style={{ background: "var(--border)" }} aria-hidden />
        <h2 className="font-display text-[21px] font-extrabold leading-snug [overflow-wrap:anywhere]">{c.assunto}</h2>
        <p className="text-[13px] mt-0.5" style={{ color: "var(--muted)" }}>
          {ROTULO[c.status]} • {c.status === "AGENDADA" && c.agendadaPara ? `para ${data(c.agendadaPara)}` : `criada em ${dia(c.criadoEm)}`}
        </p>
        {c.motivo && <p className="text-[13px] font-semibold mt-1" style={{ color: "#8a5a00" }} data-testid="motivo-cel">{c.status === "CANCELADA" ? `Motivo: ${c.motivo}` : c.motivo}</p>}
        {c.status === "CANCELADA" && !c.motivo && <p className="text-[13px] mt-1" style={{ color: "var(--muted)" }}>Cancelada pelo usuário.</p>}

        {c.status !== "RASCUNHO" && (
          <>
            <div className="mt-4 font-display text-[36px] font-extrabold leading-none" style={{ color: "var(--primary)" }}>{p}%<span className="ml-1.5 text-[14px] font-bold" style={{ color: "var(--muted)" }}>concluído</span></div>
            <div className="mt-2 h-[7px] overflow-hidden rounded-full" style={{ background: "var(--border)" }}><i className="block h-full rounded-full" style={{ width: `${p}%`, background: "var(--primary)" }} /></div>
            <div className="mt-3.5 grid grid-cols-3">
              <div><b className="block text-[19px]">{c.enviados}</b><span className="text-[12px]" style={{ color: "var(--muted)" }}>Enviados</span></div>
              <div><b className="block text-[19px]">{c.fila}</b><span className="text-[12px]" style={{ color: "var(--muted)" }}>Na fila</span></div>
              <div><b className="block text-[19px]">{c.falhas}</b><span className="text-[12px]" style={{ color: "var(--muted)" }}>{naoEnviados ? "Não enviados" : "Falhas"}</span></div>
            </div>
          </>
        )}

        <div className="mt-3" data-testid="linhas-detalhe">
          <div className="flex justify-between gap-3 border-t py-3 text-[14px]" style={{ borderColor: "var(--border)" }}><span style={{ color: "var(--muted)" }}>WhatsApp</span><span data-testid="campanha-numeros" className="text-right">{c.numeros.length ? c.numeros.join("  |  ") : "—"}</span></div>
          {["EM_ANDAMENTO", "PAUSADA", "AGENDADA"].includes(c.status) && (
            <>
              <AvisoTroca ate={c.trocaAte} confirmada={c.trocaConfirmada} />
              <TrocarWhatsapp id={c.id} status={c.status} assunto={c.assunto} testid="trocar-whatsapp-cel" className="flex w-full justify-between gap-3 border-t py-3 text-left text-[14px]" style={{ borderColor: "var(--border)" }}>
                <span style={{ color: "var(--muted)" }}>Trocar WhatsApp</span><span>Escolher ›</span>
              </TrocarWhatsapp>
            </>
          )}
          <div className="flex justify-between gap-3 border-t py-3 text-[14px]" style={{ borderColor: "var(--border)" }}><span style={{ color: "var(--muted)" }}>Antibloqueio</span><span>{MODOS[c.modo].rotulo}{c.bloqueio24h ? " • bloqueio 24h" : ""}</span></div>
          <button type="button" className="flex w-full justify-between gap-3 border-t py-3 text-left text-[14px]" style={{ borderColor: "var(--border)" }} onClick={() => setMsgAberta(!msgAberta)} aria-expanded={msgAberta}>
            <span style={{ color: "var(--muted)" }}>Mensagem</span><span>{msgAberta ? "Ocultar ˄" : "Ver mensagem ›"}</span>
          </button>
          {msgAberta && <p className="rounded-xl p-3 text-[13px] leading-relaxed [overflow-wrap:anywhere]" style={{ background: "var(--surface-3)" }} data-testid="mensagem-cel">{c.mensagem ? c.mensagem.replaceAll("{nome}", "Maria") : "Ainda sem mensagem."}</p>}
        </div>

        {/* Confirmação (pausar, cancelar e excluir): texto claro e botão grande */}
        {pedido ? (
          <div className="mt-3" data-testid="confirmar-cel">
            <p className="text-[14px] leading-relaxed">
              {pedido === "pausar" && "O envio para até você retomar."}
              {pedido === "cancelar" && "Os leads que ainda estão na fila não recebem. Não dá para desfazer."}
              {pedido === "excluir" && "O rascunho será apagado. Não dá para desfazer."}
            </p>
            {pedido === "cancelar" && <input className="input mt-2 !h-[46px]" placeholder="Motivo (opcional)" maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} data-testid="motivo-cancelar" />}
            <button type="button" data-testid="confirmar-acao" disabled={pendente} className={`${btnPrincipal} mt-3`} style={pedido === "pausar" ? estiloPrincipal : { background: "#b42318" }}
              onClick={() => agir(() => (pedido === "pausar" ? pausarCampanha(c.id) : pedido === "cancelar" ? cancelarCampanha(c.id, motivo) : excluirRascunho(c.id)))}>
              {pendente ? "Aguarde…" : pedido === "pausar" ? "Pausar envio" : pedido === "cancelar" ? "Cancelar campanha" : "Excluir rascunho"}
            </button>
            <button type="button" className="mt-3 w-full text-center text-[14px] font-bold" style={{ color: "var(--primary)" }} onClick={() => setPedido(null)}>Voltar</button>
          </div>
        ) : (
          <>
            {/* 1 ação principal por situação */}
            {andamento && <button type="button" data-testid="pausar-cel" disabled={pendente} className={`${btnPrincipal} mt-3`} style={estiloPrincipal} onClick={() => setPedido("pausar")}>Pausar envio</button>}
            {c.status === "PAUSADA" && <button type="button" data-testid="retomar-cel" disabled={pendente} className={`${btnPrincipal} mt-3`} style={estiloPrincipal} onClick={() => agir(() => retomarCampanha(c.id))}>{pendente ? "Aguarde…" : "Retomar envio"}</button>}
            {c.status === "RASCUNHO" && <button type="button" data-testid="continuar-cel" className={`${btnPrincipal} mt-3`} style={estiloPrincipal} onClick={() => router.push(`/campanhas?aba=nova&editar=${c.id}`)}>Continuar de onde parou</button>}
            {c.status === "CONCLUIDA" && <button type="button" data-testid="duplicar-cel" disabled={pendente} className={`${btnPrincipal} mt-3`} style={estiloPrincipal} onClick={() => agir(() => duplicarCampanha(c.id), (id) => id && router.push(`/campanhas?aba=nova&editar=${id}`))}>{pendente ? "Aguarde…" : "Duplicar campanha"}</button>}

            {/* Ações discretas */}
            {naoEnviados && (
              <div data-testid="relatorio-cel" className="mt-2">
                {/* O botão "Ver relatório" (discreto) é o do próprio relatório */}
                <RelatorioCampanha id={c.id} />
                {c.status === "CONCLUIDA" && c.falhou > 0 && (
                  <button type="button" className="btn-ghost mt-2 !h-[46px] w-full justify-center" data-testid="reenviar-falhas" disabled={pendente}
                    onClick={() => window.confirm(`Reenviar para os ${c.falhou} leads que deram erro de envio? Quem foi pulado (sem WhatsApp, pediu para sair, bloqueio de 24 h) não volta. Se a mensagem chegou mas o WhatsApp acusou erro, o lead pode receber duas vezes.`) && agir(() => reenviarFalhas(c.id))}>
                    Reenviar os que falharam ({c.falhou})
                  </button>
                )}
              </div>
            )}
            {(andamento || c.status === "PAUSADA") && <button type="button" data-testid="cancelar-cel" className="mt-3.5 w-full text-center text-[13px] font-bold" style={{ color: "#b42318" }} onClick={() => { setMotivo(""); setPedido("cancelar"); }}>Cancelar campanha</button>}
            {c.status === "RASCUNHO" && <button type="button" data-testid="excluir-cel" className="mt-3.5 w-full text-center text-[13px] font-bold" style={{ color: "#b42318" }} onClick={() => setPedido("excluir")}>Excluir rascunho</button>}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
