// Camada 6 do antibloqueio — Variação de Mídia (decisão #236). Regras puras, usadas pelo site e pelo serviço 24/7.
// O WhatsApp compara a imagem em si (o conteúdo), não o nome do arquivo: por isso a imagem repetida em todas as mensagens é um sinal de envio em massa.

/** Quantas imagens extras a campanha aceita, além do anexo principal (total de até 5 imagens) */
export const MAX_MIDIAS_EXTRAS = 4;
/** Só JPG e PNG de até 5 MB entram no rodízio (PDF, vídeo e áudio seguem como anexo único) */
export const TIPOS_IMAGEM_RODIZIO = ["image/jpeg", "image/png"];
export const MAX_IMAGEM_RODIZIO_BYTES = 5 * 1024 * 1024;
/** Acima disto, uma imagem só para todos os leads vira aviso amarelo */
export const LEADS_AVISO_MIDIA = 500;

export type MidiaInfo = { id: string; tipo: string; tamanho: number; hash?: string | null };

export const ehImagemRodizio = (m: { tipo: string; tamanho: number }) => TIPOS_IMAGEM_RODIZIO.includes(m.tipo) && m.tamanho <= MAX_IMAGEM_RODIZIO_BYTES;

/** Ids de arquivo vindos do navegador (texto ou objeto com id), sem repetidos nem vazios, no máximo `MAX_MIDIAS_EXTRAS` */
export function idsMidias(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const ids = v.map((x) => (typeof x === "string" ? x : x && typeof x === "object" && "id" in x ? String((x as { id: unknown }).id) : "")).filter(Boolean);
  return [...new Set(ids)].slice(0, MAX_MIDIAS_EXTRAS);
}

/**
 * Imagens que o envio pode alternar. O anexo principal conta como a 1ª quando é imagem. Se o principal é PDF, vídeo ou áudio, não há
 * rodízio (as extras são ignoradas) e só ele é enviado. Imagens com o mesmo conteúdo (mesmo hash) contam uma vez só.
 */
export function candidatosMidia<T extends MidiaInfo>(principal: T | null, extras: T[], variar: boolean): T[] {
  if (principal && !ehImagemRodizio(principal)) return [principal];
  if (!variar) return principal ? [principal] : [];
  const vistos = new Set<string>();
  const saida: T[] = [];
  for (const m of [...(principal ? [principal] : []), ...extras.slice(0, MAX_MIDIAS_EXTRAS)]) {
    if (!ehImagemRodizio(m)) continue;
    const chave = m.hash || `id:${m.id}`;
    if (vistos.has(chave) || saida.some((s) => s.id === m.id)) continue;
    vistos.add(chave);
    saida.push(m);
  }
  return saida;
}

/** Sorteia a imagem do lead, sem repetir a do lead anterior (quando há mais de uma). `sorteio` é um número de 0 a 1. */
export function escolherMidia<T extends MidiaInfo>(pool: T[], anteriorId: string | null, sorteio: number): T | null {
  if (!pool.length) return null;
  const outros = pool.length > 1 && anteriorId ? pool.filter((m) => m.id !== anteriorId) : pool;
  const base = outros.length ? outros : pool;
  const s = Number.isFinite(sorteio) ? sorteio : 0;
  return base[Math.min(base.length - 1, Math.max(0, Math.floor(s * base.length)))]!;
}

/** Aviso amarelo: só 1 imagem para muitos leads */
export const avisoPoucasMidias = (imagens: number, totalLeads: number) => imagens === 1 && totalLeads > LEADS_AVISO_MIDIA;
