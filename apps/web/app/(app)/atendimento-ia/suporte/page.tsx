// Atendimento IA > Suporte e Fale conosco (decisão #452): só o Super Admin. As orientações do suporte (decisão #148) e o script do
// Fale conosco (decisão #178), que antes ficavam no fim do Empresa | IA do Super Admin.
import { redirect } from "next/navigation";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import Cabecalho from "@/components/app/Cabecalho";
import { Cargo } from "@filapro/db";
import { atorEmpresaIA } from "@/lib/empresa-ia";
import { protegerTela } from "@/lib/auth/tela";
import { MAX_ORIENTACOES_VISITANTE, SUGESTAO_ORIENTACOES_VISITANTE } from "@/lib/sugestao-visitante";
import { MAX_ORIENTACOES_SUPORTE, SUGESTAO_ORIENTACOES_SUPORTE, TESTES_POR_HORA } from "@/lib/sugestao-suporte";
import OrientacoesSuporte from "../../empresa-ia/OrientacoesSuporte";
import OrientacoesVisitante from "../../empresa-ia/OrientacoesVisitante";

export const dynamic = "force-dynamic";

export default async function SuporteFaleConoscoPage() {
  await protegerTela("/atendimento-ia/suporte");
  const a = await atorEmpresaIA().catch(() => null);
  if (!a || a.u.cargo !== Cargo.SUPERADMIN) redirect("/dashboard");
  const f = a.ficha;
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho
        rotulo="Atendimento IA • Suporte e Fale conosco"
        titulo="Suporte e Fale conosco"
        descricao="Como a IA responde os clientes no botão Suporte e os interessados no chat do site."
      /></CabecalhoFixo><AreaRolagem>
      <OrientacoesSuporte inicial={f.orientacoesSuporte} sugestao={SUGESTAO_ORIENTACOES_SUPORTE} max={MAX_ORIENTACOES_SUPORTE} testesPorHora={TESTES_POR_HORA} />
      <OrientacoesVisitante inicial={f.orientacoesVisitante} anterior={f.orientacoesVisitanteAnterior} sugestao={SUGESTAO_ORIENTACOES_VISITANTE} max={MAX_ORIENTACOES_VISITANTE} />
    </AreaRolagem></PaginaFixa>
  );
}
