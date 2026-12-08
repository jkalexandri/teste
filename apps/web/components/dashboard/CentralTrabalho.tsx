// Central de trabalho (decisão #364): layout aprovado pelo dono (prévia C). No alto o aviso de WhatsApp e os números do dia;
// à esquerda a fila de atendimento e o gráfico de linhas dos 7 dias; à direita funil, campanhas, números e SDR.
import Link from "next/link";
import type { ReactNode } from "react";
import type { DadosTrabalho } from "@/lib/dashboard-trabalho";
import FilaAtendimento, { type ItemFilaTela } from "./FilaAtendimento";
import GraficoLinhas from "./GraficoLinhas";

const COR_STATUS_CAMP: Record<string, { rotulo: string; fundo: string; cor: string }> = {
  EM_ANDAMENTO: { rotulo: "Enviando", fundo: "#e3f6ea", cor: "#067647" },
  PAUSADA: { rotulo: "Pausada", fundo: "#fff4dc", cor: "#8a5a00" },
  AGENDADA: { rotulo: "Agendada", fundo: "#e8f0ff", cor: "#1d4ed8" },
};

function Variacao({ hoje, ontem }: { hoje: number; ontem: number }) {
  const d = hoje - ontem;
  if (d === 0) return <span style={{ color: "var(--muted)" }}>igual a ontem</span>;
  return <span><b style={{ color: d > 0 ? "#067647" : "#b42318" }}>{d > 0 ? "▲" : "▼"} {Math.abs(d)}</b> {d > 0 ? "a mais" : "a menos"} que ontem</span>;
}

function Cartao({ titulo, link, children, testid }: { titulo: string; link?: { href: string; rotulo: string }; children: ReactNode; testid?: string }) {
  return (
    <section className="card p-3.5 min-w-0" data-testid={testid}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <h2 className="font-display font-bold text-[14px]">{titulo}</h2>
        {link && <Link href={link.href} className="text-[12px] font-bold" style={{ color: "var(--primary)" }}>{link.rotulo}</Link>}
      </div>
      {children}
    </section>
  );
}

export default function CentralTrabalho(p: {
  dados: DadosTrabalho; fila: ItemFilaTela[]; agora: number;
  /** Admin da Empresa: soma da equipe, sem enviar mensagem */
  admin: boolean; podeLeads: boolean; podeCampanhas: boolean; podeSdr: boolean;
  /** Saúde dos números de WhatsApp (só o usuário; o Admin não tem número) */ saude?: ReactNode;
}) {
  const d = p.dados, k = d.kpis;
  const etapas = [
    { rotulo: "Novo", n: d.funil.novo, cor: "#9bd3b4" }, { rotulo: "Em conversa", n: d.funil.emConversa, cor: "#1d4ed8" },
    { rotulo: "Qualificado", n: d.funil.qualificado, cor: "#8a5a00" }, { rotulo: "Objeção", n: d.funil.objecao, cor: "#b42318" },
    { rotulo: "Venda concluída", n: d.funil.venda, cor: "#0f8a4f" },
  ];
  const somaFunil = etapas.reduce((t, e) => t + e.n, 0);
  const taxaTotal = Math.round(((k.respostasHoje) / Math.max(1, k.enviadosHoje)) * 100);
  return (
    <div className="grid gap-3.5 mt-3" data-testid="central-trabalho">
      {d.numerosCaidos.length > 0 && (
        <div role="alert" className="rounded-xl px-3 py-2.5 text-[12.5px] font-bold flex flex-wrap items-center justify-between gap-2" style={{ background: "#fff4dc", color: "#8a5a00" }} data-testid="alerta-whatsapp">
          <span>⚠ {d.numerosCaidos.length === 1 ? `WhatsApp ${d.numerosCaidos[0]!.rotulo} está ${d.numerosCaidos[0]!.reconectando ? "reconectando" : "desconectado"}` : `${d.numerosCaidos.length} WhatsApps estão fora do ar`}. As campanhas e a IA desses números ficam paradas.</span>
          {!p.admin && <Link href="/whatsapp" className="btn-ghost !py-1 !px-2.5 !text-[12px]">Reconectar</Link>}
        </div>
      )}

      {/* Números do dia */}
      <section className="flex flex-wrap rounded-[14px] overflow-hidden" style={{ border: "1px solid var(--border)", background: "var(--card, #fff)" }} aria-label="Hoje em números" data-testid="faixa-numeros">
        {[
          { l: "Respostas hoje", v: k.respostasHoje, s: <Variacao hoje={k.respostasHoje} ontem={k.respostasOntem} /> },
          { l: "Leads novos", v: k.leadsHoje, s: <Variacao hoje={k.leadsHoje} ontem={k.leadsOntem} /> },
          { l: "Qualificados pela IA", v: k.qualificados, s: `${k.quentes} quentes • ${k.mornos} mornos • ${k.frios} frios` },
          { l: "Enviados hoje", v: k.enviadosHoje, s: `Fila: ${k.fila} • Bloqueados 24 h: ${k.bloqueados24h}` },
          { l: "Vendas concluídas", v: k.vendas, s: "no total" },
        ].map((x, i, a) => (
          <div key={x.l} className="flex-1 basis-[150px] min-w-0 px-3.5 py-3" style={{ borderRight: i < a.length - 1 ? "1px solid var(--border)" : undefined }}>
            <div className="text-[11.5px] font-bold" style={{ color: "var(--muted)" }}>{x.l}</div>
            <div className="font-display text-[26px] font-extrabold leading-tight tabular-nums">{x.v}</div>
            <div className="text-[11px]" style={{ color: "var(--muted)" }}>{x.s}</div>
          </div>
        ))}
      </section>

      <div className="grid gap-3.5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] items-start">
        <div className="grid gap-3.5 min-w-0">
          <Cartao titulo="Fila de atendimento" link={{ href: "/conversas", rotulo: "Abrir Conversas IA →" }} testid="cartao-fila">
            <FilaAtendimento itens={p.fila} total={d.filaTotal} quentes={d.quentes} pausadas={d.pausadas} naoLidas={d.naoLidas} agora={p.agora} soLeitura={p.admin} />
          </Cartao>
          <Cartao titulo="Últimos 7 dias" testid="cartao-grafico">
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] mb-1" style={{ color: "var(--muted)" }}>
              <span><i className="inline-block w-3 h-[3px] rounded mr-1.5 align-middle" style={{ background: "#7cc79d" }} />Enviados</span>
              <span><i className="inline-block w-3 h-[3px] rounded mr-1.5 align-middle" style={{ background: "var(--primary)" }} />Respostas dos leads</span>
            </div>
            <GraficoLinhas serie={d.serie} />
            <p className="text-[12px] mt-1" style={{ color: "var(--muted)" }}>
              {k.enviadosHoje > 0 ? <>Hoje: <b style={{ color: "var(--fg, inherit)" }}>{taxaTotal}%</b> de respostas sobre os envios do dia.</> : "Sem envios hoje."}
            </p>
          </Cartao>
        </div>

        <div className="grid gap-3.5 min-w-0">
          <Cartao titulo="Leads por etapa" link={p.podeLeads ? { href: "/leads", rotulo: "Ver leads →" } : undefined} testid="cartao-funil">
            {somaFunil === 0 ? <p className="text-[12.5px]" style={{ color: "var(--muted)" }}>Nenhum lead ainda.</p> : (
              <>
                <div className="flex h-4 rounded-lg overflow-hidden gap-0.5 mb-2" role="img" aria-label="Distribuição dos leads por etapa">
                  {etapas.filter((e) => e.n > 0).map((e) => <i key={e.rotulo} style={{ flex: e.n, background: e.cor }} />)}
                </div>
                <div className="grid gap-1 text-[12px]">
                  {etapas.map((e) => (
                    <div key={e.rotulo} className="flex justify-between gap-2"><span><i className="inline-block w-2.5 h-2.5 rounded-[3px] mr-1.5" style={{ background: e.cor }} />{e.rotulo}</span><b className="tabular-nums">{e.n}</b></div>
                  ))}
                </div>
                <p className="text-[11.5px] mt-2" style={{ color: "var(--muted)" }}>Pediram para sair: {d.funil.pediuSair} (fora do funil).</p>
              </>
            )}
          </Cartao>

          <Cartao titulo="Campanhas" link={p.podeCampanhas ? { href: "/campanhas", rotulo: "Ver →" } : undefined} testid="cartao-campanhas">
            {d.campanhas.length === 0 ? <p className="text-[12.5px]" style={{ color: "var(--muted)" }}>Nenhuma campanha em andamento.</p> : d.campanhas.map((c, i) => {
              const s = COR_STATUS_CAMP[c.status]!;
              const pct = c.total > 0 ? Math.min(100, Math.round((c.enviados / c.total) * 100)) : 0;
              return (
                <div key={c.id} className="py-2" style={i ? { borderTop: "1px solid var(--border)" } : undefined}>
                  <div className="flex flex-wrap items-center justify-between gap-2"><b className="text-[13px] [overflow-wrap:anywhere]">{c.assunto}</b><span className="chip" style={{ background: s.fundo, color: s.cor }}>{s.rotulo}</span></div>
                  <div className="h-[7px] rounded my-1.5 overflow-hidden" style={{ background: "var(--surface-3)" }}><i className="block h-full rounded" style={{ width: `${pct}%`, background: "var(--primary)" }} /></div>
                  <p className="text-[11.5px]" style={{ color: "var(--muted)" }}>
                    {c.enviados} de {c.total} enviados
                    {c.status === "AGENDADA" && c.agendadaPara ? ` • começa ${new Date(c.agendadaPara).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : ""}
                    {c.status === "PAUSADA" && c.motivo ? ` • ${c.motivo}` : ""}
                  </p>
                </div>
              );
            })}
          </Cartao>

          {p.saude}

          {p.podeSdr && d.sdr && (
            <Cartao titulo="Reativação (SDR)" link={{ href: "/sdr", rotulo: "Abrir →" }} testid="cartao-sdr">
              <p className="text-[13px]"><b>{d.sdr.emConversa}</b> em conversa • <b>{d.sdr.interessados}</b> interessados • <b>{d.sdr.pausadas}</b> com a IA pausada</p>
            </Cartao>
          )}
        </div>
      </div>
    </div>
  );
}
