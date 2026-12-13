"use client";

// Editor de planos do Super Admin, com prévia ao vivo do popup.
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CATEGORIAS_PLANOS, soUmUsuario, categoriasDoModulo, nomeCategoria, nomeModulo, descontoDaPosicao, descontoDoPrazo, opcoesMeses, ipsDoPlano, custoIpsPorMes, lerReais, formatarReais, maxQuantidade, precoComQuantidade, rotuloQuantidade, semPrecoDeVenda, type CategoriaPlano, type PlanoPublico } from "@/lib/planos";
import { PlanosComAbas } from "@/components/planos/PopupPlanos";
import { Pencil, X } from "@/components/icons";
import { useToast } from "@/components/app/Toast";
import CampoLimite from "@/components/app/CampoLimite";
import { alternarVisivel, definirDestaque, duplicarPlano, excluirPlano, moverPlano, novoPlano, salvarPlano } from "./actions";


const reais = (c: number | null) => (c == null ? "" : (c / 100).toFixed(2).replace(".", ","));

export default function EditorPlanos({ planos }: { planos: PlanoPublico[] }) {
  const router = useRouter();
  const toast = useToast();
  const [editando, setEditando] = useState<PlanoPublico | null>(null);
  const [erroForm, setErroForm] = useState("");
  const [pendente, iniciar] = useTransition();

  const executar = (fn: () => Promise<{ ok: boolean; mensagem: string }>) =>
    iniciar(async () => {
      const r = await fn();
      if (r.mensagem) toast(r.mensagem, r.ok ? "ok" : "erro");
      router.refresh();
    });

  const visiveis = planos.filter((p) => p.visivel);
  const [novo, setNovo] = useState(false);
  // Aba (categoria) em exibição e menu "⋯" aberto
  const [aba, setAba] = useState<CategoriaPlano>(CATEGORIAS_PLANOS[0].id);
  const [menu, setMenu] = useState<string | null>(null);
  const abaAtual = aba;
  const grupo = planos.filter((p) => p.categoria === abaAtual);

  return (
    <>
      {/* Novo plano (decisão #111): nasce oculto e sem preço */}
      <div className="card p-3 mt-3">
        {!novo ? (
          <button type="button" className="btn-primary" onClick={() => setNovo(true)}>+ Novo plano</button>
        ) : (
          <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            iniciar(async () => { const r = await novoPlano(fd); toast(r.mensagem, r.ok ? "ok" : "erro"); if (r.ok) { setNovo(false); router.refresh(); } });
          }}>
            <div><label className="label" htmlFor="novo-nome">Nome do plano</label><input id="novo-nome" name="nome" className="input !w-[220px]" required maxLength={60} /></div>
            <div><label className="label" htmlFor="novo-modulo">Módulo</label>
              <select id="novo-modulo" name="modulo" className="input !w-auto"><option value="EMPRESARIAL">Business</option><option value="INDIVIDUAL">Individual</option></select></div>
            <div><label className="label" htmlFor="novo-categoria">Categoria (aba do popup)</label>
              <select id="novo-categoria" name="categoria" className="input !w-auto" defaultValue="">
                <option value="">Automática (Individual ou Business)</option>
                {CATEGORIAS_PLANOS.filter((c) => c.id === "REDES" || c.id === "REDES_DISPAROS").map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}
              </select></div>
            <button className="btn-primary" disabled={pendente}>Criar</button>
            <button type="button" className="btn-ghost" onClick={() => setNovo(false)}>Cancelar</button>
            <p className="help w-full">O plano nasce <b>oculto</b>. Depois clique em <b>Editar</b>: a <b>categoria</b> define em qual aba do popup ele aparece (Individual, Business, Redes Sociais ou Redes Sociais + Envios).</p>
          </form>
        )}
      </div>
      {/* Abas por categoria (a mesma separação do popup do login): uma categoria por vez */}
      <div className="mt-4 flex shrink-0 gap-1 overflow-x-auto no-scrollbar border-b" style={{ borderColor: "var(--border)" }} role="tablist" aria-label="Categoria de plano">
        {CATEGORIAS_PLANOS.map((cat) => {
          const qtd = planos.filter((p) => p.categoria === cat.id).length;
          const on = cat.id === abaAtual;
          return (
            <button key={cat.id} type="button" role="tab" aria-selected={on} data-testid={`grupo-${cat.id}`} onClick={() => { setAba(cat.id); setMenu(null); }}
              className="-mb-px flex min-h-[48px] shrink-0 items-center gap-1.5 whitespace-nowrap border-b-[3px] px-4 text-[14px] font-bold"
              style={on ? { borderColor: "var(--primary)", color: "var(--primary)" } : { borderColor: "transparent", color: "var(--muted)" }}>
              {cat.titulo}
              <span className="rounded-full px-2 text-[12px] tabular-nums" style={{ background: on ? "var(--primary-soft)" : "var(--surface-3)", color: on ? "var(--primary-dark)" : "var(--muted)" }}>{qtd}</span>
            </button>
          );
        })}
      </div>
      <div className="card mt-3 shrink-0 overflow-hidden !p-0" data-testid="lista-planos-admin">
        <div className="hidden lg:grid grid-cols-[64px_minmax(0,1fr)_170px_130px_90px_150px] items-center gap-3 border-b px-5 py-2.5 text-[12px]" style={{ borderColor: "var(--border)", color: "var(--muted)", background: "var(--surface-3)" }}>
          <span>Ordem</span><span>Plano</span><span>Preço</span><span>No popup</span><span>Destaque</span><span />
        </div>
        {grupo.length === 0 && <p className="help p-4">Nenhum plano nesta categoria ainda. Crie em “+ Novo plano” ou mude a categoria de um plano em Editar.</p>}
        {grupo.map((p, i) => (
          <div key={p.id} data-plano={p.nome} role="row"
            className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 border-b px-4 py-3 last:border-b-0 lg:grid-cols-[64px_minmax(0,1fr)_170px_130px_90px_150px] lg:px-5"
            style={{ borderColor: "var(--border)", boxShadow: p.destaque ? "inset 4px 0 0 var(--primary)" : undefined, background: p.destaque ? "var(--primary-soft)" : undefined }}>
            <div className="flex gap-1 lg:flex-col lg:gap-0.5">
              <button className="btn-ghost !h-[22px] !min-h-0 !px-2 !py-0 !text-[11px]" disabled={pendente || i === 0} onClick={() => executar(() => moverPlano(p.id, -1))} aria-label={`Subir ${p.nome}`}>↑</button>
              <button className="btn-ghost !h-[22px] !min-h-0 !px-2 !py-0 !text-[11px]" disabled={pendente || i === grupo.length - 1} onClick={() => executar(() => moverPlano(p.id, 1))} aria-label={`Descer ${p.nome}`}>↓</button>
            </div>
            <div className="min-w-0" style={{ opacity: p.visivel ? 1 : 0.55 }}>
              <b className="text-[15px] [overflow-wrap:anywhere]">{p.nome}</b>{p.gratis && <span className="chip ml-1.5" style={{ background: "var(--surface-3)", color: "var(--muted)" }}>Teste grátis</span>}
              <span className="help mt-0.5 block text-[12.5px] [overflow-wrap:anywhere]" data-testid="aba-do-plano">{nomeCategoria(p.categoria)} • {nomeModulo(p.modulo)} • {p.personalizado ? "Sob medida" : `${p.usuarios ?? "—"} ${p.usuarios === 1 ? "usuário" : "usuários"}`}{p.disparosPorPeriodo ? ` • ${p.disparosPorPeriodo.toLocaleString("pt-BR")}/${p.periodo} (por disparo)` : ""}</span>
            </div>
            <div className="col-span-2 font-bold tabular-nums lg:col-span-1" style={{ opacity: p.visivel ? 1 : 0.55 }}>
              {p.gratis ? "Grátis" : p.personalizado && p.precoAtual == null ? "Sob consulta" : semPrecoDeVenda(p) ? <span style={{ color: "#b45309" }} data-testid="preco-em-breve">Em breve — defina o preço</span> : <>{formatarReais(p.precoAtual!)}<small className="font-normal" style={{ color: "var(--muted)" }}>/{p.periodo}</small></>}
            </div>
            <div className="col-span-2 flex items-center justify-between gap-2 lg:contents">
              <button type="button" role="switch" aria-checked={p.visivel} disabled={pendente} onClick={() => executar(() => alternarVisivel(p.id, !p.visivel))}
                className="flex min-h-[44px] items-center gap-2 text-[13px] font-bold" style={{ color: p.visivel ? "#18864b" : "var(--muted)" }}>
                <span className="relative block h-[22px] w-[38px] shrink-0 rounded-full" style={{ background: p.visivel ? "#18864b" : "#c5ccd6" }}>
                  <span className="absolute top-0.5 block h-[18px] w-[18px] rounded-full bg-white" style={{ left: p.visivel ? 18 : 2 }} />
                </span>
                {p.visivel ? "Aparece" : "Oculto"}
              </button>
              <button type="button" disabled={pendente || p.destaque} onClick={() => executar(() => definirDestaque(p.id))} aria-pressed={p.destaque}
                className="grid h-[44px] w-[44px] place-items-center text-[24px] leading-none" style={{ color: p.destaque ? "var(--primary)" : "#c5ccd6" }}>
                <span aria-hidden>{p.destaque ? "★" : "☆"}</span><span className="sr-only">{p.destaque ? "Em destaque" : "Destacar"}</span>
              </button>
            </div>
            <div className="relative col-span-2 flex items-center gap-2 lg:col-span-1 lg:justify-end">
              <button className="btn-ghost !min-h-[44px] flex-1 justify-center !px-4 text-[13px] font-bold lg:flex-none" onClick={() => { setErroForm(""); setEditando(p); }}>
                <Pencil size={13} /> Editar
              </button>
              {!p.gratis && (
                <>
                  <button type="button" className="btn-ghost !min-h-[44px] !w-[44px] justify-center !px-0" aria-label={`Mais ações de ${p.nome}`} aria-expanded={menu === p.id} data-testid="mais-plano" onClick={() => setMenu(menu === p.id ? null : p.id)}>⋯</button>
                  {menu === p.id && (
                    <>
                      <button type="button" className="fixed inset-0 z-20 cursor-default" aria-label="Fechar menu" onClick={() => setMenu(null)} />
                      <div className="card absolute right-0 top-full z-30 mt-1 grid min-w-[150px] gap-0.5 p-1.5" role="menu">
                        <button className="btn-ghost !min-h-[44px] justify-start text-[13px]" role="menuitem" disabled={pendente} onClick={() => { setMenu(null); executar(() => duplicarPlano(p.id)); }}>Duplicar</button>
                        <button className="btn-ghost !min-h-[44px] justify-start text-[13px]" role="menuitem" style={{ color: "#b42318" }} disabled={pendente}
                          onClick={() => { setMenu(null); if (confirm(`Excluir o plano ${p.nome}? Só é possível se ninguém comprou.`)) executar(() => excluirPlano(p.id)); }}>Excluir</button>
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4">
        <h2 className="font-display font-bold text-[14px]">Prévia do popup</h2>
        <p className="help">É assim que o cliente vê ao clicar em “Planos” no login ({visiveis.length} {visiveis.length === 1 ? "plano visível" : "planos visíveis"}).</p>
        <div className="login-future rounded-[18px] p-4 mt-2 overflow-hidden">
          <div className="relative z-[1]">
            {visiveis.length === 0 ? (
              <div className="login-glass rounded-[18px] p-5 text-[13px] text-slate-300">Nenhum plano visível. Marque “Aparece” em pelo menos um plano.</div>
            ) : (
              <PlanosComAbas planos={visiveis} />
            )}
          </div>
        </div>
      </div>

      {editando && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3" style={{ background: "rgba(10,20,15,.55)" }} role="dialog" aria-modal="true" aria-label={`Editar plano ${editando.nome}`}>
          <form
            className="card w-full max-w-[640px] flex flex-col overflow-hidden"
            style={{ maxHeight: "88vh" }}
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              const id = editando.id;
              iniciar(async () => {
                const r = await salvarPlano(id, fd);
                if (!r.ok) { setErroForm(r.mensagem); return; }
                toast(r.mensagem);
                setEditando(null);
                router.refresh();
              });
            }}
          >
            <div className="flex items-start justify-between gap-2 px-4 pt-4 pb-3" style={{ borderBottom: "1px solid var(--border)" }}>
              <h2 className="font-display font-extrabold text-[16px]">Editar plano {editando.nome}</h2>
              <button type="button" className="btn-ghost !p-2" onClick={() => setEditando(null)} aria-label="Fechar"><X size={15} /></button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 grid sm:grid-cols-2 gap-2.5">
              <Campo nome="nome" rotulo="Nome do plano" valor={editando.nome} />
              {!editando.gratis && editando.categoria !== "SDR" && (
                <div>
                  <label className="label" htmlFor="f-categoria">Categoria (aba do popup)</label>
                  <select id="f-categoria" name="categoria" className="input" defaultValue={editando.categoria}>
                    {categoriasDoModulo(editando.modulo).map((c) => <option key={c} value={c}>{nomeCategoria(c)}</option>)}
                  </select>
                  <p className="help mt-0.5">Conta {nomeModulo(editando.modulo)}. Redes Sociais: só pacote mensal.</p>
                </div>
              )}
              {editando.categoria === "SDR" && <p className="help sm:col-span-2" data-testid="nota-sdr">Plano do <b>SDR</b>: validade de <b>30 dias por mês</b> (o cliente escolhe 1, 3, 6 ou 12 meses; defina abaixo o desconto de cada prazo), independente do plano principal. Os limites do SDR (leads, mensagens por dia) entram nas próximas etapas. Só é vendido com <b>preço</b> definido e <b>visível</b>.</p>}
              {editando.categoria !== "SDR" && <Campo nome="usuarios" rotulo={editando.personalizado ? "Usuários (opcional)" : "Quantidade de usuários (o Admin não conta)"} valor={editando.usuarios ?? ""} tipo="number" />}
              {!editando.gratis && (
                <>
                  <Campo nome="precoAntigo" rotulo="Preço antigo (riscado) — R$" valor={reais(editando.precoAntigo)} dica="Deixe vazio para não mostrar." />
                  <Campo nome="precoAtual" rotulo="Preço atual — R$" valor={reais(editando.precoAtual)} dica={editando.personalizado ? "Vazio = “Sob consulta”." : undefined} />
                </>
              )}
              <Campo nome="periodo" rotulo="Período (aparece após o preço)" valor={editando.periodo} dica="Ex.: mês" />
              {editando.categoria !== "SDR" && <Campo nome="prazoDias" rotulo="Prazo de acesso (dias)" valor={editando.prazoDias} tipo="number" />}
              {editando.categoria !== "SDR" && <>
              <CampoLimite
                valor={editando.limiteLeads}
                dica={editando.modulo === "EMPRESARIAL" ? "Limite da empresa (soma de todos os usuários). Pode ser ajustado em cada empresa." : "Máximo de leads da conta."}
              />
              <CampoLimite
                valor={editando.limiteMateriais ?? null}
                campo="limiteMateriais"
                id="f-limiteMateriais"
                rotulo="IA: máximo de materiais"
                placeholder="Máximo de materiais"
                dica="Materiais enviados por período do plano (Esquecer não devolve; zera na renovação)."
              />
              <CampoLimite
                valor={editando.limitePaginasMes ?? null}
                campo="limitePaginasMes"
                id="f-limitePaginasMes"
                rotulo="IA: páginas lidas por mês"
                placeholder="Máximo de páginas"
                dica="Cada página de site/PDF, imagem ou 3.000 letras de texto conta 1."
              />
              {!editando.gratis && !soUmUsuario(editando) && <PrecoPorQuantidade plano={editando} />}
              {!editando.gratis && !editando.personalizado && opcoesMeses(editando).length > 1 && <DescontoPorPrazo plano={editando} />}
              {!editando.gratis && !editando.personalizado && !soUmUsuario(editando) && editando.permiteDisparos !== false && <CustoDosIps plano={editando} />}
              {soUmUsuario(editando) && <p className="help sm:col-span-2" data-testid="nota-um-usuario">Redes Sociais Individual é para <b>1 usuário</b>: não tem escolha de números de WhatsApp (o plano não envia mensagens).</p>}
              </>}
              {!editando.gratis && editando.categoria !== "SDR" && (
                <>
                  <Campo nome="disparosPorPeriodo" rotulo="Disparos por período (vazio = sem limite)" valor={editando.disparosPorPeriodo ?? ""} tipo="number" dica="Plano por quantidade de envio: só mensagens de campanha contam." />
                  <Campo nome="pacoteDisparos" rotulo="Pacote extra: quantidade de disparos" valor={editando.pacoteDisparos ?? ""} tipo="number" dica="Vazio = não vende pacote extra." />
                  <Campo nome="precoPacoteDisparos" rotulo="Pacote extra: preço — R$" valor={reais(editando.precoPacoteDisparos ?? null)} />
                </>
              )}
              {editando.categoria !== "SDR" && <label className="flex items-start gap-2 cursor-pointer sm:col-span-2">
                <input type="checkbox" name="leadsAnuncios" id="f-leadsAnuncios" defaultChecked={!!editando.leadsAnuncios} className="w-4 h-4 mt-0.5 accent-emerald-600" />
                <span><b className="text-[13px]">Leads de anúncios incluído</b><span className="help block">Google Ads e Facebook/Instagram entram sozinhos e a IA atende (recurso pago).</span></span>
              </label>}
              {editando.gratis && (
                <>
                  <Campo nome="testeDias" rotulo="Teste grátis: dias" valor={editando.testeDias ?? ""} tipo="number" />
                  <Campo nome="testeDisparos" rotulo="Teste grátis: disparos" valor={editando.testeDisparos ?? ""} tipo="number" dica="Vazio = teste por dias, sem limite de disparos (aba Mensal). Preenchido = teste por disparos (aba Por disparo)." />
                </>
              )}
              <Campo nome="selo" rotulo="Selo (canto do cartão)" valor={editando.selo} dica="Ex.: 80% de desconto" />
              <Campo nome="textoBotao" rotulo="Texto do botão" valor={editando.textoBotao} />
              <Campo nome="frase" rotulo="Frase curta" valor={editando.frase} area larga />
              <Campo nome="condicoes" rotulo="Condições (texto pequeno abaixo do botão)" valor={editando.condicoes} area larga />
              <Campo nome="ofertaTexto" rotulo="Caixa de oferta (deixe vazio para não mostrar)" valor={editando.ofertaTexto} area larga />
              <Campo nome="recursos" rotulo="Recursos (um por linha)" valor={editando.recursos.join("\n")} area larga linhas={5} />
            </div>
            {erroForm && <p className="mx-4 mb-2 text-[12px] font-semibold text-[#b42318]">{erroForm}</p>}
            <div className="flex justify-end gap-2 px-4 py-3" style={{ borderTop: "1px solid var(--border)" }}>
              <button type="button" className="btn-ghost" onClick={() => setEditando(null)}>Cancelar</button>
              <button type="submit" className="btn-primary" disabled={pendente}>{pendente ? "Salvando…" : "Salvar plano"}</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

function Campo({ nome, rotulo, valor, tipo = "text", area, larga, linhas = 2, dica }: {
  nome: string; rotulo: string; valor: string | number; tipo?: string; area?: boolean; larga?: boolean; linhas?: number; dica?: string;
}) {
  return (
    <div className={larga ? "sm:col-span-2" : undefined}>
      <label className="label" htmlFor={`f-${nome}`}>{rotulo}</label>
      {area ? (
        <textarea id={`f-${nome}`} name={nome} className="input" rows={linhas} defaultValue={String(valor)} />
      ) : (
        <input id={`f-${nome}`} name={nome} className="input" type={tipo} min={tipo === "number" ? 0 : undefined} defaultValue={String(valor)} />
      )}
      {dica && <p className="help mt-0.5">{dica}</p>}
    </div>
  );
}

/** Preço por quantidade (decisão #113): máximo de números/pacotes, descontos por posição e a tabela de preços para conferir. */
function PrecoPorQuantidade({ plano }: { plano: PlanoPublico }) {
  const individual = plano.modulo === "INDIVIDUAL";
  const [max, setMax] = useState(individual ? Math.min(4, plano.maxWhatsapps ?? 1) : plano.maxPacotes ?? 1);
  const [desc, setDesc] = useState<string[]>(() => [2, 3, 4, 5].map((pos) => String(descontoDaPosicao(plano.descontos, pos)).replace(".", ",")));
  const [preco, setPreco] = useState(plano.precoAtual ?? 0);
  const descontos = desc.map((d) => Number(d.replace(",", ".")) || 0);
  // Acompanha o "Preço atual" digitado no mesmo formulário
  useEffect(() => {
    const el = document.getElementById("f-precoAtual") as HTMLInputElement | null;
    if (!el) return;
    const ler = () => { const v = Number(el.value.replace(/\./g, "").replace(",", ".")); setPreco(Number.isFinite(v) ? Math.round(v * 100) : 0); };
    el.addEventListener("input", ler);
    return () => el.removeEventListener("input", ler);
  }, []);
  const exemplo = preco > 0 ? preco : 10000;
  return (
    <div className="sm:col-span-2 rounded-xl p-3" style={{ border: "1px solid var(--border)" }} data-testid="preco-quantidade">
      <b className="text-[13px]">{individual ? "Números de WhatsApp (o cliente escolhe no cartão)" : "Pacotes de usuários (a empresa escolhe no cartão)"}</b>
      <p className="help">{individual ? "Máximo de números, contando o principal (até 4)." : `Cada pacote tem ${plano.usuarios ?? 1} usuários. 1 = quantidade fixa (ex.: Básico). Disparos e leads multiplicam pelos pacotes.`}</p>
      <div className="flex flex-wrap gap-2 mt-2 items-end">
        <div>
          <label className="label" htmlFor="f-max">{individual ? "Máximo de números" : "Máximo de pacotes"}</label>
          <input id="f-max" name={individual ? "maxWhatsapps" : "maxPacotes"} type="number" min={1} max={individual ? 4 : 10} className="input !w-[110px]" value={max} onChange={(e) => setMax(Math.max(1, Number(e.target.value) || 1))} />
        </div>
        {[2, 3, 4, 5].map((pos, i) => (
          <div key={pos}>
            <label className="label" htmlFor={`f-desconto${pos}`}>Desconto do {pos}º (%)</label>
            <input id={`f-desconto${pos}`} name={`desconto${pos}`} className="input !w-[90px]" inputMode="decimal" value={desc[i]} onChange={(e) => setDesc((d) => d.map((x, j) => (j === i ? e.target.value : x)))} />
          </div>
        ))}
      </div>
      {max > 1 && (
        <div className="mt-2 text-[12px]" data-testid="tabela-precos-quantidade">
          <p className="help">Conferência{preco > 0 ? "" : " (exemplo com o plano a R$ 100,00)"}:</p>
          <ul className="grid sm:grid-cols-2 gap-x-4">
            {Array.from({ length: Math.min(max, maxQuantidade({ ...plano, maxWhatsapps: max, maxPacotes: max })) }, (_, i) => i + 1).map((q) => (
              <li key={q}>{rotuloQuantidade(plano, q)}: <b>{formatarReais(precoComQuantidade(exemplo, descontos, q))}</b>{q > 1 ? <span className="help"> (o {q}º com −{descontoDaPosicao(descontos, q).toLocaleString("pt-BR")}%)</span> : null}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Prazo da compra (decisão #319): o cliente escolhe pagar 1, 3, 6 ou 12 meses; aqui o desconto de cada prazo (vazio = preço × meses). */
function DescontoPorPrazo({ plano }: { plano: PlanoPublico }) {
  const prazos = opcoesMeses(plano).slice(1).filter((m) => [3, 6, 12].includes(m)); // o 1º é o prazo do próprio plano (sem desconto)
  const [desc, setDesc] = useState<Record<number, string>>(() => Object.fromEntries([3, 6, 12].map((m) => [m, String(descontoDoPrazo(plano, m) || "").replace(".", ",")])));
  return (
    <div className="sm:col-span-2 rounded-xl p-3" style={{ border: "1px solid var(--border)" }} data-testid="desconto-prazo">
      <b className="text-[13px]">Prazo da compra (o cliente escolhe quantos meses paga)</b>
      <p className="help">O cliente pode pagar {opcoesMeses(plano).join(", ")} meses de uma vez. Sem desconto, o preço é o valor do período × os meses. Deixe vazio para não dar desconto.</p>
      <div className="flex flex-wrap gap-2 mt-2 items-end">
        {prazos.map((m) => (
          <div key={m}>
            <label className="label" htmlFor={`f-prazo${m}`}>Desconto de {m} meses (%)</label>
            <input id={`f-prazo${m}`} name={`prazo${m}`} className="input !w-[130px]" inputMode="decimal" value={desc[m]} onChange={(e) => setDesc((d) => ({ ...d, [m]: e.target.value }))} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Custo dos IPs (decisão #320): custo de 1 IP por mês, IPs necessários por quantidade (sempre IP inteiro) e flag para somar ao valor do plano.
 *  Flag desligado: o custo vira despesa automática em Financeiro (categoria "IPs dos WhatsApp"). */
function CustoDosIps({ plano }: { plano: PlanoPublico }) {
  const sdr = plano.categoria === "SDR";
  const business = plano.modulo === "EMPRESARIAL" && !sdr;
  const [custo, setCusto] = useState(plano.custoIp ? String((plano.custoIp / 100).toFixed(2)).replace(".", ",") : "");
  const [porIp, setPorIp] = useState(String(plano.numerosPorIp ?? 2));
  const [porUsuario, setPorUsuario] = useState(String(plano.numerosPorUsuario ?? 1));
  const [incluir, setIncluir] = useState(!!plano.incluirCustoIp);
  const [preco, setPreco] = useState(plano.precoAtual ?? 0);
  useEffect(() => {
    const el = document.getElementById("f-precoAtual") as HTMLInputElement | null;
    if (!el) return;
    const ler = () => { const v = Number(el.value.replace(/\./g, "").replace(",", ".")); setPreco(Number.isFinite(v) ? Math.round(v * 100) : 0); };
    el.addEventListener("input", ler);
    return () => el.removeEventListener("input", ler);
  }, []);
  const custoCent = lerReais(custo) ?? 0;
  const dados = { ...plano, custoIp: custoCent, numerosPorIp: Math.max(1, Number(porIp) || 2), numerosPorUsuario: Math.max(1, Number(porUsuario) || 1), incluirCustoIp: incluir };
  const maxQ = sdr ? 1 : Math.max(1, maxQuantidade(plano));
  const exemplo = preco > 0 ? preco : 10000;
  const linhas = Array.from({ length: Math.min(maxQ, 6) }, (_, i) => i + 1).map((q) => {
    const ips = ipsDoPlano(dados, q);
    const custoMes = custoIpsPorMes(dados, q);
    const planoPreco = sdr ? exemplo : precoComQuantidade(exemplo, plano.descontos, q);
    return { q, ips, custoMes, planoPreco, final: planoPreco + (incluir ? custoMes : 0) };
  });
  return (
    <div className="sm:col-span-2 rounded-xl p-3" style={{ border: "1px solid var(--border)" }} data-testid="custo-ips">
      <b className="text-[13px]">Custo dos IPs (WhatsApp)</b>
      <p className="help">O IP é sempre cobrado inteiro, nunca fracionado. Ligado, o custo é somado ao valor do plano (o “Preço atual” digitado não muda). Desligado, o custo vira despesa automática em Financeiro.</p>
      <div className="flex flex-wrap gap-2 mt-2 items-end">
        <div>
          <label className="label" htmlFor="f-custoIp">Custo de 1 IP por mês (R$)</label>
          <input id="f-custoIp" name="custoIp" className="input !w-[130px]" inputMode="decimal" value={custo} onChange={(e) => setCusto(e.target.value)} />
        </div>
        {!sdr && (
          <div>
            <label className="label" htmlFor="f-numerosPorIp">Números por IP</label>
            <input id="f-numerosPorIp" name="numerosPorIp" type="number" min={1} max={10} className="input !w-[90px]" value={porIp} onChange={(e) => setPorIp(e.target.value)} />
          </div>
        )}
        {business && (
          <div>
            <label className="label" htmlFor="f-numerosPorUsuario">Números por usuário</label>
            <input id="f-numerosPorUsuario" name="numerosPorUsuario" type="number" min={1} max={5} className="input !w-[90px]" value={porUsuario} onChange={(e) => setPorUsuario(e.target.value)} />
          </div>
        )}
        <label className="flex items-center gap-2 cursor-pointer text-[13px] font-bold pb-2">
          <input type="checkbox" name="incluirCustoIp" checked={incluir} onChange={(e) => setIncluir(e.target.checked)} data-testid="incluir-custo-ip" />
          Incluir o custo dos IPs no valor do plano
        </label>
      </div>
      {custoCent > 0 && (
        <div className="mt-2 text-[12px]" data-testid="tabela-custo-ips">
          <p className="help">Conferência{preco > 0 ? "" : " (exemplo com o plano a R$ 100,00)"}{sdr ? " — o SDR usa 1 IP para os 2 números" : ""}:</p>
          <table>
            <thead><tr><th>{sdr ? "SDR" : business ? "Pacotes" : "Números"}</th><th>IPs</th><th>Custo dos IPs/mês</th><th>Preço do plano</th><th>{incluir ? "Preço final" : "Sobra após os IPs"}</th></tr></thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.q}>
                  <td>{sdr ? "1" : business ? rotuloQuantidade(plano, l.q) : l.q}</td><td>{l.ips}</td><td>{formatarReais(l.custoMes)}</td><td>{formatarReais(l.planoPreco)}</td>
                  <td><b>{formatarReais(incluir ? l.final : l.planoPreco - l.custoMes)}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
