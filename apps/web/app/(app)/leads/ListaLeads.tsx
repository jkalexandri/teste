"use client";

// Lista de leads com busca, filtros, paginação e ações por linha (decisões #56, #57 e #59).
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { Pencil, X } from "@/components/icons";
import { FotoLead } from "@/components/app/FotoLead";
import { LISTA_STATUS, ORIGEM_LEAD, STATUS_LEAD, fimBloqueioSair, type StatusLeadId } from "@/lib/leads-status";
import { alternarAtivoLead, ativoEmLote, editarLead, enviarLeadAoSdr, excluirLead, mudarStatusLead, moverParaPacote, statusEmLote } from "./actions";

export type LinhaTabela = {
  id: string; codigo: string; nome: string; telefone: string; telefoneFmt: string;
  status: StatusLeadId; ativo: boolean; pediuSairEm: string | null;
  origem: string | null; temFoto: boolean; qualificacao: string | null; qualificacaoMotivo: string | null; qualificacaoEm: string | null;
  usuario: string; conta: string;
  /** Nome do pacote de leads (Módulo 5, #355) */
  pacote: string;
};
type Opcao = { id: string; rotulo: string; grupo?: string };
type Pode = { editarNome: boolean; editarTelefone: boolean; inativar: boolean; mudarStatus: boolean; /** Reativar quem pediu para sair (Módulo 5, M1) */ desfazerSaida: boolean; excluir: boolean };

const data = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });

export function ChipStatus({ status }: { status: StatusLeadId }) {
  const s = STATUS_LEAD[status];
  return <span className="chip" style={{ background: s.fundo, color: s.cor }}>{s.rotulo}</span>;
}

export default function ListaLeads({ linhas, total, totalGeral, pagina, porPagina, filtros, ordenacao, perfil, pode, usuarios, contas, pacotes = [], quadro = null, sdrLiberado = false }: {
  linhas: LinhaTabela[]; total: number; totalGeral: number; pagina: number; porPagina: number;
  filtros: { q: string; usuario: string; conta: string; status: string; situacao: string; pacote: string };
  /** Pacotes de leads para o filtro e para "Mover para pacote…" */
  pacotes?: { id: string; rotulo: string }[];
  ordenacao: { ordem: string; dir: "asc" | "desc" };
  perfil: "SUPERADMIN" | "ADMIN_EMPRESA" | "USUARIO"; pode: Pode; usuarios: Opcao[]; contas: Opcao[];
  /** Super Admin (decisão #214): "meus" = só os dele; "usuarios" = os dos demais (liberado pela senha); null = os outros perfis */
  quadro?: "meus" | "usuarios" | null;
  /** A conta tem o SDR liberado: mostra "Enviar ao SDR" (decisão #307) */
  sdrLiberado?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const [editando, setEditando] = useState<LinhaTabela | null>(null);
  const [erro, setErro] = useState("");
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
  const queryExportar = new URLSearchParams(Object.entries({ ...filtros, ...(quadro ? { quadro } : {}) }).filter(([, v]) => v)).toString();
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const mostraDono = perfil !== "USUARIO" && quadro !== "meus";

  function agir(fn: () => Promise<{ ok: boolean; mensagem: string }>) {
    iniciar(async () => {
      const r = await fn();
      toast(r.mensagem, r.ok ? "ok" : "erro");
      router.refresh();
    });
  }

  // Clicar no título ordena; clicar de novo inverte; a página volta para a 1
  const ordenarPor = (campo: string) => {
    const dir = ordenacao.ordem === campo && ordenacao.dir === "asc" ? "desc" : "asc";
    const sp = new URLSearchParams(Object.entries({ ...filtros, ...(quadro ? { quadro } : {}), ordem: campo, dir }).filter(([, v]) => v));
    router.push(`/leads?${sp.toString()}`);
  };
  const Titulo = ({ campo, children }: { campo: string; children: React.ReactNode }) => (
    <th aria-sort={ordenacao.ordem === campo ? (ordenacao.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" onClick={() => ordenarPor(campo)} data-testid={`ordenar-${campo}`} className="inline-flex items-center gap-1 font-[inherit] uppercase" style={{ letterSpacing: "inherit" }}>
        {children}<span aria-hidden style={{ opacity: ordenacao.ordem === campo ? 1 : 0.35 }}>{ordenacao.ordem === campo ? (ordenacao.dir === "asc" ? "▲" : "▼") : "↕"}</span>
      </button>
    </th>
  );
  const irPara = (p: number) => {
    const sp = new URLSearchParams(Object.entries({ ...filtros, ...(ordenacao.ordem ? { ordem: ordenacao.ordem, dir: ordenacao.dir } : {}), ...(quadro ? { quadro } : {}), pagina: String(p) }).filter(([, v]) => v));
    router.push(`/leads?${sp.toString()}`);
  };

  return (
    <div className="card p-3 flex flex-col min-w-0">
      {/* Busca e filtros (no servidor, pela URL) */}
      <form className="flex flex-wrap gap-2 items-center" action="/leads">
        {quadro && <input type="hidden" name="quadro" value={quadro} />}
        {ordenacao.ordem && <><input type="hidden" name="ordem" value={ordenacao.ordem} /><input type="hidden" name="dir" value={ordenacao.dir} /></>}
        <h2 className="font-display font-bold text-[14px] mr-auto">{quadro === "meus" ? "Meus leads" : quadro === "usuarios" ? "Leads dos usuários" : "Lista de leads"}</h2>
        <input name="q" defaultValue={filtros.q} className="input !w-full sm:!w-[220px] !py-1.5" placeholder="Buscar nome, telefone ou código" aria-label="Buscar lead" />
        {perfil === "SUPERADMIN" && quadro !== "meus" && (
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
        {pacotes.length > 0 && (
          <select name="pacote" defaultValue={filtros.pacote} className="input !w-auto !py-1.5" aria-label="Filtrar por pacote de leads" data-testid="filtro-pacote">
            <option value="">Todos os pacotes</option>
            {pacotes.map((p) => <option key={p.id} value={p.id}>{p.rotulo}</option>)}
          </select>
        )}
        <select name="status" defaultValue={filtros.status} className="input !w-auto !py-1.5" aria-label="Filtrar por status">
          <option value="">Todos os status</option>
          {LISTA_STATUS.map((s) => <option key={s} value={s}>{STATUS_LEAD[s].rotulo}</option>)}
        </select>
        <select name="situacao" defaultValue={filtros.situacao} className="input !w-auto !py-1.5" aria-label="Ativos ou inativos">
          <option value="">Ativos</option>
          <option value="inativos">Inativos</option>
          <option value="todos">Ativos e inativos</option>
        </select>
        <button className="btn-ghost !py-1.5">Filtrar</button>
        {/* Exportar a lista filtrada (Módulo 5, M5) */}
        {total > 0 && <a className="btn-ghost !py-1.5" href={`/api/leads/exportar?${queryExportar}`} data-testid="exportar-leads">Exportar CSV</a>}
      </form>

      {sel.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 mt-2 rounded-lg p-2" style={{ background: "var(--primary-soft)" }} data-testid="barra-lote">
          <b className="text-[12px]">{sel.size} {sel.size === 1 ? "lead selecionado" : "leads selecionados"}</b>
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

      {linhas.length === 0 ? (
        <p className="text-[12px] mt-3" style={{ color: "var(--muted)" }}>
          {totalGeral === 0 ? "Nenhum lead ainda. Adicione no quadro Adicionar leads." : "Nenhum lead encontrado para os filtros escolhidos."}
        </p>
      ) : (
        <div className="table-wrap mt-2">
          <table style={{ minWidth: mostraDono ? 1650 : 1350, fontSize: 12 }}>
            <thead>
              <tr>
                <th style={{ width: 28 }}><input type="checkbox" checked={todosMarcados} onChange={marcarTodos} aria-label="Selecionar todos da página" data-testid="marcar-todos" /></th>
                <th>Código</th><Titulo campo="nome">Lead</Titulo><th>Telefone</th><th>Pacote</th>
                {mostraDono && <th>Usuário</th>}
                {perfil === "SUPERADMIN" && quadro !== "meus" && <th>Conta</th>}
                <Titulo campo="status">Status</Titulo><Titulo campo="qualificacao">Qualificação da IA</Titulo><Titulo campo="origem">Origem</Titulo><th>Motivo • Data</th><th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.id} style={{ opacity: l.ativo ? 1 : 0.55 }} data-codigo={l.codigo}>
                  <td><input type="checkbox" checked={sel.has(l.id)} onChange={() => marcar(l.id)} aria-label={`Selecionar o lead ${l.codigo}`} /></td>
                  <td style={{ whiteSpace: "nowrap", fontFamily: "monospace" }}>{l.codigo}</td>
                  <td className="font-bold" style={{ whiteSpace: "nowrap", maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis" }} title={l.nome}>
                    <span className="inline-flex items-center gap-2 align-middle"><FotoLead leadId={l.id} temFoto={l.temFoto} nome={l.nome} tamanho={26} />
                    {l.nome || <span style={{ color: "var(--muted)", fontWeight: 400 }}>(sem nome)</span>}</span>
                    {!l.ativo && <span className="chip ml-1" style={{ background: "#f1f3f2", color: "#5b6b62" }}>Inativo</span>}
                  </td>
                  <td style={{ whiteSpace: "nowrap", color: "var(--muted)" }}>{l.telefoneFmt}</td>
                  <td style={{ whiteSpace: "nowrap", maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis" }} title={l.pacote} data-testid="pacote-do-lead">{l.pacote}</td>
                  {mostraDono && <td style={{ whiteSpace: "nowrap" }}>{l.usuario}</td>}
                  {perfil === "SUPERADMIN" && quadro !== "meus" && <td style={{ whiteSpace: "nowrap" }}>{l.conta}</td>}
                  <td style={{ whiteSpace: "nowrap" }}>
                    <ChipStatus status={l.status} />
                    {l.status === "PEDIU_SAIR" && l.pediuSairEm && (
                      <span className="ml-1.5 text-[10px]" style={{ color: "#9e1d2f" }}>
                        Em {data(l.pediuSairEm)} • bloqueado até {data(fimBloqueioSair(new Date(l.pediuSairEm)).toISOString())}
                      </span>
                    )}
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>{l.qualificacao ?? <span style={{ color: "var(--muted)" }}>—</span>}</td>
                  <td style={{ whiteSpace: "nowrap" }} data-testid="origem">{(l.origem && ORIGEM_LEAD[l.origem]) || <span style={{ color: "var(--muted)" }}>—</span>}</td>
                  <td style={{ whiteSpace: "nowrap", maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis" }} title={l.qualificacaoMotivo || undefined}>
                    <span className="text-[12px]">{l.qualificacaoMotivo || "—"}</span>
                    <span className="text-[11px]" style={{ color: "var(--muted)" }}> • {l.qualificacaoEm ? data(l.qualificacaoEm) : "—"}</span>
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <div className="flex flex-nowrap gap-1 items-center">
                      <select
                        className="input !w-auto !py-1 !px-1.5 !text-[11px]"
                        value={l.status}
                        disabled={pendente || !pode.mudarStatus}
                        aria-label={`Status do lead ${l.codigo}`}
                        onChange={(ev) => {
                          const novo = ev.target.value;
                          // Quem pediu para sair só volta com confirmação (e só Admin/Individual/Super Admin — o servidor confere)
                          if (l.status === "PEDIU_SAIR" && novo !== "PEDIU_SAIR") {
                            if (!pode.desfazerSaida) { toast("Este lead pediu para sair. Só o Admin da Empresa ou o usuário Individual pode reativá-lo.", "erro"); return; }
                            if (!window.confirm(`O lead ${l.codigo} pediu para sair e está bloqueado. Reativar mesmo assim? Ele volta a poder receber campanhas e mensagens.`)) return;
                            agir(() => mudarStatusLead(l.id, novo, true));
                            return;
                          }
                          agir(() => mudarStatusLead(l.id, novo));
                        }}
                      >
                        {LISTA_STATUS.map((s) => <option key={s} value={s}>{STATUS_LEAD[s].rotulo}</option>)}
                      </select>
                      <button className="btn-ghost !py-1 !px-1.5 !text-[11px]" onClick={() => { setErro(""); setEditando(l); }}><Pencil size={11} /> Editar</button>
                      <button className="btn-ghost !py-1 !px-1.5 !text-[11px]" disabled={pendente} onClick={() => agir(() => alternarAtivoLead(l.id))}>
                        {l.ativo ? "Inativar" : "Reativar"}
                      </button>
                      {sdrLiberado && l.ativo && (
                        <button className="btn-ghost !py-1 !px-1.5 !text-[11px]" disabled={pendente} data-testid="enviar-sdr"
                          onClick={() => window.confirm(`Enviar o lead ${l.codigo} ao SDR? Ele sai do FilaPro Leads com todo o histórico e só volta se o SDR o resgatar.`) && agir(() => enviarLeadAoSdr(l.id))}>
                          Enviar ao SDR
                        </button>
                      )}
                      {pode.excluir && (
                        <button
                          className="btn-ghost !py-1 !px-1.5 !text-[11px]"
                          style={{ color: "#b42318" }}
                          disabled={pendente}
                          onClick={() => window.confirm(`Excluir definitivamente o lead ${l.codigo}?`) && agir(() => excluirLead(l.id))}
                        >
                          Excluir
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 mt-2">
        <p className="help">Mostrando {linhas.length} de {total.toLocaleString("pt-BR")} leads{total !== totalGeral ? ` (filtrados de ${totalGeral.toLocaleString("pt-BR")})` : ""}.</p>
        {paginas > 1 && (
          <div className="flex items-center gap-1.5">
            <button className="btn-ghost !py-1 !px-2 !text-[11px]" disabled={pagina <= 1} onClick={() => irPara(pagina - 1)}>Anterior</button>
            <span className="text-[11px] font-bold">Página {pagina} de {paginas}</span>
            <button className="btn-ghost !py-1 !px-2 !text-[11px]" disabled={pagina >= paginas} onClick={() => irPara(pagina + 1)}>Próxima</button>
          </div>
        )}
      </div>

      {/* Editar lead */}
      {editando && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3" style={{ background: "rgba(10,20,15,.55)" }} role="dialog" aria-modal="true" aria-label="Editar lead">
          <form
            className="card w-full max-w-[420px] p-4"
            onSubmit={(ev) => {
              ev.preventDefault();
              const fd = new FormData(ev.currentTarget);
              iniciar(async () => {
                const r = await editarLead(editando.id, fd);
                if (!r.ok) { setErro(r.mensagem); return; }
                toast(r.mensagem);
                setEditando(null);
                router.refresh();
              });
            }}
          >
            <div className="flex items-start justify-between">
              <h2 className="font-display font-extrabold text-[16px]">Editar lead {editando.codigo}</h2>
              <button type="button" className="btn-ghost !p-1.5" onClick={() => setEditando(null)} aria-label="Fechar"><X size={14} /></button>
            </div>
            <label className="label mt-3" htmlFor="ed-nome">Nome</label>
            <input id="ed-nome" name="nome" className="input" defaultValue={editando.nome} placeholder="Nome do lead (pode ficar em branco)" />
            <label className="label mt-2" htmlFor="ed-tel">Telefone</label>
            {pode.editarTelefone ? (
              <input id="ed-tel" name="telefone" className="input" defaultValue={editando.telefoneFmt} />
            ) : (
              <>
                <input id="ed-tel" className="input" value={editando.telefoneFmt} disabled readOnly />
                <p className="help mt-0.5">Só o administrador da empresa altera o telefone.</p>
              </>
            )}
            {erro && <p className="text-[12px] font-semibold text-[#b42318] mt-2">{erro}</p>}
            <div className="flex justify-end gap-2 mt-3">
              <button type="button" className="btn-ghost" onClick={() => setEditando(null)}>Cancelar</button>
              <button className="btn-primary" disabled={pendente}>{pendente ? "Salvando…" : "Salvar"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
