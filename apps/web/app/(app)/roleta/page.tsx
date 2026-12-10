// Roleta (decisão #198): o Admin da Empresa escolhe quem participa do rodízio dos leads das redes sociais e vê a fila e o histórico.
import { redirect } from "next/navigation";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import { prisma, Cargo, StatusAnuncio, StatusWhatsapp } from "@filapro/db";
import Cabecalho from "@/components/app/Cabecalho";
import { obterSessao } from "@/lib/auth/session";
import { formatarTelefone } from "@/lib/telefone";
import TelaRoleta from "./TelaRoleta";
import { protegerTela } from "@/lib/auth/tela";

export const dynamic = "force-dynamic";
const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://filaproleads.com.br";
const ONLINE_MS = 2 * 60_000;

export default async function RoletaPage() {
  await protegerTela(); // trava da tela antes de qualquer dado (decisão #130)
  const s = await obterSessao();
  if (!s || s.usuario.cargo !== Cargo.ADMIN_EMPRESA) redirect("/dashboard");
  const u = s.usuario;
  const empresa = u.empresa;
  const incluido = !!(empresa?.redesSociais || empresa?.sdrAte); // Redes Sociais ou SDR (decisão #306)
  const agora = Date.now();
  const equipe = incluido && empresa ? await prisma.usuario.findMany({ where: { empresaId: empresa.id, cargo: Cargo.USUARIO, status: "ATIVO" }, orderBy: { nome: "asc" } }) : [];
  const sessoes = equipe.length ? await prisma.whatsappSessao.findMany({ where: { id: { in: equipe.map((x) => x.id) } }, select: { id: true, status: true } }) : [];
  const fila = incluido ? await prisma.leadAnuncio.findMany({ where: { usuarioId: u.id, status: StatusAnuncio.AGUARDANDO_ROLETA }, orderBy: { recebidoEm: "asc" }, take: 100 }) : [];
  const historico = incluido && empresa ? await prisma.leadAnuncio.findMany({ where: { distribuidoParaId: { in: (await prisma.usuario.findMany({ where: { empresaId: empresa.id }, select: { id: true } })).map((x) => x.id) } }, orderBy: { distribuidoEm: "desc" }, take: 30 }) : [];
  const nomes = new Map(equipe.map((x) => [x.id, x.nome]));
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho
        rotulo="Configurações • Roleta"
        titulo="Roleta"
        descricao="Os leads das redes sociais (e os leads que o SDR resgatou) são entregues a um participante da equipe, em rodízio, e a IA da Conversas IA começa o atendimento. Quem recebe vai para o final da fila."
      /></CabecalhoFixo><AreaRolagem>
      <TelaRoleta
        incluido={incluido}
        endereco={u.tokenAnuncios ? `${SITE}/api/anuncios/${u.tokenAnuncios}` : null}
        equipe={equipe.map((x) => ({
          id: x.id, nome: x.nome, naRoleta: x.naRoleta,
          online: !!x.vistoEm && agora - x.vistoEm.getTime() <= ONLINE_MS,
          whatsapp: sessoes.find((z) => z.id === x.id)?.status === StatusWhatsapp.CONECTADO,
          recebeuEm: x.roletaRecebeuEm?.toISOString() ?? null,
        }))}
        fila={fila.map((a) => ({ id: a.id, nome: a.nome, telefone: /^\d{10,15}$/.test(a.telefone) ? formatarTelefone(a.telefone) : a.telefone, recebidoEm: a.recebidoEm.toISOString(), semAtendimento: !!a.semAtendimentoEm }))}
        historico={historico.map((a) => ({ id: a.id, nome: a.nome, telefone: /^\d{10,15}$/.test(a.telefone) ? formatarTelefone(a.telefone) : a.telefone, para: nomes.get(a.distribuidoParaId ?? "") ?? "(usuário removido)", quando: (a.distribuidoEm ?? a.recebidoEm).toISOString() }))}
      />
    </AreaRolagem></PaginaFixa>
  );
}
