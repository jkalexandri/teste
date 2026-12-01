// Camada 1 do antibloqueio — Variação Semântica (decisão #232).
// Regras puras (sem banco), usadas pelo site (tela e ações) e pelo serviço 24/7 (envio): a mesma regra nos dois lados.

/** Estruturas da mensagem (Camada 2, decisão #232: aqui só ficam guardadas; o sorteio por estrutura chega na Etapa 3B-2). */
export const ESTRUTURAS = ["DIRETO", "PERGUNTA", "PROVA_SOCIAL"] as const;
export type Estrutura = (typeof ESTRUTURAS)[number];
export const ROTULO_ESTRUTURA: Record<Estrutura, string> = { DIRETO: "Direto", PERGUNTA: "Pergunta", PROVA_SOCIAL: "Prova social" };

/** Uma versão da mensagem. `origem`: escrita pela IA ou à mão. */
export type Versao = { texto: string; estrutura: Estrutura; origem: "ia" | "manual" };

/** No máximo 30 versões por campanha (IA + manuais), 10 por geração, 3 gerações por campanha (decisão #232). */
export const MAX_VERSOES = 30;
export const VERSOES_POR_GERACAO = 10;
export const MAX_GERACOES = 3;
export const MAX_TEXTO_VERSAO = 4000;

/** Lê o que vem do banco ou do navegador e devolve só versões válidas (texto não vazio, estrutura e origem conhecidas). Nunca quebra. */
export function lerVersoes(v: unknown): Versao[] {
  if (!Array.isArray(v)) return [];
  const saida: Versao[] = [];
  for (const x of v) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    const texto = typeof o.texto === "string" ? o.texto.slice(0, MAX_TEXTO_VERSAO) : "";
    if (!texto.trim()) continue;
    const estrutura = (ESTRUTURAS as readonly string[]).includes(String(o.estrutura)) ? (o.estrutura as Estrutura) : "DIRETO";
    saida.push({ texto, estrutura, origem: o.origem === "ia" ? "ia" : "manual" });
    if (saida.length >= MAX_VERSOES) break;
  }
  return saida;
}

/** Um texto que pode ser enviado. `indice`: 0 = mensagem principal; n = versão n da lista (é o que fica gravado em Envio.versao). */
export type Candidato = { texto: string; indice: number };

/**
 * Textos que o envio pode usar. Camada 1 ligada: a principal e todas as versões (sem os vazios). Desligada: só a principal.
 * Se a principal estiver vazia, usa a primeira versão que existir (comportamento de antes).
 */
export function candidatos(principal: string, versoes: Versao[], variar: boolean): Candidato[] {
  const todos: Candidato[] = [{ texto: principal, indice: 0 }, ...versoes.map((v, i) => ({ texto: v.texto, indice: i + 1 }))].filter((c) => c.texto.trim());
  return variar ? todos : todos.slice(0, 1);
}

/**
 * Escolhe um texto pelo sorteio (0 a 1) SEM repetir o último usado (a mesma versão nunca vai a 2 leads seguidos).
 * Com um só texto disponível, usa esse mesmo. `ultimo` = índice do último envio da campanha (ou null).
 */
export function escolherSemRepetir(pool: Candidato[], ultimo: number | null, sorteio: number): Candidato | null {
  if (!pool.length) return null;
  const outros = pool.length > 1 && ultimo !== null ? pool.filter((c) => c.indice !== ultimo) : pool;
  const base = outros.length ? outros : pool;
  const s = Number.isFinite(sorteio) ? sorteio : 0;
  return base[Math.min(base.length - 1, Math.max(0, Math.floor(s * base.length)))]!;
}

/** Quantos textos diferentes são recomendados para a lista de leads: 1 a cada 65 leads, no mínimo 3 e no máximo 12 (500 leads → 8). */
export function minimoVersoes(totalLeads: number) {
  const n = Math.ceil(Math.max(0, totalLeads) / 65);
  return Math.min(12, Math.max(3, n));
}
