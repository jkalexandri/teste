// Painel de números do Dashboard (decisão #365): layout aprovado pelo dono (prévia A, "Quero o modelo 1").
// Blocos: "Precisa de você agora", 5 números do período, leads por etapa + gráfico de linhas, campanhas + saúde dos números,
// últimas respostas + SDR. O Admin da Empresa vê a equipe somada e só acompanha (sem links de ação).
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import type { DadosTrabalho } from "@/lib/dashboard-trabalho";
import GraficoLinhas from "./GraficoLinhas";

const COR_STATUS_CAMP: Record<string, { rotulo: string; fundo: string; cor: string }> = {
  EM_ANDAMENTO: { rotulo: "Enviando", fundo: "#e3f6ea", cor: "#067647" },
  PAUSADA: { rotulo: "Pausada", fundo: "#fff4dc", cor: "#8a5a00" },
  AGENDADA: { rotulo: "Agendada", fundo: "#e8f0ff", cor: "#1d4ed8" },
};
const COR_TEMP: Record<string, { rotulo: string; fundo: string; cor: string }> = {
  QUENTE: { rotulo: "Quente", fundo: "#fde8e6", cor: "#b42318" },
  MORNO: { rotulo: "Morno", fundo: "#fff4dc", cor: "#8a5a00" },
  FRIO: { rotulo: "Frio", fundo: "#e8f0ff", cor: "#1d4ed8" },
};

/** "há 2 h 10 min" a partir de minutos */
function haQuanto(min: number) {
  if (min < 60) return `há ${Math.max(1, min)} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `há ${h} h ${m} min` : `há ${h} h`;
}

function Variacao({ atual, anterior, quando }: { atual: number; anterior: number; quando: string }) {
  const d = atual - anterior;
  if (d === 0) return <span>igual {quando}</span>;
  return <span><b style={{ color: d > 0 ? "#067647" : "#b42318" }}>{d > 0 ? "▲" : "▼"} {Math.abs(d)}</b> {d > 0 ? "a mais" : "a menos"} {quando}</span>;
}

function Cartao({ titulo, link, direita, children, testid, classe = "", classeCorpo }: { titulo: string; link?: { href: string; rotulo: string }; direita?: ReactNode; children: ReactNode; testid?: string; classe?: string; classeCorpo?: string }) {
  return (
    <section className={`card p-3.5 min-w-0 ${classe}`} data-testid={testid}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <h2 className="font-display font-bold text-[14px]">{titulo}</h2>
        {link && <Link href={link.href} className="text-[12px] font-bold" style={{ color: "var(--primary)" }}>{link.rotulo}</Link>}
        {direita}
      </div>
      {classeCorpo ? <div className={classeCorpo}>{children}</div> : children}
    </section>
  );
}

/** Bloco de "Precisa de você agora": número grande + texto; vira link quando há destino (o Admin não tem) */
// Nas cores da plataforma (fundo escuro) os blocos ficam vazados: contorno igual aos cartões, textos brancos e o número no tom claro da cor (CSS [data-pendencia], pedido do dono em 15/12/2026)
function Pendencia({ n, titulo, sub, cor, href, testid }: { n: number; titulo: string; sub: string; cor: { fundo: string; cor: string; clara: string }; href?: string; testid: string }) {
  const corpo = (
    <>
      <b className="font-display text-[26px] font-extrabold leading-none tabular-nums shrink-0" style={{ color: cor.cor }}>{n}</b>
      <span className="min-w-0 text-[12.5px] font-bold leading-snug">{titulo}<small className="block font-normal text-[11px]" style={{ color: "var(--muted)" }}>{sub}</small></span>
    </>
  );
  // Celular: blocos em grade de 2 por 2, com o número em cima e o texto embaixo (compacto)
  const cls = "flex items-center gap-3 rounded-xl px-3.5 py-3 min-w-0 max-sm:flex-col max-sm:items-start max-sm:gap-1 max-sm:px-3 max-sm:py-2.5";
  const estilo = { background: cor.fundo, "--pend-clara": cor.clara } as CSSProperties;
  return href
    ? <Link href={href} className={cls} style={estilo} data-pendencia="" data-testid={testid}>{corpo}</Link>
    : <div className={cls} style={estilo} data-pendencia="" data-testid={testid}>{corpo}</div>;
}

export default function CentralTrabalho(p: {
  dados: DadosTrabalho;
  /** Admin da Empresa: soma da equipe, só acompanha (sem links de ação) */
  admin: boolean; podeLeads: boolean; podeCampanhas: boolean; podeSdr: boolean;
  /** Saúde dos números de WhatsApp (só o usuário; o Admin não tem número) */ saude?: ReactNode;
}) {
  const d = p.dados, k = d.kpis, pe = d.pend;
  const ref = d.periodo === 1 ? "que ontem" : `que nos ${d.periodo} dias anteriores`;
  const sufixo = d.periodo === 1 ? "hoje" : `em ${d.periodo} dias`;
  const link = (href: string) => (p.admin ? undefined : href);
  const etapas = [
    { rotulo: "Novo", n: d.funil.novo, cor: "#9bd3b4" }, { rotulo: "Em conversa", n: d.funil.emConversa, cor: "#1d4ed8" },
    { rotulo: "Qualificado", n: d.funil.qualificado, cor: "#8a5a00" }, { rotulo: "Objeção", n: d.funil.objecao, cor: "#b42318" },
    { rotulo: "Venda concluída", n: d.funil.venda, cor: "#0f8a4f" }, { rotulo: "Pediu para sair", n: d.funil.pediuSair, cor: "#98a2b3" },
  ];
  const maiorEtapa = Math.max(1, ...etapas.map((e) => e.n));
  const caiu = d.numerosCaidos;
  // Faixa de baixo no PC: 4 cartões lado a lado com o SDR, 3 sem ele (sem buraco); mesma altura e rolagem por dentro
  const faixa4 = p.podeSdr && d.sdr ? "lg:col-span-6 xl:col-span-3 lg:h-[260px]" : "lg:col-span-6 xl:col-span-4 lg:h-[260px]";
  return (
    <div className="grid gap-3.5 mt-3 lg:grid-cols-12" data-testid="central-trabalho">
      {/* Novo layout do PC (pedido do dono 19/12/2026): mesma informação, largura toda; 12 colunas a partir de 1024 px. No celular nada muda. */}
      {/* 1. O que pede ação agora */}
      <section aria-label="Precisa de você agora" className="lg:col-span-12">
        <p className="text-[11.5px] font-bold uppercase tracking-wide mb-2" style={{ color: "var(--muted)" }}>Precisa de você agora</p>
        {/* Celular: um cartão só, com uma linha por pendência (ícone, texto, quantidade e seta) */}
        <div className="lg:hidden card overflow-hidden" data-testid="pendencias-celular">
          {[
            { n: pe.quentes, t: "Leads quentes", sub: pe.quenteMaisAntigoMin !== null ? `Mais antigo: ${haQuanto(pe.quenteMaisAntigoMin)}` : "Nenhum esperando", fundo: "#fde8e6", cor: "#b42318", href: link("/conversas"), icone: <path d="M12 2c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4-1-6 1-9z" /> },
            { n: pe.iaPausadas, t: "IA pausada", sub: p.admin ? "Equipe assumiu e não devolveu" : "Você assumiu e não devolveu", fundo: "#fff4dc", cor: "#8a5a00", href: link("/conversas"), icone: <><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></> },
            { n: pe.naoLidas, t: "Mensagens não lidas", sub: `em ${pe.conversasNaoLidas} ${pe.conversasNaoLidas === 1 ? "conversa" : "conversas"}`, fundo: "#e8f0ff", cor: "#1d4ed8", href: link("/conversas"), icone: <path d="M4 5h16v11H9l-5 4z" /> },
          ].map((x, i) => {
            const corpo = (
              <>
                <i className="w-9 h-9 rounded-[11px] grid place-items-center shrink-0" style={{ background: x.fundo, color: x.cor }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>{x.icone}</svg></i>
                <span className="min-w-0 flex-1"><b className="block text-[14px]">{x.t}</b><small className="text-[12px]" style={{ color: "var(--muted)" }}>{x.sub}</small></span>
                <b className="font-display text-[20px] font-extrabold tabular-nums">{x.n}</b>
                {x.href && <span aria-hidden style={{ color: "var(--muted-2)" }}>›</span>}
              </>
            );
            const cls = "flex items-center gap-3 px-4 py-3";
            const est = i ? { borderTop: "1px solid var(--border)" } : undefined;
            return x.href ? <Link key={x.t} href={x.href} className={cls} style={est}>{corpo}</Link> : <div key={x.t} className={cls} style={est}>{corpo}</div>;
          })}
          <div className="flex items-center gap-3 px-4 py-3" style={{ borderTop: "1px solid var(--border)" }}>
            <i className="w-9 h-9 rounded-[11px] grid place-items-center shrink-0" style={caiu.length ? { background: "#fff4dc", color: "#8a5a00" } : { background: "#e3f6ea", color: "#067647" }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>{caiu.length ? <path d="M12 3l10 18H2zM12 10v5M12 18h.01" /> : <path d="M5 12l5 5 9-10" />}</svg>
            </i>
            <span className="min-w-0 flex-1">
              <b className="block text-[14px]">{caiu.length === 1 ? `WhatsApp ${caiu[0]!.rotulo} ${caiu[0]!.reconectando ? "reconectando" : "desconectado"}` : caiu.length > 1 ? "WhatsApps fora do ar" : "WhatsApp conectado"}</b>
              <small className="text-[12px]" style={{ color: "var(--muted)" }}>{caiu.length ? "Reconecte para as campanhas e a IA continuarem" : "Tudo certo com os números"}</small>
            </span>
            {caiu.length > 0 && !p.admin && <Link href="/whatsapp" className="text-[12.5px] font-bold" style={{ color: "var(--primary-dark)" }}>Abrir</Link>}
          </div>
        </div>
        <div className="max-lg:hidden grid gap-2.5 lg:grid-cols-[repeat(auto-fit,minmax(230px,1fr))]">
          <Pendencia testid="pend-quentes" n={pe.quentes} titulo="Leads quentes esperando resposta" cor={{ fundo: "#fde8e6", cor: "#b42318", clara: "#ff8a80" }} href={link("/conversas")}
            sub={pe.quenteMaisAntigoMin !== null ? `Mais antigo: ${haQuanto(pe.quenteMaisAntigoMin)}` : "Nenhum esperando"} />
          <Pendencia testid="pend-pausadas" n={pe.iaPausadas} titulo="Conversas com a IA pausada" cor={{ fundo: "#fff4dc", cor: "#8a5a00", clara: "#f5c451" }} href={link("/conversas")}
            sub={p.admin ? "Equipe assumiu e não devolveu" : "Você assumiu e não devolveu"} />
          <Pendencia testid="pend-naolidas" n={pe.naoLidas} titulo="Mensagens não lidas" cor={{ fundo: "#e8f0ff", cor: "#1d4ed8", clara: "#8db4ff" }} href={link("/conversas")}
            sub={`em ${pe.conversasNaoLidas} ${pe.conversasNaoLidas === 1 ? "conversa" : "conversas"}`} />
          <Pendencia testid="pend-whatsapp" n={caiu.length}
            titulo={caiu.length === 1 ? `WhatsApp ${caiu[0]!.rotulo} ${caiu[0]!.reconectando ? "reconectando" : "desconectado"}` : caiu.length > 1 ? "WhatsApps fora do ar" : "WhatsApp conectado"}
            cor={caiu.length ? { fundo: "#fff4dc", cor: "#8a5a00", clara: "#f5c451" } : { fundo: "#e3f6ea", cor: "#067647", clara: "#5fd68f" }} href={caiu.length ? link("/whatsapp") : undefined}
            sub={caiu.length ? "Reconecte para as campanhas e a IA continuarem" : "Tudo certo com os números"} />
        </div>
      </section>

      {/* 2. Números do período */}
      <section className="max-sm:flex max-sm:overflow-x-auto max-sm:snap-x max-sm:snap-mandatory max-sm:-mx-3 max-sm:px-3 max-sm:pb-1 max-sm:[scrollbar-width:none] max-sm:[scroll-padding-left:12px] sm:grid gap-2.5 sm:grid-cols-[repeat(auto-fit,minmax(170px,1fr))] lg:col-span-12" aria-label={`Números ${sufixo}`} data-testid="faixa-numeros">
        {[
          { l: "Respostas recebidas", v: k.respostas, s: <Variacao atual={k.respostas} anterior={k.respostasAnt} quando={ref} /> },
          { l: "Leads novos", v: k.leadsNovos, s: <Variacao atual={k.leadsNovos} anterior={k.leadsNovosAnt} quando={ref} /> },
          { l: "Qualificados pela IA", v: k.qualificados, s: `${k.quentes} quentes • ${k.mornos} mornos • ${k.frios} frios` },
          { l: d.periodo === 1 ? "Enviados hoje" : `Enviados em ${d.periodo} dias`, v: k.enviados, s: `Fila: ${k.fila} • Bloqueados 24 h: ${k.bloqueados24h}` },
          { l: "Vendas concluídas", v: k.vendas, s: "no total" },
        ].map((x) => (
          <div key={x.l} className="card p-3.5 min-w-0 max-sm:shrink-0 max-sm:basis-[62%] max-sm:snap-start">
            <div className="text-[11.5px] font-bold" style={{ color: "var(--muted)" }}>{x.l}</div>
            <div className="font-display text-[28px] font-extrabold leading-tight tabular-nums">{x.v}</div>
            <div className="text-[11.5px]" style={{ color: "var(--muted)" }}>{x.s}</div>
          </div>
        ))}
      </section>

      {/* 3. Funil + gráfico: no PC o gráfico fica com 7 de 12 partes e o funil com 5, mesma altura */}
      <div className="grid gap-3.5 lg:col-span-12 lg:grid-cols-12 items-start lg:items-stretch">
        <Cartao titulo={p.admin ? "Leads da equipe por etapa" : "Seus leads por etapa"} link={p.podeLeads ? { href: "/leads", rotulo: "Ver todos os leads →" } : undefined} testid="cartao-funil" classe="lg:col-span-5">
          {/* Celular: uma barra só com todas as etapas e a legenda embaixo */}
          <div className="sm:hidden" data-testid="funil-celular">
            <div className="flex h-3.5 rounded-full overflow-hidden gap-0.5">
              {etapas.filter((e) => e.n > 0).map((e) => <i key={e.rotulo} className="block h-full" style={{ flex: e.n, background: e.cor }} />)}
              {etapas.every((e) => e.n === 0) && <i className="block h-full flex-1" style={{ background: "var(--surface-3)" }} />}
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2 mt-3 text-[12.5px]">
              {etapas.map((e) => <div key={e.rotulo} className="flex items-center gap-2 min-w-0"><i className="w-2.5 h-2.5 rounded-[3px] shrink-0" style={{ background: e.cor }} /><span className="truncate">{e.rotulo}</span><b className="ml-auto tabular-nums">{e.n}</b></div>)}
            </div>
          </div>
          <div className="max-sm:hidden grid gap-2">
            {etapas.map((e) => (
              <div key={e.rotulo} className="grid grid-cols-[110px_minmax(0,1fr)_40px] items-center gap-2 text-[12.5px]">
                <span className="truncate">{e.rotulo}</span>
                <div className="h-3.5 rounded-[7px] overflow-hidden" style={{ background: "var(--surface-3)" }}><i className="block h-full rounded-[7px]" style={{ width: `${(e.n / maiorEtapa) * 100}%`, background: e.cor }} /></div>
                <b className="text-right tabular-nums">{e.n}</b>
              </div>
            ))}
          </div>
          <p className="text-[12px] mt-2.5" style={{ color: "var(--muted)" }}>
            {d.taxas.qualificacao === null ? "Ainda sem respostas para calcular a conversão." : <>Dos leads que responderam, <b style={{ color: "var(--fg, inherit)" }}>{d.taxas.qualificacao}%</b> foram qualificados.{d.taxas.compra !== null && <> Dos qualificados, <b style={{ color: "var(--fg, inherit)" }}>{d.taxas.compra}%</b> compraram.</>}</>}
          </p>
        </Cartao>

        <Cartao titulo={`Últimos ${d.serie.length} dias`} testid="cartao-grafico" classe="lg:col-span-7" direita={
          <span className="text-[11.5px]" style={{ color: "var(--muted)" }}>
            <i className="inline-block w-3 h-[3px] rounded mr-1.5 align-middle" style={{ background: "#7cc79d" }} />Enviados &nbsp;
            <i className="inline-block w-3 h-[3px] rounded mr-1.5 align-middle" style={{ background: "var(--primary)" }} />Respostas
          </span>}>
          <GraficoLinhas serie={d.serie} />
          <p className="text-[12px] mt-1" style={{ color: "var(--muted)" }}>
            {d.taxaResposta === null ? `Sem envios ${sufixo}.` : <>Taxa de resposta {sufixo}: <b style={{ color: "var(--fg, inherit)" }}>{d.taxaResposta}%</b>{d.taxaRespostaAnt !== null && <> ({d.taxaResposta >= d.taxaRespostaAnt ? "▲" : "▼"} {d.periodo === 1 ? "ontem" : "período anterior"}: {d.taxaRespostaAnt}%)</>}.</>}
          </p>
        </Cartao>
      </div>

      {/* 4. Campanhas, saúde dos números, últimas respostas e SDR: no PC ficam lado a lado (4 a partir de 1280 px, 2 de 1024 a 1279),
          todos da mesma altura, com rolagem por dentro quando não cabe (ver também decisão #449). No celular, um embaixo do outro como antes. */}
      <div className="grid gap-3.5 lg:contents">
        <Cartao titulo="Campanhas em andamento" link={p.podeCampanhas ? { href: "/campanhas", rotulo: "Ver campanhas →" } : undefined} testid="cartao-campanhas"
          classe={`${faixa4} lg:flex lg:flex-col`} classeCorpo="lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:pr-1" >
          {d.campanhas.length === 0 ? <p className="text-[12.5px]" style={{ color: "var(--muted)" }}>Nenhuma campanha em andamento.</p> : d.campanhas.map((c, i) => {
            const s = COR_STATUS_CAMP[c.status] ?? COR_STATUS_CAMP.EM_ANDAMENTO!;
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
        {/* O cartão da saúde vem pronto da página: a caixa em volta dá a altura e o próprio cartão rola */}
        <div className={`min-w-0 ${faixa4} lg:[&>*]:h-full lg:[&>*]:overflow-y-auto`}>
        {p.saude ?? (
          <Cartao titulo="Números de WhatsApp" testid="cartao-numeros">
            <p className="text-[12.5px]" style={{ color: caiu.length ? "#8a5a00" : "var(--muted)" }}>
              {caiu.length ? `${caiu.length} fora do ar: ${caiu.map((c) => c.rotulo).join(", ")}.` : "Todos os números da equipe estão conectados."}
            </p>
          </Cartao>
        )}
        </div>
      </div>

      {/* 5. Últimas respostas + SDR (no PC, na mesma faixa dos cartões acima) */}
      <div className="grid gap-3.5 lg:grid-cols-2 items-start lg:contents">
        <Cartao titulo="Últimas respostas dos leads" link={p.admin ? undefined : { href: "/conversas", rotulo: "Abrir Conversas IA →" }} testid="cartao-ultimas"
          classe={`${faixa4} lg:flex lg:flex-col`} classeCorpo="lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
          {d.ultimas.length === 0 ? <p className="text-[12.5px]" style={{ color: "var(--muted)" }}>Nenhum lead respondeu ainda.</p> : (
            <ul>
              {d.ultimas.map((r, i) => {
                const t = r.temperatura ? COR_TEMP[r.temperatura] : null;
                return (
                  <li key={r.id} className="flex items-start justify-between gap-2 py-2" style={i ? { borderTop: "1px solid var(--border)" } : undefined}>
                    <span className="min-w-0">
                      <b className="text-[13px] block truncate">{r.nome}</b>
                      <span className="block text-[12px] [overflow-wrap:anywhere]" style={{ color: "var(--muted)" }}>{r.tipo.toLowerCase() === "texto" ? `“${r.texto.length > 90 ? r.texto.slice(0, 90) + "…" : r.texto}”` : `(${r.tipo.toLowerCase()})`}</span>
                    </span>
                    {t && <span className="chip shrink-0" style={{ background: t.fundo, color: t.cor }}>{t.rotulo}</span>}
                  </li>
                );
              })}
            </ul>
          )}
        </Cartao>

        {p.podeSdr && d.sdr ? (
          <Cartao titulo="Reativação (SDR)" link={p.admin ? undefined : { href: "/sdr", rotulo: "Abrir o SDR →" }} testid="cartao-sdr"
            classe={`${faixa4} lg:flex lg:flex-col`} classeCorpo="lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
            <div className="grid grid-cols-3 gap-2.5">
              {[{ l: "Em conversa", v: d.sdr.emConversa }, { l: "Interessados", v: d.sdr.interessados }, { l: "Sem resposta", v: d.sdr.semResposta }].map((x) => (
                <div key={x.l} className="rounded-xl px-3 py-2" style={{ background: "var(--surface-3)" }}>
                  <div className="text-[11px] font-bold" style={{ color: "var(--muted)" }}>{x.l}</div>
                  <div className="font-display text-[22px] font-extrabold tabular-nums">{x.v}</div>
                </div>
              ))}
            </div>
            <p className="text-[12px] mt-2.5" style={{ color: "var(--muted)" }}>
              {d.sdr.pausadas} {d.sdr.pausadas === 1 ? "lead do SDR com a IA pausada" : "leads do SDR com a IA pausada"}.
              {d.sdr.interessadoEsperando > 0 && <> {d.sdr.interessadoEsperando} {d.sdr.interessadoEsperando === 1 ? "interessado aguardando" : "interessados aguardando"} atendimento há mais de 1 h.</>}
            </p>
          </Cartao>
        ) : null}
      </div>
    </div>
  );
}
