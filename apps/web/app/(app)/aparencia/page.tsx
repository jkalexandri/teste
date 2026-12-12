// Aparência (decisão #395): cada pessoa escolhe a cor da plataforma; o Super Admin também define a cor padrão e a variação do login.
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import Cabecalho from "@/components/app/Cabecalho";
import { prisma, Cargo } from "@filapro/db";
import { obterSessao } from "@/lib/auth/session";
import { paletaValida, variacaoLoginValida, PALETA_PADRAO_INICIAL } from "@/lib/paletas";
import FormAparencia from "./FormAparencia";

export const dynamic = "force-dynamic";

export default async function AparenciaPage() {
  const s = await obterSessao();
  const cfg = await prisma.configVenda.findUnique({ where: { id: "config" }, select: { paletaPadrao: true, loginVariacao: true } });
  const padrao = paletaValida(cfg?.paletaPadrao) ? cfg!.paletaPadrao : PALETA_PADRAO_INICIAL;
  const login = variacaoLoginValida(cfg?.loginVariacao) ? cfg!.loginVariacao : "verde";
  const minha = paletaValida(s?.usuario.paleta) ? s!.usuario.paleta : null;
  const ehSuper = s?.usuario.cargo === Cargo.SUPERADMIN;
  return (
    <PaginaFixa>
      <CabecalhoFixo>
        <Cabecalho rotulo="Configurações • Aparência" titulo="Aparência" descricao={ehSuper ? "Cores da plataforma e da tela de login" : "Escolha a cor da plataforma"} />
      </CabecalhoFixo>
      <AreaRolagem>
        <FormAparencia minhaInicial={minha} padraoInicial={padrao} loginInicial={login} ehSuper={ehSuper} />
      </AreaRolagem>
    </PaginaFixa>
  );
}
