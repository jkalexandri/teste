// Scripts do SDR (decisão #260): lista, criação/edição, duplicar, arquivar, ativar e testar. Só o dono da conta.
import { notFound } from "next/navigation";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import { prisma } from "@filapro/db";
import { protegerTela } from "@/lib/auth/tela";
import { acessoDaSessao } from "@/lib/auth/acesso";
import { ehDonoDaConta } from "@/lib/upgrade";
import Cabecalho from "@/components/app/Cabecalho";
import GestaoScripts from "./GestaoScripts";

export const dynamic = "force-dynamic";

export default async function TelaScripts() {
  const sessao = await protegerTela();
  const u = sessao.usuario;
  if (!acessoDaSessao(sessao).sdr || !ehDonoDaConta(u) || !u.empresaId) notFound();
  const lista = await prisma.sdrScript.findMany({ where: { empresaId: u.empresaId }, orderBy: { criadoEm: "desc" } });
  const scripts = lista.map((s) => ({
    id: s.id, nome: s.nome, produtoOrigem: s.produtoOrigem, conteudoScript: s.conteudoScript, status: s.status,
    criadoEm: s.criadoEm.toISOString(), testado: !!s.testadoEm && s.testadoEm >= s.conteudoEm,
  }));
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho rotulo="Reativação" titulo="Scripts" /></CabecalhoFixo><AreaRolagem>
      <GestaoScripts scripts={scripts} />
    </AreaRolagem></PaginaFixa>
  );
}
