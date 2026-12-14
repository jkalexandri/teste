// Trava geral dos avisos (decisão #422): o mesmo acontecimento nunca avisa duas vezes o mesmo usuário,
// seja no WhatsApp ou no app (push). Cada aviso tem uma "chave" que identifica o acontecimento
// (ex.: lead + id da mensagem). Mesma chave = não envia; acontecimento novo = chave nova = envia.
import { prisma } from "@filapro/db";

/** Dias que as chaves ficam guardadas (a rotina diária apaga as mais antigas). */
export const DIAS_CHAVES_AVISO = 30;

/**
 * Reserva o aviso para o usuário. Devolve true se pode enviar (primeira vez) e false se este acontecimento já foi avisado.
 * A reserva é atômica (valor único no banco): duas execuções ao mesmo tempo não enviam duas vezes.
 * Sem chave, não há como identificar o acontecimento: envia (comportamento de antes).
 */
export async function reservarAviso(usuarioId: string, chave?: string | null): Promise<boolean> {
  if (!chave) return true;
  try {
    await prisma.avisoEnviado.create({ data: { usuarioId, chave: chave.slice(0, 300) } });
    return true;
  } catch (e) {
    if ((e as { code?: string })?.code === "P2002") return false; // já avisado
    throw e;
  }
}

/** Apaga as chaves antigas (rotina diária). */
export async function limparChavesDeAviso(agora = new Date()) {
  const corte = new Date(agora.getTime() - DIAS_CHAVES_AVISO * 86_400_000);
  return (await prisma.avisoEnviado.deleteMany({ where: { criadoEm: { lt: corte } } })).count;
}
