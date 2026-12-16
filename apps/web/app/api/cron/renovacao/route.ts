// GET /api/cron/renovacao — roda 1x por dia (agendador da VPS: deploy/rotinas.sh — decisão #99).
// Envia o link de renovação 10 dias antes e o lembrete 3 dias antes (decisão #42).
// Protegido por CRON_SECRET (o agendador envia "Authorization: Bearer <CRON_SECRET>").
import { diasAteBR, inicioDoDiaBR } from "@/lib/dias-br";
import { NextResponse } from "next/server";
import { prisma } from "@filapro/db";
import { enviarAvisoRenovacao, enviarAvisoRenovacaoAutomatica, enviarAvisoSdrVencendo } from "@/lib/renovacao";
import { canaisDoSuperAdmin } from "@filapro/db/src/avisos-tipos";
import { avisarContasVencendo, sincronizarFinanceiro } from "@/lib/financeiro";
import { enviarPelaPlataforma } from "@/lib/avisos-whatsapp";
import { chamarWorker } from "@/lib/worker";
import { reprocessarPendentes } from "@/lib/asaas-avisos";

export const dynamic = "force-dynamic";

// Dias de calendário no horário de Brasília (Módulo 3, item M5; decisão #276): o servidor pode estar em UTC
const diasAte = (d: Date) => diasAteBR(d);

export async function GET(req: Request) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || req.headers.get("authorization") !== `Bearer ${segredo}`) {
    return NextResponse.json({ erro: "Não autorizado." }, { status: 401 });
  }
  const limite = new Date(Date.now() + 11 * 86400000);
  const contas = await prisma.empresa.findMany({
    where: { ativa: true, expiraEm: { gte: inicioDoDiaBR(), lte: limite } },
  });

  let enviados10 = 0;
  let enviados3 = 0;
  for (const e of contas) {
    const d = diasAte(e.expiraEm);
    // Cobrança automática no cartão (decisão #124, item g): um aviso só, 3 dias antes, sem o link de renovação
    if (e.asaasAssinaturaId) {
      if (d <= 3 && !e.avisoRenovacao3Em && (await enviarAvisoRenovacaoAutomatica(e))) {
        await prisma.empresa.update({ where: { id: e.id }, data: { avisoRenovacao3Em: new Date(), avisoRenovacao10Em: e.avisoRenovacao10Em ?? new Date() } });
        enviados3++;
      }
      continue;
    }
    if (d <= 3 && !e.avisoRenovacao3Em) {
      if (await enviarAvisoRenovacao(e, d)) {
        // Lembrete de 3 dias cobre também o de 10 se este ainda não tinha saído.
        await prisma.empresa.update({ where: { id: e.id }, data: { avisoRenovacao3Em: new Date(), avisoRenovacao10Em: e.avisoRenovacao10Em ?? new Date() } });
        enviados3++;
      }
    } else if (d <= 10 && d > 3 && !e.avisoRenovacao10Em) {
      if (await enviarAvisoRenovacao(e, d)) {
        await prisma.empresa.update({ where: { id: e.id }, data: { avisoRenovacao10Em: new Date() } });
        enviados10++;
      }
    }
  }
  // SDR (decisão #257): aviso 10 e 3 dias antes do vencimento do SDR, uma vez cada (zera quando o SDR é renovado)
  let sdrAvisados = 0;
  const contasSdr = await prisma.empresa.findMany({ where: { ativa: true, sdrAte: { gte: inicioDoDiaBR(), lte: limite } } });
  for (const e of contasSdr) {
    const d = diasAte(e.sdrAte!);
    if (d <= 3 && !e.sdrAviso3Em) {
      if (await enviarAvisoSdrVencendo(e, d)) { await prisma.empresa.update({ where: { id: e.id }, data: { sdrAviso3Em: new Date(), sdrAviso10Em: e.sdrAviso10Em ?? new Date() } }); sdrAvisados++; }
    } else if (d <= 10 && d > 3 && !e.sdrAviso10Em) {
      if (await enviarAvisoSdrVencendo(e, d)) { await prisma.empresa.update({ where: { id: e.id }, data: { sdrAviso10Em: new Date() } }); sdrAvisados++; }
    }
  }
  // Gestão financeira (decisão #106): despesas fixas do mês, IA do mês anterior e aviso das contas vencendo
  const fin = await sincronizarFinanceiro().catch(() => null);
  const contasAvisadas = await avisarContasVencendo(async (texto) => {
    // Tipo "contas" do painel de Avisos (decisão #439): WhatsApp de avisos só se ligado; celular só para os Super Admins com ele ligado
    const canais = await canaisDoSuperAdmin("contas");
    const cfg = await prisma.configVenda.findUnique({ where: { id: "config" } });
    if (canais.whatsapp && cfg?.numeroAvisos) await enviarPelaPlataforma(cfg.numeroAvisos, texto, { prioridade: "alta" }).catch(() => undefined);
    for (const id of canais.celularIds) await chamarWorker(`/push/${id}/enviar`, { texto: texto.slice(0, 280), url: "/financeiro/contas", tipo: "contas" }).catch(() => undefined);
  }).catch(() => 0);
  // Avisos do Asaas que ficaram pela metade (decisão #117): tenta processar de novo
  const avisosAsaas = await reprocessarPendentes().catch(() => 0);
  return NextResponse.json({ verificadas: contas.length, sdrAvisados, enviados10, enviados3, financeiro: { semCotacao: fin?.semCotacao ?? false, contasAvisadas }, avisosAsaas });
}
