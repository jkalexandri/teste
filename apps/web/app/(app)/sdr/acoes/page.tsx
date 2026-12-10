// Ações do SDR (decisão #261): lista das Ações da conta e atalho para criar uma nova.
import Link from "next/link";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import { notFound } from "next/navigation";
import { prisma } from "@filapro/db";
import { protegerTela } from "@/lib/auth/tela";
import { acessoDaSessao } from "@/lib/auth/acesso";
import { ehDonoDaConta } from "@/lib/upgrade";
import Cabecalho from "@/components/app/Cabecalho";
import BotaoExcluirRascunho from "./BotaoExcluirRascunho";
import BotaoPausar from "./BotaoPausar";
import BotaoExcluirAcao from "./BotaoExcluirAcao";

export const dynamic = "force-dynamic";
const ROTULO = { RASCUNHO: "Rascunho", ATIVA: "Ativa", PAUSADA: "Pausada", CONCLUIDA: "Concluída" } as const;

export default async function TelaAcoes() {
  const sessao = await protegerTela();
  const u = sessao.usuario;
  if (!acessoDaSessao(sessao).sdr || !ehDonoDaConta(u) || !u.empresaId) notFound();
  const acoes = await prisma.sdrAcao.findMany({ where: { empresaId: u.empresaId }, orderBy: { criadoEm: "desc" }, include: { sdrScript: { select: { nome: true } }, _count: { select: { leads: true } } } });
  const emp = await prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { sdrAcaoPadraoId: true } });
  // Destinos possíveis ao excluir uma Ação com leads: só Ativas e Pausadas
  const destinos = acoes.filter((a) => a.status === "ATIVA" || a.status === "PAUSADA").map((a) => ({ id: a.id, nome: a.nome, selo: ROTULO[a.status] }));
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho rotulo="Reativação" titulo="Ações" /></CabecalhoFixo><AreaRolagem>
      <div className="flex flex-wrap gap-2 mt-3 mb-2">
        <Link className="btn-primary" href="/sdr/acoes/nova" data-testid="nova-acao">+ Nova Ação</Link>
      </div>
      {acoes.length === 0 ? (
        <div className="card p-4"><p className="help">Nenhuma Ação ainda. Uma Ação junta um script ativo, os leads a reativar e de 1 a 5 opções de imóvel.</p></div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-[12.5px]">
            <thead><tr className="text-left text-[11px] text-[var(--muted)]"><th className="p-2">Nome</th><th className="p-2">Script</th><th className="p-2">Leads</th><th className="p-2">Criada em</th><th className="p-2">Status</th><th className="p-2"></th></tr></thead>
            <tbody>
              {acoes.map((a) => (
                <tr key={a.id} className="border-t border-[var(--border)]" data-testid={`acao-${a.nome}`}>
                  <td className="p-2 font-bold">{a.nome}{emp?.sdrAcaoPadraoId === a.id && <span className="chip ml-2" style={{ background: "#e8f7ee", color: "#18864b" }}>Ação padrão</span>}</td>
                  <td className="p-2">{a.sdrScript.nome}</td>
                  <td className="p-2">{a._count.leads}</td>
                  <td className="p-2">{a.criadoEm.toLocaleDateString("pt-BR")}</td>
                  <td className="p-2"><b data-testid="status">{ROTULO[a.status]}</b></td>
                  <td className="p-2">{(a.status === "ATIVA" || a.status === "PAUSADA") && <div className="flex gap-1"><BotaoPausar id={a.id} status={a.status} /><BotaoExcluirAcao id={a.id} nome={a.nome} leads={a._count.leads} destinos={destinos} /></div>}{a.status === "RASCUNHO" && <div className="flex gap-1"><Link className="btn-ghost" href={`/sdr/acoes/nova?acao=${a.id}`}>Continuar</Link><BotaoExcluirRascunho id={a.id} /></div>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AreaRolagem></PaginaFixa>
  );
}
