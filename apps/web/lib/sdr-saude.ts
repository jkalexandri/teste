// Saúde dos WhatsApps do SDR (decisão #318): últimos 7 dias, por número, com as mesmas faixas do FilaPro (Boa/Atenção/Ruim).
// Enviados = envios do SDR (1º contato e retornos) pelo número; Respostas = enviados que o lead respondeu depois;
// Falhas = envios que falharam; Sair = leads marcados Sem interesse (pedido de saída incluído); Sem WA = telefones sem WhatsApp.
import "server-only";
import { prisma } from "@filapro/db";
import { saudePeloHistorico } from "@/lib/memoria-numero";
import { classificarSaude, type Saude } from "@/lib/metricas";

export type NumeroSdr = { numero: 1 | 2; sessaoId: string; telefone: string; status: string; saude: Saude };

export async function saudeDoNumeroSdr(empresaId: string, sessaoId: string, ehPrincipal: boolean): Promise<Saude> {
  // Memória do número (decisão #417): nota pelo histórico do telefone, quando já há totais
  const h = await saudePeloHistorico(sessaoId);
  if (h) return { ...h, dicas: h.dicas.filter((d) => !d.includes("modo Conservador")) };
  const desde = new Date(Date.now() - 7 * 86_400_000);
  // Lead antigo (sem número gravado) conta no principal
  const [r] = await prisma.$queryRaw<{ enviados: bigint; falhas: bigint; semwa: bigint; respostas: bigint; sairam: bigint }[]>`
    SELECT
      count(*) FILTER (WHERE f.status = 'ENVIADO') AS enviados,
      count(*) FILTER (WHERE f.status = 'FALHOU') AS falhas,
      count(*) FILTER (WHERE f."motivoFalha" = 'Número sem WhatsApp') AS semwa,
      count(*) FILTER (WHERE f.status = 'ENVIADO' AND EXISTS (SELECT 1 FROM "SdrConversa" c WHERE c."sdrLeadId" = f."sdrLeadId" AND c.remetente = 'CLIENTE' AND c."enviadoEm" > f."enviadoEm")) AS respostas,
      count(*) FILTER (WHERE f.status = 'ENVIADO' AND l.status = 'SEM_INTERESSE' AND l."resultadoEm" IS NULL) AS sairam
    FROM "SdrFilaEnvio" f
    JOIN "SdrAcao" a ON a.id = f."sdrAcaoId"
    JOIN "SdrLead" l ON l.id = f."sdrLeadId"
    WHERE a."empresaId" = ${empresaId} AND f."agendadoPara" >= ${desde}
      AND (l."sessaoId" = ${sessaoId} OR (${ehPrincipal}::boolean AND l."sessaoId" IS NULL))`;
  const [ev] = await prisma.$queryRaw<{ quedas: bigint; bloqueios: bigint }[]>`
    SELECT count(*) FILTER (WHERE tipo = 'QUEDA') AS quedas, count(*) FILTER (WHERE tipo = 'BLOQUEIO') AS bloqueios
    FROM "EventoSessao" WHERE "sessaoId" = ${sessaoId} AND em >= ${desde}`;
  const s = classificarSaude(Number(r?.enviados ?? 0), Number(r?.falhas ?? 0), Number(r?.semwa ?? 0), Number(r?.respostas ?? 0), Number(r?.sairam ?? 0), Number(ev?.quedas ?? 0), Number(ev?.bloqueios ?? 0));
  // A dica do "modo Conservador" é das campanhas do FilaPro; não vale no SDR
  return { ...s, dicas: s.dicas.filter((d) => !d.includes("modo Conservador")) };
}

/** Os 2 WhatsApps do SDR da conta (o 2º só aparece se já foi conectado alguma vez). */
export async function numerosDoSdr(empresaId: string): Promise<NumeroSdr[]> {
  const ids = [`sdr-${empresaId}`, `sdr2-${empresaId}`];
  const sessoes = await prisma.whatsappSessao.findMany({ where: { id: { in: ids } }, select: { id: true, numero: true, status: true } });
  const saidas: NumeroSdr[] = [];
  for (const [i, id] of ids.entries()) {
    const s = sessoes.find((x) => x.id === id);
    if (i === 1 && !s) continue;
    saidas.push({ numero: (i + 1) as 1 | 2, sessaoId: id, telefone: s?.numero ?? "", status: s?.status ?? "DESCONECTADO", saude: await saudeDoNumeroSdr(empresaId, id, i === 0) });
  }
  return saidas;
}
