// Atendimento IA > Testar atendimento (decisão #452): simula um lead e mostra para qual produto a recepção levou, antes da resposta.
// É o "Testar uma pergunta de lead" de antes (decisão #244), que ficava no fim do Empresa | IA. Não envia nada pelo WhatsApp.
import { redirect } from "next/navigation";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import Cabecalho from "@/components/app/Cabecalho";
import { prisma } from "@filapro/db";
import { atorEmpresaIA } from "@/lib/empresa-ia";
import { protegerTela } from "@/lib/auth/tela";
import TesteConversaIA from "../../empresa-ia/TesteConversaIA";

export const dynamic = "force-dynamic";

export default async function TestarAtendimentoPage() {
  await protegerTela("/atendimento-ia/testar");
  const a = await atorEmpresaIA().catch(() => null);
  if (!a) redirect("/dashboard");
  const produtos = await prisma.produto.findMany({ where: { fichaId: a.ficha.id }, orderBy: { criadoEm: "desc" }, select: { id: true, nome: true } });
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho
        rotulo="Atendimento IA • Testar atendimento"
        titulo="Testar atendimento"
        descricao="Escolha de onde o lead veio, escreva a mensagem dele e veja a decisão da recepção e a resposta da IA."
      /></CabecalhoFixo><AreaRolagem>
      {a.podeEditar
        ? <TesteConversaIA temScript={a.ficha.scriptAtendimento.trim().length > 0} produtos={produtos} />
        : <div className="card p-4 mt-3 text-[13px]" style={{ color: "var(--muted)" }}>Só o administrador da conta pode testar o atendimento.</div>}
    </AreaRolagem></PaginaFixa>
  );
}
