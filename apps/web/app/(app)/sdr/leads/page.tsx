// Leads do SDR (decisão #268): o dono vê todos os leads da conta; o membro da equipe só os que estão com ele.
import Link from "next/link";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import { prisma } from "@filapro/db";
import { protegerTela } from "@/lib/auth/tela";
import { acessoDaSessao } from "@/lib/auth/acesso";
import { ehDonoDaConta } from "@/lib/upgrade";
import { notFound } from "next/navigation";
import Cabecalho from "@/components/app/Cabecalho";
import { formatarTelefone } from "@/lib/telefone";
import { ROTULO_STATUS_SDR, COR_STATUS_SDR, STATUS_FILTRAVEIS } from "@/lib/sdr-leads-status";
import { lerFiltro, whereLeads } from "@/lib/sdr-leads-filtro";
import { AVISO_SEM_TREINAMENTO, produtosTreinadosSdr } from "@/lib/sdr-treinamento";
import AdicionarLeadsSdr from "./AdicionarLeadsSdr";
import BotaoMoverLead from "./BotaoMoverLead";

export const dynamic = "force-dynamic";
const POR_PAGINA = 50;

export default async function LeadsSdr({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sessao = await protegerTela();
  const u = sessao.usuario;
  if (!acessoDaSessao(sessao).sdr || !u.empresaId) notFound();
  const dono = ehDonoDaConta(u);
  const sp = await searchParams;
  const { q, status, acao: acaoId, resp } = lerFiltro(sp, dono);
  const pagina = Math.max(1, Number(sp.p) || 1);
  const where = whereLeads({ q, status, acao: acaoId, resp }, { empresaId: u.empresaId, usuarioId: u.id, dono });
  const [total, leads, acoes, equipe] = await Promise.all([
    prisma.sdrLead.count({ where }),
    prisma.sdrLead.findMany({ where, orderBy: { atualizadoEm: "desc" }, skip: (pagina - 1) * POR_PAGINA, take: POR_PAGINA, include: { sdrAcao: { select: { nome: true } }, usuario: { select: { nome: true } } } }),
    prisma.sdrAcao.findMany({ where: { empresaId: u.empresaId, ...(dono ? {} : { leads: { some: { usuarioId: u.id } } }) }, select: { id: true, nome: true }, orderBy: { criadoEm: "desc" } }),
    dono ? prisma.usuario.findMany({ where: { empresaId: u.empresaId, status: "ATIVO" }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }) : Promise.resolve([]),
  ]);
  // Entrada rápida: Ação padrão ativa (só o dono) e o aviso de falta de treinamento
  const emp = dono ? await prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { sdrAcaoPadraoId: true } }) : null;
  const padrao = emp?.sdrAcaoPadraoId ? await prisma.sdrAcao.findFirst({ where: { id: emp.sdrAcaoPadraoId, empresaId: u.empresaId, status: "ATIVA" }, select: { id: true, nome: true } }) : null;
  const semTreino = dono ? (await produtosTreinadosSdr(u.empresaId)) === 0 : false;
  // Destinos do botão Mover: só Ações Ativas ou Pausadas (o dono vê todas)
  const destinosMover = dono ? (await prisma.sdrAcao.findMany({ where: { empresaId: u.empresaId, status: { in: ["ATIVA", "PAUSADA"] } }, select: { id: true, nome: true, status: true }, orderBy: { criadoEm: "desc" } })).map((a) => ({ id: a.id, nome: a.nome, selo: a.status === "ATIVA" ? "Ativa" : "Pausada" })) : [];
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const qs = (p: number) => { const x = new URLSearchParams(); if (q) x.set("q", q); if (status) x.set("status", status); if (acaoId) x.set("acao", acaoId); if (resp) x.set("resp", resp); x.set("p", String(p)); return `/sdr/leads?${x}`; };
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho rotulo="Reativação" titulo="Leads do SDR" descricao={dono ? "Todos os leads das suas Ações." : "Os leads do SDR que estão com você."} /></CabecalhoFixo><AreaRolagem>
      {dono && <AdicionarLeadsSdr acaoPadrao={padrao} aviso={semTreino ? AVISO_SEM_TREINAMENTO : ""} />}
      <form className="card p-3 mt-3 flex flex-wrap gap-2 items-center" data-testid="filtros-sdr-leads">
        <input name="q" defaultValue={q} className="input !w-full sm:!w-[220px] !py-1.5" placeholder="Buscar nome ou telefone" aria-label="Buscar lead" />
        <select name="status" defaultValue={status} className="input !w-auto !py-1.5" aria-label="Filtrar por status">
          <option value="">Todos os status</option>
          {STATUS_FILTRAVEIS.map((k) => <option key={k} value={k}>{ROTULO_STATUS_SDR[k]}</option>)}
        </select>
        <select name="acao" defaultValue={acaoId} className="input !w-auto !py-1.5" aria-label="Filtrar por Ação">
          <option value="">Todas as Ações</option>
          {acoes.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
        </select>
        {dono && (
          <select name="resp" defaultValue={resp} className="input !w-auto !py-1.5" aria-label="Filtrar por responsável">
            <option value="">Todos os responsáveis</option>
            {equipe.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
          </select>
        )}
        <button className="btn-ghost" type="submit">Filtrar</button>
        {dono && <a className="btn-ghost" href={`/sdr/leads/csv?${new URLSearchParams(Object.entries({ q, status, acao: acaoId, resp }).filter(([, v]) => v))}`} data-testid="exportar-csv">Exportar CSV</a>}
      </form>
      <div className="card overflow-x-auto mt-3">
        {leads.length === 0 ? <p className="help p-4" data-testid="sdr-leads-vazio">Nenhum lead encontrado.</p> : (
          <table className="w-full text-[12.5px]" data-testid="tabela-sdr-leads">
            <thead><tr className="text-left text-[11px] text-[var(--muted)]"><th className="p-2">Lead</th><th className="p-2">Telefone</th><th className="p-2">Status</th><th className="p-2">Ação</th>{dono && <th className="p-2">Responsável</th>}<th className="p-2">Última resposta do lead</th><th className="p-2">Atualizado</th>{dono && <th className="p-2"></th>}</tr></thead>
            <tbody>
              {leads.map((l) => {
                const c = COR_STATUS_SDR[l.status]!;
                return (
                  <tr key={l.id} className="border-t border-[var(--border)]" data-testid={`sdr-lead-${l.nome}`}>
                    <td className="p-2 font-bold"><Link href={`/sdr/leads/${l.id}`} className="underline">{l.nome || "(sem nome)"}</Link></td>
                    <td className="p-2 whitespace-nowrap">{/^\d{10,15}$/.test(l.telefone) ? formatarTelefone(l.telefone) : l.telefone}</td>
                    <td className="p-2"><span className="chip" style={{ background: c.bg, color: c.fg }} data-testid="status-lead">{ROTULO_STATUS_SDR[l.status]}</span></td>
                    <td className="p-2">{l.sdrAcao.nome}</td>
                    {dono && <td className="p-2">{l.usuario.nome}</td>}
                    <td className="p-2 max-w-[260px] truncate" title={l.ultimaRespostaCliente || undefined}>{l.ultimaRespostaCliente || "—"}</td>
                    <td className="p-2 whitespace-nowrap">{l.atualizadoEm.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</td>
                    {dono && <td className="p-2"><BotaoMoverLead leadId={l.id} nomeLead={l.nome} acaoAtualId={l.sdrAcaoId} acaoAtual={l.sdrAcao.nome} destinos={destinosMover} /></td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {paginas > 1 && (
        <div className="flex items-center gap-2 mt-3 text-[12.5px]" data-testid="paginacao-sdr">
          {pagina > 1 && <Link className="btn-ghost" href={qs(pagina - 1)}>← Anterior</Link>}
          <span>Página {pagina} de {paginas} ({total} leads)</span>
          {pagina < paginas && <Link className="btn-ghost" href={qs(pagina + 1)}>Próxima →</Link>}
        </div>
      )}
    </AreaRolagem></PaginaFixa>
  );
}
