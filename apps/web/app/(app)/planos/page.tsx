// Super Admin → Planos: edita o conteúdo dos cartões, escolhe quais aparecem
// no popup do login, o plano em destaque e a ordem (decisão #27).
import { prisma } from "@filapro/db";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import Cabecalho from "@/components/app/Cabecalho";
import EditorPlanos from "./EditorPlanos";
import EditorSobre from "./EditorSobre";
import { protegerTela } from "@/lib/auth/tela";
import { garantirPlanoSdr } from "@/lib/sdr-plano";

export const dynamic = "force-dynamic";

export default async function PlanosPage() {
  await protegerTela(); // trava da tela antes de qualquer dado (decisão #130)
  await garantirPlanoSdr(); // o plano SDR aparece aqui para o Super Admin definir o preço (decisão #257)
  const planos = await prisma.plano.findMany({ orderBy: { ordem: "asc" } });
  const config = await prisma.configVenda.findUnique({ where: { id: "config" }, select: { sobreTexto: true } });
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho
        rotulo="Super Admin • Configurações"
        titulo="Planos"
        descricao="Edite os cartões do popup “Planos” da tela de login. Só os planos marcados como visíveis aparecem para o cliente."
      /></CabecalhoFixo><AreaRolagem>
      <EditorPlanos planos={planos.map(({ criadoEm, atualizadoEm, ...p }) => p)} />
      <EditorSobre inicial={config?.sobreTexto ?? ""} />
    </AreaRolagem></PaginaFixa>
  );
}
