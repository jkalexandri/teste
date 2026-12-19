// Atendimento IA > Produtos (decisão #452): a lista dos produtos, cada um com o seu atendimento.
import { redirect } from "next/navigation";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import Cabecalho from "@/components/app/Cabecalho";
import { prisma } from "@filapro/db";
import { atorEmpresaIA } from "@/lib/empresa-ia";
import { protegerTela } from "@/lib/auth/tela";
import ListaAtendimento from "./ListaAtendimento";

export const dynamic = "force-dynamic";

export default async function ProdutosAtendimentoPage() {
  await protegerTela("/atendimento-ia/produtos");
  const a = await atorEmpresaIA().catch(() => null);
  if (!a) redirect("/dashboard");
  const produtos = await prisma.produto.findMany({
    where: { fichaId: a.ficha.id },
    orderBy: { criadoEm: "desc" },
    select: { id: true, nome: true, script: true, apelidos: true, materiais: { select: { status: true } }, _count: { select: { arquivosIA: true, leadsAtendimento: true } } },
  });
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho
        rotulo="Atendimento IA • Produtos"
        titulo="Produtos"
        descricao="Cada produto tem o seu atendimento. A IA só usa o que está no produto em atendimento."
      /></CabecalhoFixo><AreaRolagem>
      <ListaAtendimento
        podeEditar={a.podeEditar}
        produtos={produtos.map((p) => ({
          id: p.id, nome: p.nome, temScript: p.script.trim().length > 0, apelidos: p.apelidos,
          materiais: p.materiais.length, lidos: p.materiais.filter((m) => m.status === "PRONTO").length,
          lendo: p.materiais.filter((m) => m.status === "LENDO").length, erros: p.materiais.filter((m) => m.status === "ERRO").length,
          arquivos: p._count.arquivosIA, leads: p._count.leadsAtendimento,
        }))}
      />
    </AreaRolagem></PaginaFixa>
  );
}
