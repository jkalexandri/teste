// Estilo de conversa (decisão #271): como a IA do Conversas IA deve soar (humana, sem cara de robô).
import { redirect } from "next/navigation";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import Cabecalho from "@/components/app/Cabecalho";
import { atorEmpresaIA } from "@/lib/empresa-ia";
import { protegerTela } from "@/lib/auth/tela";
import { SUGESTAO_PROIBIDAS } from "@/lib/sugestao-estilo";
import { lerTamanhoEstilo, MAX_EXEMPLOS_ESTILO, MAX_PROIBIDAS_ESTILO } from "@filapro/ia/src/estilo";
import TelaEstilo from "./TelaEstilo";

export const dynamic = "force-dynamic";

export default async function EstiloConversaPage() {
  await protegerTela();
  const a = await atorEmpresaIA().catch(() => null);
  // O Super Admin também tem o estilo dele (regra do dono, decisão #296): a ficha dele é a `superAdminId`
  if (!a || (!a.u.empresaId && a.u.cargo !== "SUPERADMIN")) redirect("/dashboard");
  const f = a.ficha;
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho
        rotulo="Configurações • Estilo de conversa"
        titulo="Estilo de conversa"
        descricao={a.podeEditar ? "Ensine a IA do Conversas IA a conversar do seu jeito: natural, curta e sem cara de robô." : "Como a IA conversa com os seus leads. Só o administrador pode alterar."}
      /></CabecalhoFixo><AreaRolagem>
      <TelaEstilo
        podeEditar={a.podeEditar}
        inicial={{ exemplos: f.estiloExemplos, proibidas: f.estiloProibidas, tamanho: lerTamanhoEstilo(f.estiloTamanho) }}
        sugestao={SUGESTAO_PROIBIDAS}
        maxExemplos={MAX_EXEMPLOS_ESTILO}
        maxProibidas={MAX_PROIBIDAS_ESTILO}
      />
    </AreaRolagem></PaginaFixa>
  );
}
