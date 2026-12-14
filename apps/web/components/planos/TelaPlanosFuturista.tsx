"use client";

// Tela "Planos e Preços" do popup do login — visual futurista (referência: planos-futurista.html, aprovada em 14/12/2026).
// Cartões lado a lado (empilhados no celular), cantos cortados, borda girando no plano em destaque, quantidade e botão em cada cartão.
// Todo conteúdo e todo valor vêm das mesmas regras de sempre (lib/planos.ts → /api/planos): nada de preço escrito aqui.
import { useEffect, useMemo, useState } from "react";
import { CATEGORIAS_PLANOS, formatarReais, maxQuantidade, mesesDeDias, rotuloQuantidade, semPrecoDeVenda, soUmUsuario, valorDoPlano, type CategoriaPlano, type PlanoPublico } from "@/lib/planos";

/** Carrega as fontes do visual (só quando a tela abre; as outras telas do site não pagam por elas). */
function usarFontes() {
  useEffect(() => {
    if (document.getElementById("fontes-planos-futurista")) return;
    const l = document.createElement("link");
    l.id = "fontes-planos-futurista";
    l.rel = "stylesheet";
    l.href = "https://fonts.googleapis.com/css2?family=Unbounded:wght@700&family=Chakra+Petch:wght@400;500;600;700&display=swap";
    document.head.appendChild(l);
  }, []);
}

/** Linhas curtas do cartão (usuários, disparos, leads, teste grátis e recursos). `comuns` = recursos que já aparecem no bloco "Incluído nesta categoria". */
function linhasDoPlano(p: PlanoPublico, comuns: Set<string>, q: number): string[] {
  const l: string[] = [];
  const maxQ = maxQuantidade(p);
  if (soUmUsuario(p)) l.push("1 usuário");
  else if (maxQ > 1) l.push(p.modulo === "INDIVIDUAL" ? `Até ${maxQ} WhatsApp` : `Até ${(p.usuarios ?? 1) * maxQ} usuários`);
  else if (p.modulo === "EMPRESARIAL" && p.usuarios) l.push(`${p.usuarios} usuários`);
  if (!p.gratis && !p.personalizado) {
    // Business: os disparos multiplicam pelos pacotes de usuários escolhidos
    l.push(p.disparosPorPeriodo ? `${(p.disparosPorPeriodo * (p.modulo === "EMPRESARIAL" ? q : 1)).toLocaleString("pt-BR")} disparos/${p.periodo}` : p.permiteDisparos === false ? "Sem disparos de campanha" : "Disparos sem limite");
  }
  if (!p.gratis && !p.personalizado && p.disparosPorPeriodo && p.pacoteDisparos) l.push(`Extra: ${p.pacoteDisparos.toLocaleString("pt-BR")} disparos${p.precoPacoteDisparos ? ` por ${formatarReais(p.precoPacoteDisparos)}` : ""}`);
  if (p.limiteLeads) l.push(`Até ${p.limiteLeads.toLocaleString("pt-BR")} leads`);
  if (p.gratis && p.testeDias) l.push(`Teste de ${p.testeDias} dias`);
  // Recursos do plano: sem repetir o que já está nas linhas acima (ex.: "3 usuários" escrito nos dois lugares)
  const temUsuarios = l.some((x) => /usu[aá]rio/i.test(x));
  for (const r of p.recursos) {
    if (comuns.has(r) || l.some((x) => x.toLowerCase() === r.toLowerCase())) continue;
    if (temUsuarios && /^\d[\d.]*\s*usu[aá]rios?\b/i.test(r)) continue;
    l.push(r);
  }
  return l.slice(0, 6);
}

export default function TelaPlanosFuturista({ planos, quantidadeInicial = 1, onEscolher, onFalarEquipe, desabilitado }: {
  planos: PlanoPublico[];
  quantidadeInicial?: number;
  /** Quantidade (números ou pacotes) e meses do plano (o prazo maior se escolhe no pagamento) */
  onEscolher: (p: PlanoPublico, quantidade: number, meses: number) => void;
  /** "Fale com a nossa equipe": abre o contato que já existe */
  onFalarEquipe: () => void;
  desabilitado?: boolean;
}) {
  usarFontes();
  const categorias = CATEGORIAS_PLANOS.filter((c) => planos.some((p) => p.categoria === c.id));
  const [categoria, setCategoria] = useState<CategoriaPlano>(categorias[0]?.id ?? "INDIVIDUAL");
  const atual = categorias.some((c) => c.id === categoria) ? categoria : categorias[0]?.id ?? "INDIVIDUAL";
  const daCategoria = planos.filter((p) => p.categoria === atual);
  const frase = CATEGORIAS_PLANOS.find((c) => c.id === atual)?.frase ?? "";
  // Quantidade escolhida em cada cartão
  const [qtds, setQtds] = useState<Record<string, number>>({});

  // "Incluído nesta categoria": recursos que TODOS os planos à venda da categoria têm (só com 2 planos ou mais; sem nenhum, o bloco some)
  const comuns = useMemo(() => {
    const venda = daCategoria.filter((p) => !semPrecoDeVenda(p));
    const base = venda.length ? venda : daCategoria;
    if (base.length < 2) return [] as string[];
    return base[0]!.recursos.filter((r) => base.every((p) => p.recursos.includes(r)));
  }, [daCategoria]);
  const setComuns = useMemo(() => new Set(comuns), [comuns]);

  return (
    <div data-testid="tela-planos" className="tela-fut">
      {/* Cabeçalho enxuto: título em degradê e a frase (sem animação de fundo — o login atrás já tem os circuitos) */}
      <div className="mb-5">
        <p className="fut-display bg-gradient-to-r from-[#25D366] via-[#2DD4FF] to-[#B29CFF] bg-clip-text text-[1.6rem] leading-[1.15] text-transparent sm:text-4xl [overflow-wrap:anywhere]">O futuro do disparo<br className="sm:hidden" /> inteligente.</p>
        <p className="mt-2 text-[15px] leading-snug text-[#C3D2E3] sm:text-base">Sua fila trabalha na nuvem, 24 horas por dia, com IA que atende e qualifica.</p>
      </div>

      {categorias.length > 1 && (
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Categoria de plano">
          {categorias.map((c) => {
            const on = c.id === atual;
            return (
              <button key={c.id} type="button" role="tab" aria-selected={on} data-testid={`aba-categoria-${c.id}`} onClick={() => setCategoria(c.id)}
                className={`fut-corte min-h-12 max-w-full px-4 text-[15px] font-semibold [overflow-wrap:anywhere] sm:px-5 ${on ? "bg-gradient-to-r from-[#25D366] to-[#2DD4FF] text-[#04121C]" : "bg-[#101E35] text-[#C3D2E3] hover:bg-[#192D4D]"}`}>
                {c.titulo}
              </button>
            );
          })}
        </div>
      )}
      <p className="mt-4 text-base text-[#A9BBD0] [overflow-wrap:anywhere]" data-testid="frase-categoria">{frase}</p>

      <div className="mt-6 flex flex-wrap items-stretch justify-center gap-4" aria-live="polite" data-testid="lista-planos">
        {daCategoria.map((p) => {
          const breve = semPrecoDeVenda(p);
          const maxQ = maxQuantidade(p);
          const q = Math.min(Math.max(1, qtds[p.id] ?? quantidadeInicial), maxQ);
          const base = mesesDeDias(p.prazoDias);
          const pago = !p.gratis && !p.personalizado && !breve;
          const linhas = linhasDoPlano(p, setComuns, q);
          const iDisp = linhas.findIndex((x) => /disparos/i.test(x));
          const antigo = pago && q === 1 && p.precoAntigo && p.precoAtual != null && p.precoAntigo > p.precoAtual ? p.precoAntigo : null;
          const rotuloBotao = p.gratis ? p.textoBotao || "Começar o teste grátis" : p.personalizado ? p.textoBotao || "Falar com a equipe" : p.textoBotao || `Assinar ${p.nome}`;
          return (
            <div key={p.id} className={`flex w-full max-w-sm sm:w-64 lg:w-0 lg:min-w-52 lg:flex-1 ${daCategoria.length < 4 ? "lg:max-w-sm" : "lg:max-w-none"} ${p.destaque ? "fut-brilho" : ""}`}>
              <article data-testid={`plano-${p.slug}`} data-destaque={p.destaque ? "1" : undefined} data-plano={p.nome}
                className={`fut-corte flex w-full ${p.destaque ? "fut-quente" : "fut-moldura"}`}>
                <div className={`fut-corte flex w-full min-w-0 flex-col p-5 ${p.destaque ? "bg-[#0B1628]" : "bg-[#0A1424]"}`}>
                  <div className="min-h-7">
                    {p.destaque ? <p className="inline-block bg-[#25D366] px-2.5 py-1 text-sm font-bold text-[#04150B]">Mais escolhido</p>
                      : p.selo ? <p className="inline-block bg-[#13213A] px-2.5 py-1 text-sm font-bold text-[#2DD4FF] [overflow-wrap:anywhere]">{p.selo}</p> : null}
                  </div>
                  <h3 className="mt-3 text-2xl font-bold [overflow-wrap:anywhere]">{p.nome}</h3>
                  {p.frase && <p className="mt-1 text-[14px] text-[#A9BBD0] [overflow-wrap:anywhere]">{p.frase}</p>}
                  <ul className="mt-3 space-y-1.5 text-[#A9BBD0]">
                    {linhas.map((t, i) => <li key={i} data-testid={i === iDisp ? "disparos-plano" : undefined} className="[overflow-wrap:anywhere]">{t}</li>)}
                  </ul>

                  <div className="mt-auto">
                    {!breve && (maxQ > 1 || soUmUsuario(p)) && (
                      <div className="mt-5" data-testid="seletor-quantidade">
                        <p className="text-sm text-[#8FA3BC]">{soUmUsuario(p) ? "Usuário" : p.modulo === "INDIVIDUAL" ? "Números de WhatsApp" : "Usuários + admin"}</p>
                        <div className="mt-2 flex gap-1">
                          {Array.from({ length: maxQ }, (_, i) => i + 1).map((n) => (
                            <button key={n} type="button" data-testid={`qtd-${n}`} aria-pressed={q === n} onClick={() => setQtds((s) => ({ ...s, [p.id]: n }))}
                              className={`h-11 min-w-0 flex-1 text-sm font-bold ring-1 ring-inset ${q === n ? "bg-[#2DD4FF] text-[#04121C] ring-[#2DD4FF]" : "text-[#C3D2E3] ring-[#2A3E5E] hover:bg-[#13213A]"}`}>
                              {p.modulo === "INDIVIDUAL" ? n : (p.usuarios ?? 1) * n}
                            </button>
                          ))}
                        </div>
                        {q > 1 && <p className="mt-1.5 text-[12px] text-[#8FA3BC] [overflow-wrap:anywhere]" data-testid="rotulo-quantidade">{rotuloQuantidade(p, q)}</p>}
                      </div>
                    )}

                    <div className="mt-6">
                      {breve ? (
                        <p className="text-3xl font-bold text-[#8FA3BC]" data-testid="plano-em-breve">Em breve</p>
                      ) : p.gratis ? (
                        <p className="text-4xl font-bold" data-testid="total-plano">Grátis</p>
                      ) : p.personalizado ? (
                        <p className="text-3xl font-bold [overflow-wrap:anywhere]" data-testid="total-plano">Sob consulta</p>
                      ) : (
                        <>
                          <p className="h-6 text-[#8FA3BC]">{antigo ? <><span className="sr-only">De </span><s>{formatarReais(antigo)}</s></> : null}</p>
                          <p className="flex flex-wrap items-baseline gap-x-1.5">
                            <span className="text-[1.6rem] font-bold leading-tight tabular-nums xl:text-[1.9rem]" data-testid="total-plano">{formatarReais(valorDoPlano(p, q, base))}</span>
                            <span className="text-[#8FA3BC]">/{p.periodo}</span>
                          </p>
                        </>
                      )}
                      {!breve && (
                        <button type="button" data-testid="continuar-plano" disabled={desabilitado} onClick={() => onEscolher(p, q, base)}
                          className={`fut-corte mt-4 block min-h-[52px] w-full px-3 py-3.5 text-center font-bold [overflow-wrap:anywhere] disabled:opacity-50 ${p.destaque ? "bg-gradient-to-r from-[#25D366] via-[#2DD4FF] to-[#B29CFF] text-[#04121C] hover:brightness-110" : "bg-[#16263F] text-white hover:bg-[#21375A]"}`}>
                          {rotuloBotao}
                        </button>
                      )}
                      {!breve && p.ofertaTexto && <p className="mt-2 text-[12.5px] text-[#A9BBD0] [overflow-wrap:anywhere]">{p.ofertaTexto}</p>}
                      {!breve && p.condicoes && <p className="mt-2 whitespace-pre-line text-[11.5px] text-[#8FA3BC] [overflow-wrap:anywhere]">{p.condicoes}</p>}
                    </div>
                  </div>
                </div>
              </article>
            </div>
          );
        })}
        {daCategoria.length === 0 && <p className="text-[#A9BBD0]">Nenhum plano nesta categoria.</p>}
      </div>

      {comuns.length > 0 && (
        <section className="mt-10 border-t border-[#1B2A44] pt-6" data-testid="incluido-categoria">
          <h3 className="fut-display text-lg">Incluído nesta categoria</h3>
          <ul className="mt-4 flex flex-wrap gap-2">
            {comuns.map((t) => <li key={t} className="min-w-0 border-l-2 border-[#25D366] bg-[#0D1A2E] px-4 py-2.5 [overflow-wrap:anywhere]">{t}</li>)}
          </ul>
        </section>
      )}

      <p className="mt-8 text-center text-[#A9BBD0]">
        <button type="button" onClick={onFalarEquipe} data-testid="fale-com-equipe" className="min-h-12 px-2 font-semibold text-[#2DD4FF] underline underline-offset-4">Fale com a nossa equipe</button>
      </p>
    </div>
  );
}
