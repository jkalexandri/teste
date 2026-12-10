// Configurações do SDR (decisão #307, só o dono): envio automático de leads frios do FilaPro ao SDR.
import { notFound } from "next/navigation";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import { prisma } from "@filapro/db";
import { protegerTela } from "@/lib/auth/tela";
import { acessoDaSessao } from "@/lib/auth/acesso";
import { ehDonoDaConta } from "@/lib/upgrade";
import Cabecalho from "@/components/app/Cabecalho";
import FormConfigSdr from "./FormConfigSdr";

export const dynamic = "force-dynamic";

export default async function ConfiguracoesSdr() {
  const sessao = await protegerTela();
  const u = sessao.usuario;
  if (!acessoDaSessao(sessao).sdr || !ehDonoDaConta(u) || !u.empresaId) notFound();
  const [emp, acoes] = await Promise.all([
    prisma.empresa.findUniqueOrThrow({ where: { id: u.empresaId }, select: { sdrFrioAuto: true, sdrFrioHoras: true, sdrAcaoPadraoId: true } }),
    prisma.sdrAcao.findMany({ where: { empresaId: u.empresaId, status: { in: ["ATIVA", "PAUSADA"] } }, select: { id: true, nome: true, status: true }, orderBy: { criadoEm: "asc" } }),
  ]);
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho rotulo="Reativação" titulo="Configurações do SDR" descricao="Leads frios do FilaPro Leads vão para o SDR com todo o histórico, e a IA do SDR reinicia o contato a partir dele." /></CabecalhoFixo><AreaRolagem>
      <FormConfigSdr ligado={emp.sdrFrioAuto} horas={emp.sdrFrioHoras} acaoId={emp.sdrAcaoPadraoId ?? ""} acoes={acoes} />
    </AreaRolagem></PaginaFixa>
  );
}
