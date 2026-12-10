// Simulador do SDR (decisão #260): testa o script numa conversa estilo WhatsApp, sem enviar nada de verdade.
import { notFound } from "next/navigation";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import { prisma } from "@filapro/db";
import { protegerTela } from "@/lib/auth/tela";
import { acessoDaSessao } from "@/lib/auth/acesso";
import { ehDonoDaConta } from "@/lib/upgrade";
import Cabecalho from "@/components/app/Cabecalho";
import Simulador from "./Simulador";

export const dynamic = "force-dynamic";

export default async function TelaSimulador({ searchParams }: { searchParams: Promise<{ script?: string }> }) {
  const sessao = await protegerTela();
  const u = sessao.usuario;
  if (!acessoDaSessao(sessao).sdr || !ehDonoDaConta(u) || !u.empresaId) notFound();
  const { script } = await searchParams;
  const lista = await prisma.sdrScript.findMany({ where: { empresaId: u.empresaId, status: { not: "ARQUIVADO" } }, orderBy: { criadoEm: "desc" }, select: { id: true, nome: true, status: true, produtoOrigem: true } });
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho rotulo="Reativação" titulo="Simulador" /></CabecalhoFixo><AreaRolagem>
      <Simulador scripts={lista} inicial={script && lista.some((s) => s.id === script) ? script : lista[0]?.id ?? ""} />
    </AreaRolagem></PaginaFixa>
  );
}
