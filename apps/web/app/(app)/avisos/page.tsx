// Avisos (etapa 10b — decisões #81 e #94): o usuário escolhe o número e quais avisos quer receber.
import { redirect } from "next/navigation";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import { Cargo, prisma } from "@filapro/db";
import Cabecalho from "@/components/app/Cabecalho";
import { obterSessao } from "@/lib/auth/session";
import { formatarTelefone } from "@/lib/telefone";
import FormAvisos from "./FormAvisos";
import { protegerTela } from "@/lib/auth/tela";

export const dynamic = "force-dynamic";

export default async function AvisosPage() {
  await protegerTela(); // trava da tela antes de qualquer dado (decisão #130)
  const s = await obterSessao();
  if (!s) redirect("/login");
  const u = s.usuario;
  const admin = u.cargo === Cargo.ADMIN_EMPRESA;
  const aparelhos = await prisma.pushInscricao.count({ where: { usuarioId: u.id } }); // aparelhos com o app ativado
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho
        rotulo="Configurações • Avisos"
        titulo="Avisos"
        descricao={admin
          ? "Receba no WhatsApp os avisos dos leads de todos os usuários da empresa. Os avisos saem pelo número da plataforma."
          : "Receba no WhatsApp os avisos dos seus leads. Os avisos saem pelo número da plataforma."}
      /></CabecalhoFixo><AreaRolagem>
      <FormAvisos
        inicial={{
          numeroAvisos: u.numeroAvisos ? formatarTelefone(u.numeroAvisos) : "",
          whatsapp: u.whatsapp ? formatarTelefone(u.whatsapp) : "", aparelhos,
          avisoQuente: u.avisoQuente, avisoAnuncio: u.avisoAnuncio, avisoRespondeu: u.avisoRespondeu, avisoCampanhaInicio: u.avisoCampanhaInicio, avisoCampanhaFim: u.avisoCampanhaFim, avisoCelular: u.avisoCelular,
          avisoConexao: u.avisoConexao, silencioAtivo: u.silencioAtivo, silencioDe: u.silencioDe, silencioAte: u.silencioAte, ultimoAvisoEm: u.ultimoAvisoEm?.toISOString() ?? null,
        }}
      />
    </AreaRolagem></PaginaFixa>
  );
}
