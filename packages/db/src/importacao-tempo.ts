// Estimativa de tempo da importação de leads com teste de WhatsApp: o teto diário (500 números novos por dia, por WhatsApp)
// é o que decide. Usado pela tela (site) e pelo serviço 24/7.

/** Teto de números NOVOS testados por dia em cada WhatsApp nas importações (consulta em massa é sinal de bloqueio). */
export const LIMITE_DIARIO_IMPORTACAO = 500;
/** Ritmo de teste: lotes de 20 com pausa de 1,5 s (≈ 2,5 s por lote, contando a consulta) */
const SEGUNDOS_POR_NUMERO = 2.5 / 20;

export type Estimativa = {
  /** Números que ainda precisam ser consultados no WhatsApp (os já testados nos últimos 30 dias não contam) */
  novos: number;
  /** Cabe no que resta do teto de hoje? Se não, leva mais de um dia */
  excedeTeto: boolean;
  /** Dias de calendário até concluir (0 = hoje) */
  dias: number;
  /** Conclusão prevista (dia, em Brasília) quando passa de hoje */
  concluiEm: string | null;
  /** "cerca de 3 dias (conclui em 13/12)" */
  texto: string;
};

const fmt = (n: number) => n.toLocaleString("pt-BR");

/**
 * `novos`: números ainda por consultar desta importação MAIS os das importações que estão na frente (uma por vez por dono).
 * `usadasHoje`: consultas já feitas hoje por este WhatsApp.
 */
export function estimarImportacao(novos: number, usadasHoje: number, agora = new Date()): Estimativa {
  const restaHoje = Math.max(0, LIMITE_DIARIO_IMPORTACAO - usadasHoje);
  if (novos <= 0) return { novos: 0, excedeTeto: false, dias: 0, concluiEm: null, texto: "menos de 1 minuto" };
  if (novos <= restaHoje) {
    const min = Math.max(1, Math.ceil((novos * SEGUNDOS_POR_NUMERO) / 60));
    return { novos, excedeTeto: false, dias: 0, concluiEm: null, texto: min <= 1 ? "cerca de 1 minuto" : `cerca de ${fmt(min)} minutos` };
  }
  // O que passa do teto de hoje vai para os dias seguintes, 500 por dia (começa 5 min depois da meia-noite)
  const dias = Math.ceil((novos - restaHoje) / LIMITE_DIARIO_IMPORTACAO);
  const fim = new Date(agora.getTime() + dias * 86_400_000);
  const concluiEm = fim.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
  return { novos, excedeTeto: true, dias, concluiEm, texto: `cerca de ${fmt(dias)} ${dias === 1 ? "dia" : "dias"} (conclui em ${concluiEm})` };
}
