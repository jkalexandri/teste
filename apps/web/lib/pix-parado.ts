// Módulo 3, item B3: aviso ao Super Admin de PIX manual parado.
// Pedido por PIX manual (confirmação à mão) que passa de HORAS_PIX_PARADO aguardando gera UM aviso (WhatsApp da plataforma + celular).
// Roda dentro da rotina de 5 minutos (/api/cron/servico). O aviso é "reservado" no banco antes de sair, então nunca repete.
import "server-only";
import { prisma, StatusPedido } from "@filapro/db";
import { avisarSuperAdmins } from "@/lib/alertas-seguranca";
import { registrarLog } from "@/lib/logs";
import { formatarReais } from "@/lib/planos";

export const HORAS_PIX_PARADO = 2;

/** Devolve quantos avisos saíram nesta rodada. */
export async function avisarPixParado(agora = new Date()): Promise<number> {
  const limite = new Date(agora.getTime() - HORAS_PIX_PARADO * 3600_000);
  const parados = await prisma.pedido.findMany({
    where: { forma: "PIX_MANUAL", status: StatusPedido.AGUARDANDO, criadoEm: { lt: limite }, expiraEm: { gt: agora }, avisoParadoEm: null },
    orderBy: { criadoEm: "asc" },
    take: 20,
  });
  let enviados = 0;
  for (const p of parados) {
    // Reserva atômica: se duas rodadas se cruzarem, só uma avisa
    const r = await prisma.pedido.updateMany({ where: { id: p.id, avisoParadoEm: null, status: StatusPedido.AGUARDANDO }, data: { avisoParadoEm: agora } });
    if (r.count === 0) continue;
    await avisarSuperAdmins(`⏳ O pedido ${p.codigo} (${p.nome}, ${formatarReais(p.valor)}) está há mais de ${HORAS_PIX_PARADO} h aguardando PIX manual. Confira no banco e confirme em Pedidos.`, "/pedidos", "pedido"); // tipo "pedido" do painel de Avisos (decisão #439)
    await registrarLog(null, "PAGAMENTOS", `Aviso: pedido ${p.codigo} aguardando PIX manual há mais de ${HORAS_PIX_PARADO} h.`, null).catch(() => undefined);
    enviados++;
  }
  return enviados;
}
