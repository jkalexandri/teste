"use client";

// Editor de planos do Super Admin (layout B, decisão #422): menu de categorias que abre a lista de planos,
// o plano escolhido numa linha com o botão "Editar", o formulário num card (Salvar fora do card) e,
// à direita, a prévia ao vivo de como o cliente vê o plano.
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CATEGORIAS_PLANOS, soUmUsuario, categoriasDoModulo, nomeCategoria, nomeModulo, descontoDaPosicao, descontoDoPrazo, opcoesMeses, ipsDoPlano, custoIpsPorMes, lerReais, formatarReais, maxQuantidade, precoComQuantidade, rotuloQuantidade, semPrecoDeVenda, type CategoriaPlano, type PlanoPublico } from "@/lib/planos";
import { PainelPlanoVivo } from "@/components/planos/TelaPlanos";
import { useToast } from "@/components/app/Toast";
import CampoLimite from "@/components/app/CampoLimite";
import { alternarVisivel, definirDestaque, duplicarPlano, excluirPlano, moverPlano, novoPlano, salvarPlano } from "./actions";


const reais = (c: number | null) => (c == null ? "" : (c / 100).toFixed(2).replace(".", ","));

/** Lê o formulário aberto e devolve só o que a prévia precisa mostrar (a edição ainda não foi salva). */
function rascunhoDoForm(fd: FormData, base: PlanoPublico): Partial<PlanoPublico> {
  const txt = (k: string) => String(fd.get(k) ?? "");
  const num = (k: string) => { const v = txt(k).trim(); return v === "" ? null : Number(v) >= 0 ? Number(v) : null; };
  const r: Partial<PlanoPublico> = {};
  if (fd.has("nome")) r.nome = txt("nome");
  if (fd.has("usuarios")) r.usuarios = num("usuarios");
  if (fd.has("precoAtual")) r.precoAtual = lerReais(txt("precoAtual"));
  if (fd.has("precoAntigo")) r.precoAntigo = lerReais(txt("precoAntigo"));
  if (fd.has("periodo")) r.periodo = txt("periodo");
  if (fd.has("disparosPorPeriodo")) r.disparosPorPeriodo = num("disparosPorPeriodo");
  if (fd.has("pacoteDisparos")) r.pacoteDisparos = num("pacoteDisparos");
  if (fd.has("precoPacoteDisparos")) r.precoPacoteDisparos = lerReais(txt("precoPacoteDisparos"));
  if (fd.has("recursos")) r.recursos = txt("recursos").split("\n").map((l) => l.trim()).filter(Boolean);
  if (fd.has("maxWhatsapps")) r.maxWhatsapps = num("maxWhatsapps") ?? base.maxWhatsapps;
  if (fd.has("maxPacotes")) r.maxPacotes = num("maxPacotes") ?? base.maxPacotes;
  return r;
}

export default function EditorPlanos({ planos, sobre }: { planos: PlanoPublico[]; sobre: ReactNode }) {
  const router = useRouter();
  const toast = useToast();
  const [editando, setEditando] = useState(false);
  const [rascunho, setRascunho] = useState<Partial<PlanoPublico>>({});
  const [erroForm, setErroForm] = useState("");
  const [pendente, iniciar] = useTransition();
  const [novo, setNovo] = useState(false);
  // Categoria aberta no menu, plano escolhido e menu "⋯" aberto
  const [aberta, setAberta] = useState<CategoriaPlano>(CATEGORIAS_PLANOS[0].id);
  const [selId, setSelId] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  // Duas abas na mesma tela cheia: os planos e o texto do "Sobre" do login
  const [aba, setAba] = useState<"planos" | "sobre">("planos");

  const executar = (fn: () => Promise<{ ok: boolean; mensagem: string }>) =>
    iniciar(async () => {
      const r = await fn();
      if (r.mensagem) toast(r.mensagem, r.ok ? "ok" : "erro");
      router.refresh();
    });

  const grupo = planos.filter((p) => p.categoria === aberta);
  const sel = grupo.find((p) => p.id === selId) ?? grupo.find((p) => p.destaque) ?? grupo[0] ?? null;
  // Plano como aparece agora: o salvo + o que está sendo digitado no formulário
  const ao_vivo: PlanoPublico | null = sel ? { ...sel, ...(editando ? rascunho : {}) } : null;

  const abrirCategoria = (id: CategoriaPlano) => { setAberta(id); setSelId(null); setEditando(false); setMenu(false); setErroForm(""); };
  const escolher = (p: PlanoPublico) => { setSelId(p.id); setEditando(false); setMenu(false); setErroForm(""); };
  const posSel = sel ? grupo.findIndex((p) => p.id === sel.id) : -1;

  return (
    <>
    {/* Tela cheia (v1.185.0): sem barra de título, o editor ocupa toda a área de conteúdo; no computador cada coluna rola sozinha */}
    <div className="tela-planos-escura popup-planos-escuro editor-planos-escuro -mx-3 flex min-h-0 flex-1 flex-col sm:-mx-4" data-cat={aberta} data-testid="editor-planos-b">
      {/* div (e não header): o app pinta de claro todo <header> */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 lg:px-5" style={{ borderBottom: "1px solid var(--border)" }}>
        <div className="min-w-0">
          <h1 className="font-display text-[22px] font-extrabold leading-tight tracking-tight [overflow-wrap:anywhere] lg:text-[26px]" data-testid="titulo-planos">Planos</h1>
          <p className="help mt-0.5 max-lg:hidden">Escolha uma categoria, depois o plano. O painel da direita mostra como o cliente vê.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
          <div className="flex gap-1 rounded-xl p-1" role="tablist" aria-label="Seções da tela Planos" style={{ background: "rgba(255,255,255,.06)" }}>
            {([["planos", "Planos"], ["sobre", "Sobre do login"]] as const).map(([id, nome]) => (
              <button key={id} type="button" role="tab" aria-selected={aba === id} data-testid={`aba-${id}`} onClick={() => setAba(id)}
                className="min-h-[40px] rounded-[9px] px-3.5 text-[13.5px] font-bold" style={aba === id ? { background: "var(--primary)", color: "var(--ink)" } : { color: "#c9d8e6" }}>{nome}</button>
            ))}
          </div>
          {aba === "planos" && <button type="button" className="btn-primary !min-h-[48px] whitespace-nowrap max-sm:flex-1" onClick={() => setNovo(!novo)}>+ Novo plano</button>}
        </div>
      </div>

      {aba === "sobre" ? (
        <div className="min-h-0 flex-1 overflow-y-auto p-4 lg:p-5 max-lg:pb-[calc(150px+env(safe-area-inset-bottom))]">{sobre}</div>
      ) : (
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-4 lg:overflow-hidden lg:px-5 max-lg:pb-[calc(150px+env(safe-area-inset-bottom))] lg:pb-4 flex flex-col">

      {/* Novo plano (decisão #111): nasce oculto e sem preço */}
      {novo && (
        <form className="card mb-4 flex shrink-0 flex-wrap items-end gap-2 p-3" onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          iniciar(async () => { const r = await novoPlano(fd); toast(r.mensagem, r.ok ? "ok" : "erro"); if (r.ok) { setNovo(false); router.refresh(); } });
        }}>
          <div><label className="label" htmlFor="novo-nome">Nome do plano</label><input id="novo-nome" name="nome" className="input !w-[220px] max-w-full" required maxLength={60} /></div>
          <div><label className="label" htmlFor="novo-modulo">Módulo</label>
            <select id="novo-modulo" name="modulo" className="input !w-auto"><option value="EMPRESARIAL">Business</option><option value="INDIVIDUAL">Individual</option></select></div>
          <div><label className="label" htmlFor="novo-categoria">Categoria (aba do popup)</label>
            <select id="novo-categoria" name="categoria" className="input !w-auto" defaultValue="">
              <option value="">Automática (Individual ou Business)</option>
              {CATEGORIAS_PLANOS.filter((c) => c.id === "REDES" || c.id === "REDES_DISPAROS").map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}
            </select></div>
          <button className="btn-primary" disabled={pendente}>Criar</button>
          <button type="button" className="btn-ghost" onClick={() => setNovo(false)}>Cancelar</button>
          <p className="help w-full">O plano nasce <b>oculto</b>. Depois clique em <b>Editar</b>: a <b>categoria</b> define em qual aba do popup ele aparece.</p>
        </form>
      )}

      <div className="grid items-start gap-5 lg:min-h-0 lg:flex-1 lg:grid-cols-[230px_minmax(0,1fr)_340px] lg:grid-rows-[minmax(0,1fr)] lg:items-stretch">
        {/* Menu: cada categoria abre a lista dos seus planos */}
        <nav className="rail-cats flex min-w-0 max-w-full gap-2 overflow-x-auto no-scrollbar lg:grid lg:min-h-0 lg:content-start lg:gap-1 lg:overflow-x-visible lg:overflow-y-auto" role="tablist" aria-label="Categorias de plano (editor)">
          {CATEGORIAS_PLANOS.map((cat) => {
            const itens = planos.filter((p) => p.categoria === cat.id);
            const on = cat.id === aberta;
            return (
              <div key={cat.id} className="min-w-0 max-lg:flex-none">
                <button type="button" role="tab" aria-selected={on} aria-expanded={on} data-cat={cat.id} data-testid={`grupo-${cat.id}`} className="rail-cat !flex" onClick={() => abrirCategoria(cat.id)}>
                  <b>{cat.titulo}<span className="ml-auto rounded-full border px-2 text-[12px] font-semibold tabular-nums" style={{ borderColor: "var(--border)", color: "var(--muted)" }}>{itens.length}</span><span aria-hidden className="text-[12px]" style={{ color: "var(--muted)" }}>{on ? "▾" : "▸"}</span></b>
                </button>
                {on && (
                  <div className="mb-2 ml-5 mt-1 grid gap-0.5 max-lg:hidden" role="group" aria-label={`Planos de ${cat.titulo}`}>
                    {itens.length === 0 && <p className="help px-3 py-2">Nenhum plano nesta categoria ainda.</p>}
                    {itens.map((p, i) => {
                      const ativo = sel?.id === p.id;
                      return (
                        <div key={p.id} className="flex min-w-0 items-center gap-1">
                          <button type="button" data-testid="menu-plano" aria-current={ativo} onClick={() => escolher(p)}
                            className="flex min-h-[44px] min-w-0 flex-1 items-center rounded-[10px] px-3 text-left text-[14px] font-semibold [overflow-wrap:anywhere]"
                            style={ativo ? { background: "var(--primary-soft)", borderLeft: "3px solid var(--primary)", color: "#fff", opacity: p.visivel ? 1 : 0.6 } : { color: "#a9b9cc", opacity: p.visivel ? 1 : 0.6 }}>
                            {p.nome}
                          </button>
                          {ativo && itens.length > 1 && (
                            <>
                              <button className="btn-ghost !h-[36px] !min-h-0 !w-[36px] !px-0" disabled={pendente || i === 0} onClick={() => executar(() => moverPlano(p.id, -1))} aria-label={`Subir ${p.nome}`}>↑</button>
                              <button className="btn-ghost !h-[36px] !min-h-0 !w-[36px] !px-0" disabled={pendente || i === itens.length - 1} onClick={() => executar(() => moverPlano(p.id, 1))} aria-label={`Descer ${p.nome}`}>↓</button>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Celular: os planos da categoria em botões que rolam para o lado */}
        <div className="flex min-w-0 max-w-full gap-2 overflow-x-auto no-scrollbar lg:hidden" role="group" aria-label="Planos da categoria">
          {grupo.map((p) => {
            const ativo = sel?.id === p.id;
            return (
              <button key={p.id} type="button" aria-current={ativo} onClick={() => escolher(p)} className="flex min-h-[44px] max-w-[70vw] flex-none items-center rounded-full border px-4 text-[14px] font-bold"
                style={ativo ? { background: "var(--primary)", borderColor: "var(--primary)", color: "var(--ink)" } : { borderColor: "var(--border)", color: "#c9d8e6", opacity: p.visivel ? 1 : 0.6 }}>
                <span className="truncate">{p.nome}</span>
              </button>
            );
          })}
        </div>

        {/* Meio: o plano escolhido, "Editar" ou o formulário com "Salvar" fora do card */}
        <div className="grid min-w-0 content-start gap-3 lg:min-h-0 lg:overflow-y-auto lg:pr-1" data-testid="lista-planos-admin">
          {!ao_vivo || !sel ? (
            <p className="help p-2">Nenhum plano nesta categoria ainda. Crie em “+ Novo plano”.</p>
          ) : (
            <>
              <div data-plano={sel.nome} role="row" className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-2xl border p-4"
                style={{ borderColor: "var(--primary)", background: "var(--primary-soft)" }}>
                <div className="min-w-0" style={{ opacity: sel.visivel ? 1 : 0.6 }}>
                  <b className="font-display text-[17px] [overflow-wrap:anywhere]">{ao_vivo.nome || "Sem nome"}</b>
                  {sel.destaque && <span className="chip ml-1.5" style={{ background: "var(--primary)", color: "var(--ink)" }}>Destaque</span>}
                  {sel.gratis && <span className="chip ml-1.5" style={{ background: "var(--surface-3)", color: "var(--muted)" }}>Teste grátis</span>}
                  <span className="help mt-0.5 block text-[12.5px] [overflow-wrap:anywhere]" data-testid="aba-do-plano">{nomeCategoria(sel.categoria)} • {nomeModulo(sel.modulo)} • {sel.personalizado ? "Sob medida" : `${ao_vivo.usuarios ?? "—"} ${ao_vivo.usuarios === 1 ? "usuário" : "usuários"}`}{ao_vivo.disparosPorPeriodo ? ` • ${ao_vivo.disparosPorPeriodo.toLocaleString("pt-BR")}/${ao_vivo.periodo} (por disparo)` : ""}</span>
                </div>
                <div className="text-right font-bold tabular-nums" style={{ opacity: sel.visivel ? 1 : 0.6 }}>
                  {ao_vivo.gratis ? "Grátis" : ao_vivo.personalizado && ao_vivo.precoAtual == null ? "Sob consulta" : semPrecoDeVenda(ao_vivo) ? <span style={{ color: "#fbbf24" }} data-testid="preco-em-breve">Em breve — defina o preço</span> : <>{formatarReais(ao_vivo.precoAtual!)}<small className="font-normal" style={{ color: "var(--muted)" }}>/{ao_vivo.periodo}</small></>}
                </div>
                <div className="col-span-2 flex flex-wrap items-center justify-between gap-2">
                  <button type="button" role="switch" aria-checked={sel.visivel} disabled={pendente} onClick={() => executar(() => alternarVisivel(sel.id, !sel.visivel))}
                    className="flex min-h-[44px] items-center gap-2 text-[13px] font-bold" style={{ color: sel.visivel ? "var(--primary)" : "var(--muted)" }}>
                    <span className="relative block h-[22px] w-[38px] shrink-0 rounded-full" style={{ background: sel.visivel ? "var(--primary)" : "rgba(170,180,192,.3)" }}>
                      <span className="absolute top-0.5 block h-[18px] w-[18px] rounded-full bg-white" style={{ left: sel.visivel ? 18 : 2 }} />
                    </span>
                    {sel.visivel ? "Aparece" : "Oculto"}
                  </button>
                  <div className="relative flex items-center gap-1">
                    {grupo.length > 1 && (
                      <span className="flex gap-1 lg:hidden">
                        <button className="btn-ghost !h-[44px] !min-h-0 !w-[44px] !px-0" disabled={pendente || posSel === 0} onClick={() => executar(() => moverPlano(sel.id, -1))} aria-label={`Subir ${sel.nome}`}>↑</button>
                        <button className="btn-ghost !h-[44px] !min-h-0 !w-[44px] !px-0" disabled={pendente || posSel === grupo.length - 1} onClick={() => executar(() => moverPlano(sel.id, 1))} aria-label={`Descer ${sel.nome}`}>↓</button>
                      </span>
                    )}
                    <button type="button" disabled={pendente || sel.destaque} onClick={() => executar(() => definirDestaque(sel.id))} aria-pressed={sel.destaque}
                      className="grid h-[44px] w-[44px] place-items-center text-[24px] leading-none" style={{ color: sel.destaque ? "var(--primary)" : "var(--muted)" }}>
                      <span aria-hidden>{sel.destaque ? "★" : "☆"}</span><span className="sr-only">{sel.destaque ? "Em destaque" : "Destacar"}</span>
                    </button>
                    {!sel.gratis && (
                      <>
                        <button type="button" className="btn-ghost !min-h-[44px] !w-[44px] justify-center !px-0" aria-label={`Mais ações de ${sel.nome}`} aria-expanded={menu} data-testid="mais-plano" onClick={() => setMenu(!menu)}>⋯</button>
                        {menu && (
                          <>
                            <button type="button" className="fixed inset-0 z-20 cursor-default" aria-label="Fechar menu" onClick={() => setMenu(false)} />
                            <div className="card absolute right-0 top-full z-30 mt-1 grid min-w-[150px] gap-0.5 p-1.5" style={{ background: "#12274a" }} role="menu">
                              <button className="btn-ghost !min-h-[44px] justify-start text-[13px]" role="menuitem" disabled={pendente} onClick={() => { setMenu(false); executar(() => duplicarPlano(sel.id)); }}>Duplicar</button>
                              <button className="btn-ghost !min-h-[44px] justify-start text-[13px]" role="menuitem" style={{ color: "#ff8f85" }} disabled={pendente}
                                onClick={() => { setMenu(false); if (confirm(`Excluir o plano ${sel.nome}? Só é possível se ninguém comprou.`)) executar(() => excluirPlano(sel.id)); }}>Excluir</button>
                            </div>
                          </>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>

              {!editando ? (
                <button type="button" className="btn-primary !min-h-[52px] w-full text-[15px] font-bold" data-testid="editar-plano" onClick={() => { setErroForm(""); setRascunho({}); setEditando(true); }}>Editar</button>
              ) : (
                <form key={sel.id} role="dialog" aria-label={`Editar plano ${sel.nome}`} className="grid gap-3"
                  onInput={(e) => setRascunho(rascunhoDoForm(new FormData(e.currentTarget), sel))}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const fd = new FormData(e.currentTarget);
                    const id = sel.id;
                    iniciar(async () => {
                      const r = await salvarPlano(id, fd);
                      if (!r.ok) { setErroForm(r.mensagem); return; }
                      toast(r.mensagem);
                      setEditando(false); setRascunho({});
                      router.refresh();
                    });
                  }}>
                  <div className="card grid gap-2.5 p-4 sm:grid-cols-2" data-testid="card-editar-plano">
                    <FormularioPlano editando={sel} />
                  </div>
                  {erroForm && <p className="text-[12px] font-semibold" style={{ color: "#ff8f85" }}>{erroForm}</p>}
                  <div className="flex flex-wrap items-center gap-3">
                    <button type="submit" className="btn-primary !min-h-[52px] flex-1 text-[15px] font-bold" disabled={pendente}>{pendente ? "Salvando…" : "Salvar"}</button>
                    <button type="button" className="btn-ghost !min-h-[48px]" onClick={() => { setEditando(false); setRascunho({}); setErroForm(""); }}>Cancelar</button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>

        {/* Direita: como o cliente vê (acompanha o que se digita) */}
        {ao_vivo && <div className="min-w-0 lg:min-h-0 lg:overflow-y-auto"><PainelPlanoVivo plano={ao_vivo} /></div>}
      </div>
      </div>
      )}
    </div>

    </>
  );
}

/** Campos do plano (os mesmos de antes, agora dentro do card). */
function FormularioPlano({ editando }: { editando: PlanoPublico }) {
  return (
    <>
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
          <div className="max-w-full overflow-x-auto">{/* segurança: se mesmo compacta não couber, rola só a tabela, nunca estoura o cartão */}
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
        </div>
      )}
    </div>
  );
}
