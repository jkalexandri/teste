// Roleta SDR (decisão #265): o Admin da Empresa escolhe quem recebe os leads que a IA marcou como INTERESSADO.
import { redirect } from "next/navigation";
import { prisma, Cargo } from "@filapro/db";
import Cabecalho from "@/components/app/Cabecalho";
import { protegerTela } from "@/lib/auth/tela";
import { acessoDaSessao } from "@/lib/auth/acesso";
import { formatarTelefone } from "@/lib/telefone";
import TelaRoletaSdr from "./TelaRoletaSdr";

export const dynamic = "force-dynamic";
const ONLINE_MS = 2 * 60_000;

export default async function RoletaSdrPage() {
  const s = await protegerTela();
  const u = s.usuario;
  if (u.cargo !== Cargo.ADMIN_EMPRESA || !u.empresaId || !acessoDaSessao(s).sdr) redirect("/sdr");
  const agora = Date.now();
  const equipe = await prisma.usuario.findMany({ where: { empresaId: u.empresaId, cargo: Cargo.USUARIO, status: "ATIVO" }, orderBy: { nome: "asc" } });
  const fila = await prisma.sdrLead.findMany({ where: { empresaId: u.empresaId, aguardandoRoleta: true }, orderBy: { interessadoEm: "asc" }, take: 100 });
  const historico = await prisma.sdrLead.findMany({ where: { empresaId: u.empresaId, distribuidoEm: { not: null } }, orderBy: { distribuidoEm: "desc" }, take: 30, include: { usuario: { select: { nome: true } } } });
  const tel = (t: string) => (/^\d{10,15}$/.test(t) ? formatarTelefone(t) : t);
  return (
    <section className="flex-1 flex flex-col">
      <Cabecalho rotulo="Equipe" titulo="Roleta SDR" descricao="A IA conduz a conversa. Quando o lead demonstra interesse, ele é entregue a um participante da equipe, em rodízio. Quem recebe vai para o final da fila." />
      <TelaRoletaSdr
        equipe={equipe.map((x) => ({ id: x.id, nome: x.nome, permissao: x.permissoes.includes("sdr"), naRoleta: x.naRoletaSdr, online: !!x.vistoEm && agora - x.vistoEm.getTime() <= ONLINE_MS }))}
        fila={fila.map((l) => ({ id: l.id, nome: l.nome, telefone: tel(l.telefone), desde: (l.interessadoEm ?? l.atualizadoEm).toISOString(), semAtendimento: !!l.semAtendimentoEm }))}
        historico={historico.map((l) => ({ id: l.id, nome: l.nome, telefone: tel(l.telefone), para: l.usuario.nome, quando: l.distribuidoEm!.toISOString() }))}
      />
    </section>
  );
}
