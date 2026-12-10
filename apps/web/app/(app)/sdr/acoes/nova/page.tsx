// Assistente de Nova Ação (decisão #261): 4 passos; o rascunho fica salvo no banco, então dá para voltar e continuar.
import { notFound } from "next/navigation";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import { prisma } from "@filapro/db";
import { protegerTela } from "@/lib/auth/tela";
import { acessoDaSessao } from "@/lib/auth/acesso";
import { ehDonoDaConta } from "@/lib/upgrade";
import Cabecalho from "@/components/app/Cabecalho";
import Assistente from "./Assistente";

export const dynamic = "force-dynamic";

export default async function TelaNovaAcao({ searchParams }: { searchParams: Promise<{ acao?: string; passo?: string }> }) {
  const sessao = await protegerTela();
  const u = sessao.usuario;
  if (!acessoDaSessao(sessao).sdr || !ehDonoDaConta(u) || !u.empresaId) notFound();
  const { acao: acaoId, passo } = await searchParams;
  const acao = acaoId ? await prisma.sdrAcao.findFirst({ where: { id: acaoId, empresaId: u.empresaId, status: "RASCUNHO" } }) : null;
  const scripts = await prisma.sdrScript.findMany({ where: { empresaId: u.empresaId, status: "ATIVO" }, orderBy: { nome: "asc" }, select: { id: true, nome: true, produtoOrigem: true, conteudoScript: true } });
  const [totalLeads, leads] = acao
    ? await Promise.all([
        prisma.sdrLead.count({ where: { sdrAcaoId: acao.id } }),
        prisma.sdrLead.findMany({ where: { sdrAcaoId: acao.id }, orderBy: { criadoEm: "asc" }, take: 100 }),
      ])
    : [0, []];
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho rotulo="Reativação" titulo="Nova Ação" /></CabecalhoFixo><AreaRolagem>
      <Assistente
        scripts={scripts}
        passoInicial={acao ? Math.min(3, Math.max(1, Number(passo) === 4 ? 3 : Number(passo) || 1)) : 1}
        acao={acao ? {
          id: acao.id, nome: acao.nome, sdrScriptId: acao.sdrScriptId, produtoOrigem: acao.produtoOrigem, objetivo: acao.objetivo, nomeAtendenteIA: acao.nomeAtendenteIA, mensagemConsultor: acao.mensagemConsultor,
          horarioInicio: acao.horarioInicio, horarioFim: acao.horarioFim, intervaloMinSeg: acao.intervaloMinSeg, intervaloMaxSeg: acao.intervaloMaxSeg,
        } : null}
        totalLeads={totalLeads}
        leads={leads.map((l) => ({ id: l.id, nome: l.nome, telefone: l.telefone, produtoOrigem: l.produtoOrigem, dataEntrada: l.dataEntrada?.toISOString() ?? null, motivoNaoFechamento: l.motivoNaoFechamento ?? "", origem: l.origem }))}
      />
    </AreaRolagem></PaginaFixa>
  );
}
