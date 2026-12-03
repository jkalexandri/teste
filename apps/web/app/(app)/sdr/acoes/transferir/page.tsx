// Devolver leads do SDR ao FilaPro (decisão #261): só leads com status "Sem interesse".
import { notFound } from "next/navigation";
import { prisma } from "@filapro/db";
import { protegerTela } from "@/lib/auth/tela";
import { acessoDaSessao } from "@/lib/auth/acesso";
import { ehDonoDaConta } from "@/lib/upgrade";
import Cabecalho from "@/components/app/Cabecalho";
import Devolver from "./Devolver";

export const dynamic = "force-dynamic";

export default async function TelaDevolver() {
  const sessao = await protegerTela();
  const u = sessao.usuario;
  if (!acessoDaSessao(sessao).sdr || !ehDonoDaConta(u) || !u.empresaId) notFound();
  const leads = await prisma.sdrLead.findMany({ where: { empresaId: u.empresaId, status: "SEM_INTERESSE" }, orderBy: { atualizadoEm: "desc" }, take: 300, include: { sdrAcao: { select: { nome: true } } } });
  return (
    <section className="flex-1 flex flex-col">
      <Cabecalho rotulo="Reativação" titulo="Devolver ao FilaPro" />
      <Devolver leads={leads.map((l) => ({ id: l.id, nome: l.nome, telefone: l.telefone, acao: l.sdrAcao.nome, veioDoFilaPro: !!l.leadOrigemId }))} />
    </section>
  );
}
