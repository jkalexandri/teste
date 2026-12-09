"use client";

// Aba "Lista" dos leads (layout 1, decisão #366): faixa de status que filtra, pacotes em chips, filtros, lista em linhas
// com o painel do lead ao lado, ações em lote e paginação. As regras (permissões, bloqueio de quem pediu para sair) são as de sempre.
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { FotoLead } from "@/components/app/FotoLead";
import RolagemTopo from "@/components/app/RolagemTopo";
import { LISTA_STATUS, ORIGEM_LEAD, STATUS_LEAD } from "@/lib/leads-status";
import { ativoEmLote, moverParaPacote, statusEmLote } from "./actions";
import PainelLead, { ChipStatus } from "./PainelLead";
import FiltroTemperatura from "./FiltroTemperatura";
import { PONTO_STATUS, TEMPERATURA, type LinhaTabela, type Opcao, type Perfil, type Pode } from "./tipos";

export type { LinhaTabela } from "./tipos";
export { ChipStatus } from "./PainelLead";

export default function ListaLeads({ linhas, total, totalGeral, pagina, porPagina, filtros, ordenacao, perfil, pode, usuarios, contas, pacotes = [], contagem, quadro = null, sdrLiberado = false }: {
  linhas: LinhaTabela[]; total: number; totalGeral: number; pagina: number; porPagina: number;
  filtros: { q: string; usuario: string; conta: string; status: string; situacao: string; pacote: string; qualificacao: string };
  /** Pacotes de leads (chips de filtro e "Mover para pacote…") com o total de cada um */
  pacotes?: { id: string; rotulo: string; total: number }[];
  /** Quantidade de leads por status (com os demais filtros, menos o de status) */
  contagem: Record<string, number>;
  ordenacao: { ordem: string; dir: "asc" | "desc" };
  perfil: Perfil; pode: Pode; usuarios: Opcao[]; contas: Opcao[];
  /** Super Admin (decisão #214): "meus" = só os dele; "usuarios" = os dos demais (liberado pela senha); null = os outros perfis */
  quadro?: "meus" | "usuarios" | null;
  /** A conta tem o SDR liberado: mostra "Enviar ao SDR" (decisão #307) */
  sdrLiberado?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const [escolhido, setEscolhido] = useState<string | null>(linhas[0]?.id ?? null);
  // Seleção para ações em lote (Módulo 5, M5): vale para os leads da página mostrada
  const [sel, setSel] = useState<Set<string>>(new Set());
  const todosMarcados = linhas.length > 0 && linhas.every((l) => sel.has(l.id));
  const marcar = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const marcarTodos = () => setSel(todosMarcados ? new Set() : new Set(linhas.map((l) => l.id)));
  const lote = (fn: () => Promise<{ ok: boolean; mensagem: string }>) =>
    iniciar(async () => { const r = await fn(); toast(r.mensagem, r.ok ? "ok" : "erro"); if (r.ok) setSel(new Set()); router.refresh(); });
  const statusLote = (novo: string) => {
    if (!novo) return;
    const pediramSair = linhas.filter((l) => sel.has(l.id) && l.status === "PEDIU_SAIR").length;
    if (pediramSair && novo !== "PEDIU_SAIR") {
      if (!pode.desfazerSaida) { toast("Alguns leads escolhidos pediram para sair e só o Admin da Empresa ou o usuário Individual pode reativá-los: eles serão mantidos.", "erro"); }
      else if (!window.confirm(`${pediramSair} dos leads escolhidos pediram para sair e estão bloqueados. Reativar mesmo assim? Eles voltam a poder receber campanhas e mensagens.`)) return;
    }
    lote(() => statusEmLote([...sel], novo, true));
  };
  // Mover os leads marcados para um pacote que já existe ou para um novo (pede o nome)
  const moverLote = (valor: string) => {
    if (!valor) return;
    if (valor === "__novo") {
      const nome = window.prompt("Nome do novo pacote de leads:");
      if (!nome?.trim()) return;
      lote(() => moverParaPacote([...sel], { novoNome: nome }));
    } else lote(() => moverParaPacote([...sel], { pacoteId: valor }));
  };
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const mostraDono = perfil !== "USUARIO" && quadro !== "meus";
  const mostraConta = perfil === "SUPERADMIN" && quadro !== "meus";
  const atual = linhas.find((l) => l.id === escolhido) ?? linhas[0] ?? null; // sem escolha válida (ex.: depois de filtrar), mostra o primeiro

  // Endereço da tela com os filtros de agora, trocando só o que foi pedido (a página volta para a 1)
  const href = (mudar: Record<string, string>, pag?: number) => {
    const base: Record<string, string> = { ...filtros, ...(quadro ? { quadro } : {}), ...(ordenacao.ordem ? { ordem: ordenacao.ordem, dir: ordenacao.dir } : {}), ...mudar, ...(pag && pag > 1 ? { pagina: String(pag) } : {}) };
    const sp = new URLSearchParams(Object.entries(base).filter(([, v]) => v));
    return `/leads${sp.size ? `?${sp.toString()}` : ""}`;
  };
  const queryExportar = new URLSearchParams(Object.entries({ ...filtros, ...(quadro ? { quadro } : {}) }).filter(([, v]) => v)).toString();
  const somaContagem = Object.values(contagem).reduce((t, n) => t + n, 0);

  // Clicar no título ordena; clicar de novo inverte; a página volta para a 1
  const Titulo = ({ campo, children }: { campo: string; children: React.ReactNode }) => (
    <th aria-sort={ordenacao.ordem === campo ? (ordenacao.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" onClick={() => router.push(href({ ordem: campo, dir: ordenacao.ordem === campo && ordenacao.dir === "asc" ? "desc" : "asc" }))} data-testid={`ordenar-${campo}`} className="inline-flex items-center gap-1 font-[inherit] uppercase" style={{ letterSpacing: "inherit" }}>
        {children}<span aria-hidden style={{ opacity: ordenacao.ordem === campo ? 1 : 0.35 }}>{ordenacao.ordem === campo ? (ordenacao.dir === "asc" ? "▲" : "▼") : "↕"}</span>
      </button>
    </th>
  );
  const pilula = (ativo: boolean): React.CSSProperties => ativo ? { background: "var(--primary-soft)", borderColor: "var(--primary)" } : { background: "var(--card, #fff)" };

  return (
    <div className="grid gap-3 min-w-0" data-testid="conteudo-lista">
      {/* Faixa de status: mostra quantos leads há em cada etapa e filtra ao clicar */}
      <nav className="flex gap-2 overflow-x-auto pb-0.5" aria-label="Filtrar por status" data-testid="faixa-status">
        <Link href={href({ status: "" })} aria-current={!filtros.status} className="shrink-0 basis-[116px] rounded-xl px-3 py-2 border" style={pilula(!filtros.status)} data-testid="status-todos">
          <small className="block text-[11.5px] font-semibold" style={{ color: "var(--muted)" }}>Todos</small>
          <b className="font-display text-[20px] tabular-nums">{somaContagem.toLocaleString("pt-BR")}</b>
        </Link>
        {LISTA_STATUS.map((s) => (
          <Link key={s} href={href({ status: s })} aria-current={filtros.status === s} className="shrink-0 basis-[116px] rounded-xl px-3 py-2 border" style={pilula(filtros.status === s)} data-testid={`status-${s}`}>
            <small className="block text-[11.5px] font-semibold whitespace-nowrap" style={{ color: "var(--muted)" }}><i className="inline-block w-2 h-2 rounded-full mr-1.5" style={{ background: PONTO_STATUS[s] }} />{STATUS_LEAD[s].rotulo}</small>
            <b className="font-display text-[20px] tabular-nums">{(contagem[s] ?? 0).toLocaleString("pt-BR")}</b>
          </Link>
        ))}
      </nav>

      {/* Pacotes de leads em chips (Módulo 5, #355) */}
      {pacotes.length > 0 && (
        <nav className="flex gap-2 overflow-x-auto pb-0.5 items-center" aria-label="Pacotes de leads" data-testid="filtro-pacote">
          <Link href={href({ pacote: "" })} className="shrink-0 rounded-full border px-3 py-1 text-[12.5px] font-semibold whitespace-nowrap" style={filtros.pacote ? { background: "var(--card, #fff)" } : { background: "#0b2f1f", color: "#fff" }}>Todos os pacotes</Link>
          {pacotes.map((p) => (
            <Link key={p.id} href={href({ pacote: p.id })} className="shrink-0 rounded-full border px-3 py-1 text-[12.5px] font-semibold whitespace-nowrap" style={filtros.pacote === p.id ? { background: "#0b2f1f", color: "#fff" } : { background: "var(--card, #fff)" }}>
              {p.rotulo} <span style={{ opacity: 0.65, fontWeight: 500 }}>{p.total.toLocaleString("pt-BR")}</span>
            </Link>
          ))}
        </nav>
      )}

      {/* Busca e filtros (no servidor, pela URL) */}
      <form className="flex flex-wrap gap-2 items-center" action="/leads">
        {quadro && <input type="hidden" name="quadro" value={quadro} />}
        {filtros.status && <input type="hidden" name="status" value={filtros.status} />}
        {filtros.pacote && <input type="hidden" name="pacote" value={filtros.pacote} />}
        {filtros.qualificacao && <input type="hidden" name="qualificacao" value={filtros.qualificacao} />}
        {ordenacao.ordem && <><input type="hidden" name="ordem" value={ordenacao.ordem} /><input type="hidden" name="dir" value={ordenacao.dir} /></>}
        <input name="q" defaultValue={filtros.q} className="input !w-full sm:!w-[260px] !py-1.5" placeholder="Buscar nome, telefone ou código" aria-label="Buscar lead" />
        {mostraConta && (
          <select name="conta" defaultValue={filtros.conta} className="input !w-auto !py-1.5" aria-label="Filtrar por conta">
            <option value="">Todas as contas</option>
            {["Empresas", "Usuários individuais"].map((g) => (
              <optgroup key={g} label={g}>
                {contas.filter((c) => c.grupo === g).map((c) => <option key={c.id} value={c.id}>{c.rotulo}</option>)}
              </optgroup>
            ))}
          </select>
        )}
        {mostraDono && usuarios.length > 0 && (
          <select name="usuario" defaultValue={filtros.usuario} className="input !w-auto !py-1.5" aria-label="Filtrar por usuário">
            <option value="">Todos os usuários</option>
            {usuarios.map((u) => <option key={u.id} value={u.id}>{u.rotulo}</option>)}
          </select>
        )}
        <FiltroTemperatura atual={filtros.qualificacao} href={(v) => href({ qualificacao: v })} />
        <select name="situacao" defaultValue={filtros.situacao} className="input !w-auto !py-1.5" aria-label="Ativos ou inativos">
          <option value="">Ativos</option>
          <option value="inativos">Inativos</option>
          <option value="todos">Ativos e inativos</option>
        </select>
        <button className="btn-ghost !py-1.5">Filtrar</button>
        {/* Exportar a lista filtrada (Módulo 5, M5) */}
        {total > 0 && <a className="btn-ghost !py-1.5" href={`/api/leads/exportar?${queryExportar}`} data-testid="exportar-leads">Exportar CSV</a>}
      </form>

      <div className="grid gap-3.5 lg:grid-cols-[minmax(0,1fr)_340px] items-start">
        <section className="card overflow-hidden min-w-0" aria-label="Lista de leads">
          {linhas.length === 0 ? (
            <p className="text-[12.5px] p-4" style={{ color: "var(--muted)" }}>
              {totalGeral === 0 ? "Nenhum lead ainda. Use o botão “Adicionar leads”." : "Nenhum lead encontrado para os filtros escolhidos."}
            </p>
          ) : (
            <RolagemTopo className="table-wrap" classeBarra="mx-2 mt-2" testid="tabela-lista">
              <table style={{ minWidth: mostraDono ? 1080 : 820, fontSize: 12.5 }}>
                <thead>
                  <tr>
                    <th style={{ width: 28 }}><input type="checkbox" checked={todosMarcados} onChange={marcarTodos} aria-label="Selecionar todos da página" data-testid="marcar-todos" /></th>
                    <Titulo campo="nome">Lead</Titulo>
                    {mostraDono && <th>Usuário</th>}
                    {mostraConta && <th>Conta</th>}
                    <th>Pacote</th>
                    <Titulo campo="qualificacao">Qualificação da IA</Titulo>
                    <Titulo campo="status">Status</Titulo>
                    <Titulo campo="origem">Origem</Titulo>
                  </tr>
                </thead>
                <tbody>
                  {linhas.map((l) => {
                    const t = l.qualificacao ? TEMPERATURA[l.qualificacao] : null;
                    const escolhida = l.id === escolhido;
                    return (
                      <tr key={l.id} data-codigo={l.codigo} aria-selected={escolhida} tabIndex={0} className="cursor-pointer"
                        style={{ opacity: l.ativo ? 1 : 0.55, background: escolhida ? "var(--primary-soft)" : undefined, boxShadow: escolhida ? "inset 3px 0 0 var(--primary)" : undefined }}
                        onClick={(ev) => { if (!(ev.target as HTMLElement).closest("input")) setEscolhido(l.id); }}
                        onKeyDown={(ev) => { if (ev.key === "Enter") setEscolhido(l.id); }}>
                        <td><input type="checkbox" checked={sel.has(l.id)} onChange={() => marcar(l.id)} aria-label={`Selecionar o lead ${l.codigo}`} /></td>
                        <td style={{ maxWidth: 260 }}>
                          <span className="flex items-center gap-2 min-w-0">
                            <FotoLead leadId={l.id} temFoto={l.temFoto} nome={l.nome} tamanho={30} />
                            <span className="min-w-0">
                              <b className="block truncate" title={l.nome}>{l.nome || <span style={{ color: "var(--muted)", fontWeight: 400 }}>(sem nome)</span>}{!l.ativo && <span className="chip ml-1" style={{ background: "#f1f3f2", color: "#5b6b62" }}>Inativo</span>}</b>
                              <small className="block truncate" style={{ color: "var(--muted)" }}>{l.codigo} • {l.telefoneFmt}</small>
                            </span>
                          </span>
                        </td>
                        {mostraDono && <td style={{ whiteSpace: "nowrap" }}>{l.usuario}</td>}
                        {mostraConta && <td style={{ whiteSpace: "nowrap" }}>{l.conta}</td>}
                        <td style={{ whiteSpace: "nowrap", maxWidth: 150, overflow: "hidden", textOverflow: "ellipsis" }} title={l.pacote} data-testid="pacote-do-lead">{l.pacote}</td>
                        <td style={{ maxWidth: 230 }}>
                          {t ? <><b className="text-[12px]" style={{ color: t.cor }}>● {t.rotulo}</b><small className="block truncate" style={{ color: "var(--muted)" }} title={l.qualificacaoMotivo ?? undefined}>{l.qualificacaoMotivo || ""}</small></>
                            : <span style={{ color: "var(--muted)" }}>{l.qualificacao ?? "Ainda sem qualificação"}</span>}
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}><ChipStatus status={l.status} /></td>
                        <td style={{ whiteSpace: "nowrap" }} data-testid="origem">{(l.origem && ORIGEM_LEAD[l.origem]) || <span style={{ color: "var(--muted)" }}>—</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </RolagemTopo>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5" style={{ borderTop: "1px solid var(--border)" }}>
            <p className="help">Mostrando {linhas.length} de {total.toLocaleString("pt-BR")} leads{total !== totalGeral ? ` (filtrados de ${totalGeral.toLocaleString("pt-BR")})` : ""}.</p>
            {paginas > 1 && (
              <div className="flex items-center gap-1.5">
                <button className="btn-ghost !py-1 !px-2 !text-[11px]" disabled={pagina <= 1} onClick={() => router.push(href({}, pagina - 1))}>Anterior</button>
                <span className="text-[11px] font-bold">Página {pagina} de {paginas}</span>
                <button className="btn-ghost !py-1 !px-2 !text-[11px]" disabled={pagina >= paginas} onClick={() => router.push(href({}, pagina + 1))}>Próxima</button>
              </div>
            )}
          </div>
        </section>

        <aside className="card p-4 min-w-0 lg:sticky lg:top-3" aria-label="Lead escolhido">
          <PainelLead l={atual} pode={pode} perfil={perfil} sdrLiberado={sdrLiberado} mostraDono={mostraDono} mostraConta={mostraConta} />
        </aside>
      </div>

      {sel.size > 0 && (
        <div className="sticky bottom-3 z-20 flex flex-wrap items-center gap-2 rounded-xl p-2.5" style={{ background: "#0b2f1f", color: "#fff", boxShadow: "0 8px 28px rgba(0,0,0,.25)" }} data-testid="barra-lote">
          <b className="text-[12.5px]">{sel.size} {sel.size === 1 ? "lead selecionado" : "leads selecionados"}</b>
          <button className="btn-ghost !py-1 !px-2 !text-[11px]" disabled={pendente} data-testid="lote-inativar" onClick={() => lote(() => ativoEmLote([...sel], false))}>Inativar</button>
          <button className="btn-ghost !py-1 !px-2 !text-[11px]" disabled={pendente} data-testid="lote-reativar" onClick={() => lote(() => ativoEmLote([...sel], true))}>Reativar</button>
          <select className="input !w-auto !py-1 !px-1.5 !text-[11px]" value="" disabled={pendente || !pode.mudarStatus} aria-label="Mudar o status dos selecionados" data-testid="lote-status" onChange={(ev) => statusLote(ev.target.value)}>
            <option value="">Mudar status…</option>
            {LISTA_STATUS.map((st) => <option key={st} value={st}>{STATUS_LEAD[st].rotulo}</option>)}
          </select>
          <select className="input !w-auto !py-1 !px-1.5 !text-[11px]" value="" disabled={pendente} aria-label="Mover os selecionados para um pacote" data-testid="lote-pacote" onChange={(ev) => moverLote(ev.target.value)}>
            <option value="">Mover para pacote…</option>
            {pacotes.map((p) => <option key={p.id} value={p.id}>{p.rotulo}</option>)}
            <option value="__novo">＋ Novo pacote…</option>
          </select>
          <button className="btn-ghost !py-1 !px-2 !text-[11px]" onClick={() => setSel(new Set())}>Limpar seleção</button>
        </div>
      )}
    </div>
  );
}
