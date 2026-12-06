// Assistente de Nova Ação (decisão #261): 4 passos; o rascunho fica salvo no banco, então dá para voltar e continuar.
import { notFound } from "next/navigation";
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
  const [totalLeads, leads, opcoes] = acao
    ? await Promise.all([
        prisma.sdrLead.count({ where: { sdrAcaoId: acao.id } }),
        prisma.sdrLead.findMany({ where: { sdrAcaoId: acao.id }, orderBy: { criadoEm: "asc" }, take: 100 }),
        prisma.sdrOpcao.findMany({ where: { sdrAcaoId: acao.id, sdrLeadId: null }, orderBy: { ordem: "asc" } }),
      ])
    : [0, [], []];
  return (
    <section className="flex-1 flex flex-col">
      <Cabecalho rotulo="Reativação" titulo="Nova Ação" />
      <Assistente
        scripts={scripts}
        passoInicial={acao ? Math.min(4, Math.max(1, Number(passo) || 1)) : 1}
        acao={acao ? {
          id: acao.id, nome: acao.nome, sdrScriptId: acao.sdrScriptId, produtoOrigem: acao.produtoOrigem, objetivo: acao.objetivo, nomeAtendenteIA: acao.nomeAtendenteIA, mensagemConsultor: acao.mensagemConsultor,
          horarioInicio: acao.horarioInicio, horarioFim: acao.horarioFim, intervaloMinSeg: acao.intervaloMinSeg, intervaloMaxSeg: acao.intervaloMaxSeg,
        } : null}
        totalLeads={totalLeads}
        leads={leads.map((l) => ({ id: l.id, nome: l.nome, telefone: l.telefone, produtoOrigem: l.produtoOrigem, dataEntrada: l.dataEntrada?.toISOString() ?? null, motivoNaoFechamento: l.motivoNaoFechamento ?? "", origem: l.origem }))}
        opcoes={opcoes.map((o) => ({ nomeEmpreendimento: o.nomeEmpreendimento, valor: o.valor, regiao: o.regiao, metragem: o.metragem ?? "", tipologia: o.tipologia ?? "", finalidade: o.finalidade ?? "", diferencial: o.diferencial, link: o.link ?? "" }))}
      />
    </section>
  );
}
