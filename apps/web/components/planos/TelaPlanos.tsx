"use client";

// Tela de Planos de quem está logado (upgrade) — layout B aprovado em 13/12/2026: abas por categoria, planos em linhas
// e o painel "Seu plano" ao lado (números de WhatsApp, prazo, total e um único botão). Tema claro, só cores do tema (var(--primary)).
// Com `escuro` (popup do login, 14/12/2026): menu de categorias à esquerda, uma cor por módulo e o painel "Seu plano" à direita (decisão #421).
// Todo o conteúdo e os valores vêm das mesmas regras de sempre (lib/planos.ts); o popup do login continua com o visual dele.
import { useEffect, useState } from "react";
import { Check } from "@/components/icons";
import { Aba } from "./AbaCategoria";
import {
  CATEGORIAS_PLANOS, descontoDoPrazo, formatarReais, maxQuantidade, mesesDeDias, opcoesMeses, rotuloMeses, rotuloQuantidade,
  semPrecoDeVenda, soUmUsuario, valorDoPlano, type CategoriaPlano, type PlanoPublico,
} from "@/lib/planos";

/** Computador (largura de 1024 px ou mais)? Decide onde fica o total com o botão: dentro do painel (PC) ou fixo embaixo da tela (celular). */
function useEhPC() {
  const [pc, setPc] = useState(() => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches);
  useEffect(() => {
    const m = window.matchMedia("(min-width: 1024px)");
    const f = () => setPc(m.matches);
    f(); m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return pc;
}

/** Vantagens curtas do plano em etiquetas (no máximo 5). */
function vantagens(p: PlanoPublico): string[] {
  const l: string[] = [];
  const maxQ = maxQuantidade(p);
  if (soUmUsuario(p)) l.push("1 usuário");
  else if (maxQ > 1) l.push(p.modulo === "INDIVIDUAL" ? `Até ${maxQ} WhatsApp` : `Até ${(p.usuarios ?? 1) * maxQ} usuários`);
  else if (p.modulo === "EMPRESARIAL" && p.usuarios) l.push(`${p.usuarios} usuários`);
  if (!p.gratis && !p.personalizado) {
    l.push(p.disparosPorPeriodo ? `${p.disparosPorPeriodo.toLocaleString("pt-BR")} disparos/${p.periodo}` : p.permiteDisparos === false ? "Sem disparos de campanha" : "Disparos sem limite");
  }
  if (p.gratis && p.testeDias) l.push(`Teste de ${p.testeDias} dias`);
  for (const r of p.recursos) if (l.length < 5) l.push(r);
  return l.slice(0, 5);
}

/** Texto dos disparos do plano (multiplica pelos pacotes no Business). */
function textoDisparos(p: PlanoPublico, mult: number) {
  if (p.disparosPorPeriodo) {
    const extra = p.pacoteDisparos ? ` • extra: ${p.pacoteDisparos.toLocaleString("pt-BR")}${p.precoPacoteDisparos ? ` por ${formatarReais(p.precoPacoteDisparos)}` : ""}` : "";
    return `${(p.disparosPorPeriodo * mult).toLocaleString("pt-BR")} disparos/${p.periodo}${extra}`;
  }
  return p.permiteDisparos === false ? "Sem disparos de campanha (só mensal)" : "Disparos sem limite no período";
}

/** Itens do checklist "Seu plano": a linha de disparos vem primeiro (com o total multiplicado) e nada se repete. */
function itensChecklist(p: PlanoPublico, comDisparos: boolean, mult: number): string[] {
  const itens = vantagens(p).filter((v) => !(comDisparos && /disparos/i.test(v)));
  if (comDisparos) itens.unshift(textoDisparos(p, mult));
  // Sem repetir o mesmo item (ex.: "10 usuários" escrito duas vezes nos recursos do plano)
  let temUsuarios = false;
  return itens.filter((t) => {
    const eUsuarios = /^\d[\d.]*\s*usu[aá]rios?\b/i.test(t);
    if (eUsuarios && temUsuarios) return false;
    if (eUsuarios) temUsuarios = true;
    return true;
  }).filter((t, i, arr) => arr.findIndex((x) => x.toLowerCase() === t.toLowerCase()) === i);
}

/** Painel "Seu plano" só para olhar (Super Admin): mostra como o cliente vê o plano, atualizando ao vivo na edição. */
export function PainelPlanoVivo({ plano }: { plano: PlanoPublico }) {
  const pago = !plano.gratis && !plano.personalizado && plano.precoAtual != null && !semPrecoDeVenda(plano);
  const lista = itensChecklist(plano, pago, 1);
  return (
    <aside className="card min-w-0 p-5 lg:sticky lg:top-3" data-testid="painel-plano-vivo">
      <b className="font-display text-[20px] [overflow-wrap:anywhere]">{plano.nome || "Sem nome"}</b>
      <p className="text-[13.5px]" style={{ color: "var(--muted)" }}>Como o cliente vê</p>
      <ul className="my-4 grid gap-2 text-[14px]">
        {lista.map((t, i) => (
          <li key={i} className="flex gap-2.5 [overflow-wrap:anywhere]"><Check size={15} className="mt-0.5 shrink-0" style={{ color: "var(--primary)" }} /><span>{t}</span></li>
        ))}
      </ul>
      <div className="flex items-baseline justify-between gap-3 border-t pt-3" style={{ borderColor: "var(--border)" }}>
        <span className="text-[13px]" style={{ color: "var(--muted)" }}>{plano.gratis ? "Teste" : "Preço"}</span>
        <b className="font-display text-[24px] font-extrabold tabular-nums" data-testid="preco-plano-vivo">
          {plano.gratis ? "Grátis" : plano.personalizado && plano.precoAtual == null ? "Sob consulta" : semPrecoDeVenda(plano) ? "Em breve" : <>{formatarReais(plano.precoAtual!)}<small className="text-[13px] font-normal" style={{ color: "var(--muted)" }}>/{plano.periodo}</small></>}
        </b>
      </div>
    </aside>
  );
}

export default function TelaPlanos({ planos, quantidadeInicial = 1, onEscolher, desabilitado, escuro }: {
  planos: PlanoPublico[];
  quantidadeInicial?: number;
  /** Quantidade (números ou pacotes) e meses escolhidos */
  onEscolher: (p: PlanoPublico, quantidade: number, meses: number) => void;
  desabilitado?: boolean;
  /** Visual escuro do popup da tela de login (abas grandes do modelo do dono) */
  escuro?: boolean;
}) {
  const categorias = CATEGORIAS_PLANOS.filter((c) => planos.some((p) => p.categoria === c.id));
  const [categoria, setCategoria] = useState<CategoriaPlano>(categorias[0]?.id ?? "INDIVIDUAL");
  const atual = categorias.some((c) => c.id === categoria) ? categoria : categorias[0]?.id ?? "INDIVIDUAL";
  const daCategoria = planos.filter((p) => p.categoria === atual);
  const [idEscolhido, setIdEscolhido] = useState<string | null>(null);
  const [qtd, setQtd] = useState(Math.max(1, quantidadeInicial));
  const [mesesEsc, setMesesEsc] = useState<number | null>(null);

  // Plano escolhido: o clicado; senão o destaque da categoria; senão o primeiro à venda
  const emBreve = (p: PlanoPublico) => semPrecoDeVenda(p);
  const plano = daCategoria.find((p) => p.id === idEscolhido) ?? daCategoria.find((p) => p.destaque && !emBreve(p)) ?? daCategoria.find((p) => !emBreve(p)) ?? null;
  // Login: categoria em que nada está à venda ainda mostra o primeiro plano, marcado "Em breve" e sem botão de compra
  const vitrine = !plano && escuro ? daCategoria[0] ?? null : null;
  const maxQ = plano ? maxQuantidade(plano) : 1;
  const q = Math.min(Math.max(1, qtd), maxQ);
  const opcoes = plano ? opcoesMeses(plano) : [];
  const base = plano ? mesesDeDias(plano.prazoDias) : 1;
  const meses = mesesEsc && (opcoes.length ? opcoes.includes(mesesEsc) : mesesEsc === base) ? mesesEsc : opcoes[0] ?? base;
  const valorDe = (p: PlanoPublico, m: number) => valorDoPlano(p, q, m);
  const pago = !!plano && !plano.gratis && !plano.personalizado && plano.precoAtual != null && !emBreve(plano);
  const pc = useEhPC();
  const frase = CATEGORIAS_PLANOS.find((c) => c.id === atual)?.frase ?? "";

  // Total e botão: no PC dentro do painel; no celular numa barra fixa embaixo da tela, ao alcance do polegar
  const barra = plano && (
    <div className="mt-4 border-t pt-3 max-lg:mt-0 max-lg:border-t-0 max-lg:pt-0" style={{ borderColor: "var(--border)" }}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[13px]" style={{ color: "var(--muted)" }}>Total{pago && opcoes.length > 1 ? ` • ${rotuloMeses(meses)}` : ""}</span>
        <b className="font-display text-[26px] font-extrabold tabular-nums" data-testid="total-plano">
          {plano.gratis ? "Grátis" : pago ? formatarReais(valorDe(plano, meses)) : "Sob consulta"}
        </b>
      </div>
      <button type="button" data-parte="botao" data-testid="continuar-plano" disabled={desabilitado || (plano.gratis && !escuro)} onClick={() => onEscolher(plano, q, meses)}
        className="btn-primary mt-3 flex !min-h-[52px] w-full items-center justify-center text-[15px] font-bold disabled:opacity-50">
        {plano.gratis ? (escuro ? plano.textoBotao || "Começar o teste grátis" : "Plano gratuito") : plano.textoBotao || "Continuar para o pagamento"}
      </button>
      {plano.condicoes && <p className="mt-2 whitespace-pre-line text-[11.5px] [overflow-wrap:anywhere]" style={{ color: "var(--muted)" }}>{plano.condicoes}</p>}
    </div>
  );

  /** Lista de vantagens do painel (login). Plano pago: a linha de disparos vem primeiro, com o total já multiplicado. */
  const checklist = (p: PlanoPublico, comDisparos: boolean, mult: number) => {
    const lista = itensChecklist(p, comDisparos, mult);
    return lista.map((t, i) => (
      <li key={i} className="flex gap-2.5 [overflow-wrap:anywhere]">
        <Check size={15} className="mt-0.5 shrink-0" style={{ color: "var(--primary)" }} />
        <span data-testid={comDisparos && i === 0 ? "disparos-painel" : undefined}>{t}</span>
      </li>
    ));
  };
  const barraBreve = vitrine && (
    <div className="mt-4 border-t pt-3 max-lg:mt-0 max-lg:border-t-0 max-lg:pt-0" style={{ borderColor: "var(--border)" }}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[13px]" style={{ color: "var(--muted)" }}>Ainda não está à venda</span>
        <b className="font-display text-[26px] font-extrabold" data-testid="total-plano">Em breve</b>
      </div>
      <button type="button" data-testid="continuar-plano" disabled className="btn-primary mt-3 flex !min-h-[52px] w-full items-center justify-center text-[15px] font-bold disabled:opacity-50">Em breve</button>
    </div>
  );
  const barraAtiva = plano ? barra : barraBreve;

  const escolherPlano = (p: PlanoPublico) => { if (!emBreve(p)) { setIdEscolhido(p.id); setMesesEsc(null); } };

  return (
    <div data-testid="tela-planos" className={escuro ? "tela-planos-escura" : undefined} data-cat={escuro ? atual : undefined}>
      {/* Categorias: no login, o menu lateral (dentro da grade); logado, abas de texto que rolam para o lado no celular */}
      {categorias.length > 1 && !escuro && (
        <div className="flex gap-1 overflow-x-auto no-scrollbar border-b" style={{ borderColor: "var(--border)" }} role="tablist" aria-label="Categoria de plano">
          {categorias.map((c) => (
            <button key={c.id} type="button" role="tab" aria-selected={c.id === atual} data-testid={`aba-categoria-${c.id}`} onClick={() => setCategoria(c.id)}
              className="-mb-px min-h-[48px] shrink-0 whitespace-nowrap border-b-[3px] px-4 text-[14px] font-bold"
              style={c.id === atual ? { borderColor: "var(--primary)", color: "var(--primary)" } : { borderColor: "transparent", color: "var(--muted)" }}>
              {c.titulo}
            </button>
          ))}
        </div>
      )}
      {!escuro && <p className="mt-2 text-[13px] [overflow-wrap:anywhere]" style={{ color: "var(--muted)" }}>{frase}</p>}

      <div className={escuro ? "mt-1 grid items-start gap-5 lg:grid-cols-[230px_minmax(0,1fr)_360px]" : "mt-4 grid items-start gap-5 lg:grid-cols-[1fr_380px]"}>
        {/* Login: categorias à esquerda (PC) ou botões que rolam para o lado (celular); cada módulo tem a sua cor */}
        {escuro && categorias.length > 1 && (
          <nav className="rail-cats flex min-w-0 max-w-full gap-2 overflow-x-auto no-scrollbar lg:grid lg:gap-1 lg:overflow-visible" role="tablist" aria-label="Categoria de plano">
            {categorias.map((c) => (
              <button key={c.id} type="button" role="tab" aria-selected={c.id === atual} data-cat={c.id} data-testid={`aba-categoria-${c.id}`} onClick={() => setCategoria(c.id)} className="rail-cat">
                <b className="font-display [overflow-wrap:anywhere]">{c.titulo}</b>
                <small className="hidden lg:block [overflow-wrap:anywhere]">{c.frase}</small>
              </button>
            ))}
          </nav>
        )}
        {escuro && <p className="text-[14px] lg:hidden [overflow-wrap:anywhere]" style={{ color: "var(--muted)" }}>{frase}</p>}
        {/* Lista de planos */}
        <div className="grid gap-3 min-w-0" role="radiogroup" aria-label="Escolha do plano" data-testid="lista-planos">
          {daCategoria.map((p) => {
            const on = plano?.id === p.id;
            const breve = emBreve(p);
            const preco = breve ? "Em breve" : p.gratis ? "Grátis" : p.precoAtual != null ? formatarReais(valorDoPlano(p, 1, mesesDeDias(p.prazoDias))) : p.personalizado ? "Sob consulta" : "—";
            return (
              <article key={p.id} role="radio" aria-checked={on} aria-disabled={breve} tabIndex={breve ? -1 : 0} data-testid={`plano-${p.slug}`} data-destaque={p.destaque ? "1" : undefined}
                onClick={() => escolherPlano(p)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); escolherPlano(p); } }}
                className="relative flex min-w-0 cursor-pointer items-start gap-3.5 rounded-2xl border-[1.5px] p-4 lg:items-center lg:px-5"
                style={{ borderColor: on ? "var(--primary)" : "var(--border)", background: on && escuro ? "var(--primary-soft)" : "var(--surface)", boxShadow: on && !escuro ? "0 0 0 3px var(--primary-soft)" : undefined, opacity: breve ? 0.6 : 1, cursor: breve ? "not-allowed" : "pointer" }}>
                <span className="mt-0.5 grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full border-2 lg:mt-0" style={{ borderColor: on ? "var(--primary)" : "var(--border)", background: on ? "var(--primary)" : "transparent" }} aria-hidden>
                  {on && <i className="block h-2 w-2 rounded-full bg-white" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <h3 className="font-display text-[16px] font-extrabold [overflow-wrap:anywhere]">{p.nome}</h3>
                    {p.destaque && <span className="rounded-full px-2 py-0.5 text-[11.5px] font-bold" style={{ background: "var(--primary)", color: escuro ? "#0b1a33" : "#fff" }}>Mais escolhido</span>}
                    {p.selo && <span className="rounded-full px-2 py-0.5 text-[11.5px] font-bold" style={{ background: "var(--primary-soft)", color: "var(--primary-dark)" }}>{p.selo}</span>}
                  </div>
                  {p.frase && <p className="mt-0.5 text-[13px] [overflow-wrap:anywhere]" style={{ color: "var(--muted)" }}>{p.frase}</p>}
                  {/* Login: as vantagens vão para o painel "Seu plano"; a linha fica só com nome, frase e preço */}
                  {!escuro && <div className="mt-2 flex flex-wrap gap-1.5">
                    {vantagens(p).map((v, i, arr) => <span key={i} data-testid={i === arr.findIndex((x) => /disparos/i.test(x)) ? "disparos-plano" : undefined} className="rounded-full px-2.5 py-0.5 text-[12px] [overflow-wrap:anywhere]" style={{ background: "var(--surface-3)", border: "1px solid var(--border)" }}>{v}</span>)}
                  </div>}
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  <b className="font-display text-[18px] font-extrabold lg:text-[22px]" data-testid={breve ? "plano-em-breve" : undefined}>{preco}</b>
                  {!breve && !p.gratis && p.precoAtual != null && <small className="block text-[12px] font-medium" style={{ color: "var(--muted)" }}>/{p.periodo}</small>}
                </div>
              </article>
            );
          })}
        </div>

        {/* Painel "Seu plano": escolhas e o único botão */}
        <aside className="card min-w-0 p-5 lg:sticky lg:top-3" data-testid="painel-seu-plano">
          {vitrine ? (
            <>
              <div className="hidden lg:block">
                <b className="font-display text-[20px] [overflow-wrap:anywhere]">{vitrine.nome}</b>
                <p className="text-[13.5px]" style={{ color: "var(--muted)" }}>Seu plano</p>
                <ul className="my-4 grid gap-2 text-[14px]">{checklist(vitrine, false, 1)}</ul>
              </div>
              {pc && barraBreve}
            </>
          ) : !plano ? <p className="text-[13px]" style={{ color: "var(--muted)" }}>Nenhum plano à venda nesta categoria.</p> : (
            <>
              {escuro ? (
                <div className="hidden lg:block">
                  <b className="font-display text-[20px] [overflow-wrap:anywhere]">{plano.nome}</b>
                  <p className="text-[13.5px]" style={{ color: "var(--muted)" }}>Seu plano</p>
                  <ul className="my-4 grid gap-2 text-[14px]">{checklist(plano, pago, plano.modulo === "EMPRESARIAL" ? q : 1)}</ul>
                </div>
              ) : (
                <>
                  <b className="font-display text-[17px] [overflow-wrap:anywhere]">Seu plano</b>
                  <p className="mb-4 text-[13px] [overflow-wrap:anywhere]" style={{ color: "var(--muted)" }}>{plano.nome}</p>
                </>
              )}

              {(maxQ > 1 || soUmUsuario(plano)) && (
                <div data-testid="seletor-quantidade">
                  <p className="mb-1.5 text-[12px]" style={{ color: "var(--muted)" }}>{soUmUsuario(plano) ? "Usuário" : plano.modulo === "INDIVIDUAL" ? "Números de WhatsApp" : "Usuários"}</p>
                  <div className={escuro ? "flex w-full overflow-hidden rounded-xl border" : "inline-flex max-w-full flex-wrap overflow-hidden rounded-xl border"} style={{ borderColor: "var(--border)" }}>
                    {Array.from({ length: maxQ }, (_, i) => i + 1).map((n) => (
                      <button key={n} type="button" onClick={() => setQtd(n)} aria-pressed={q === n} data-testid={`qtd-${n}`}
                        className={`min-h-[44px] min-w-[48px] border-l px-3 text-[14px] font-bold first:border-l-0 ${escuro ? "min-w-0 flex-1" : ""}`}
                        style={q === n ? { background: "var(--primary)", color: "#fff", borderColor: "var(--primary)" } : { borderColor: "var(--border)" }}>
                        {plano.modulo === "INDIVIDUAL" ? n : (plano.usuarios ?? 1) * n}
                      </button>
                    ))}
                  </div>
                  {q > 1 && <p className="mt-1.5 text-[12px]" style={{ color: "var(--muted)" }} data-testid="rotulo-quantidade">{rotuloQuantidade(plano, q)}</p>}
                </div>
              )}

              {/* Disparos do plano escolhido (multiplicam pelos pacotes no Business) */}
              {pago && !escuro && (
                <p className="mt-3 text-[12.5px] font-bold [overflow-wrap:anywhere]" data-testid="disparos-painel" style={{ color: "var(--primary-dark)" }}>
                  {plano.disparosPorPeriodo
                    ? <>{(plano.disparosPorPeriodo * (plano.modulo === "EMPRESARIAL" ? q : 1)).toLocaleString("pt-BR")} disparos/{plano.periodo}{plano.pacoteDisparos ? <span className="font-semibold" style={{ color: "var(--muted)" }}> • extra: {plano.pacoteDisparos.toLocaleString("pt-BR")}{plano.precoPacoteDisparos ? ` por ${formatarReais(plano.precoPacoteDisparos)}` : ""}</span> : null}</>
                    : plano.permiteDisparos === false ? <>Sem disparos de campanha (só mensal)</> : <>Disparos sem limite no período</>}
                </p>
              )}

              {pago && opcoes.length > 1 && (
                <div className="mt-4" data-testid="seletor-prazo">
                  <p className="mb-1.5 text-[12px]" style={{ color: "var(--muted)" }}>Pagar por quanto tempo</p>
                  <div className={escuro ? "flex overflow-hidden rounded-xl border" : "grid gap-2"} style={escuro ? { borderColor: "var(--border)" } : undefined} role="radiogroup" aria-label="Prazo">
                    {opcoes.map((m) => {
                      const d = descontoDoPrazo(plano, m);
                      const on = m === meses;
                      return (
                        escuro ? (
                          <button key={m} type="button" role="radio" aria-checked={on} data-testid={`prazo-${m}`} onClick={() => setMesesEsc(m)}
                            className="flex min-h-[48px] min-w-0 flex-1 flex-col items-center justify-center border-l px-1 py-1 text-[13.5px] font-bold first:border-l-0"
                            style={on ? { background: "var(--primary)", color: "#0b1a33", borderColor: "var(--primary)" } : { borderColor: "var(--border)" }}>
                            <span className="whitespace-nowrap">{rotuloMeses(m)}</span>
                            {d > 0 && <i className="text-[11px] font-semibold not-italic">−{d.toLocaleString("pt-BR")}%</i>}
                          </button>
                        ) : (
                        <button key={m} type="button" role="radio" aria-checked={on} data-testid={`prazo-${m}`} onClick={() => setMesesEsc(m)}
                          className="flex min-h-[48px] items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-left text-[14px]"
                          style={on ? { borderColor: "var(--primary)", background: "var(--primary-soft)", borderWidth: 1.5 } : { borderColor: "var(--border)" }}>
                          <span className="min-w-0">{rotuloMeses(m)}{d > 0 && <i className="ml-1.5 text-[12px] font-bold not-italic" style={{ color: "#18864b" }}>−{d.toLocaleString("pt-BR")}%</i>}</span>
                          <b className="shrink-0 tabular-nums">{formatarReais(valorDe(plano, m))}</b>
                        </button>
                        )
                      );
                    })}
                  </div>
                </div>
              )}

              {pc && barra}
              {plano.ofertaTexto && (
                <p className="mt-3 flex gap-2 text-[12.5px] [overflow-wrap:anywhere]" style={{ color: "var(--muted)" }}><Check size={15} className="mt-0.5 shrink-0" style={{ color: "var(--primary)" }} />{plano.ofertaTexto}</p>
              )}
            </>
          )}
        </aside>
        {!pc && (plano || vitrine) && (
          <div className={`sticky bottom-0 z-10 border-t pb-4 pt-3 ${escuro ? "-mx-3 px-3" : "-mx-4 px-4"}`} style={{ background: escuro ? "rgba(10,23,48,.96)" : "var(--surface)", borderColor: "var(--border)" }}>{barraAtiva}</div>
        )}
      </div>
    </div>
  );
}
