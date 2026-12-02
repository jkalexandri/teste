// Camada 1 do antibloqueio — Variação Semântica (decisão #232).
// Regras puras (sem banco), usadas pelo site (tela e ações) e pelo serviço 24/7 (envio): a mesma regra nos dois lados.

/** Estruturas da mensagem (Camada 2, decisões #232 e #235). "Quebrado em 2 mensagens" não é uma estrutura de texto: é um jeito de enviar (ver `EstruturaEnvio`). */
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

/** Um texto que pode ser enviado. `indice`: 0 = mensagem principal; n = versão n da lista (é o que fica gravado em Envio.versao). `estrutura`: a da versão; a principal conta como Direto. */
export type Candidato = { texto: string; indice: number; estrutura: Estrutura };

/**
 * Textos que o envio pode usar. Camada 1 ligada: a principal e todas as versões (sem os vazios). Desligada: só a principal.
 * Se a principal estiver vazia, usa a primeira versão que existir (comportamento de antes).
 */
export function candidatos(principal: string, versoes: Versao[], variar: boolean): Candidato[] {
  const todos: Candidato[] = [{ texto: principal, indice: 0, estrutura: "DIRETO" as Estrutura }, ...versoes.map((v, i) => ({ texto: v.texto, indice: i + 1, estrutura: v.estrutura }))].filter((c) => c.texto.trim());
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

// ===================== Camada 2 — Variação de Estrutura (decisão #235) =====================

/** Como o lead recebe: uma das 3 estruturas de texto, ou "QUEBRADO" (a mesma mensagem em 2 envios, com uma espera de 4 a 8 s no meio). */
export type EstruturaEnvio = Estrutura | "QUEBRADO";
/** Espera entre as duas partes do "Quebrado em 2": de 4 a 8 segundos (com "digitando…"). */
export const ESPERA_ENTRE_PARTES_MS = { min: 4000, max: 8000 };
/** Só quebra mensagem com pelo menos 80 letras e 2 frases; senão vai inteira (uma parte minúscula parece erro). */
export const MIN_LETRAS_QUEBRAR = 80;
const MIN_LETRAS_PARTE = 15;

/**
 * Divide o texto em 2 partes, na fronteira de frase mais próxima do meio (depois de . ! ? ou …). Devolve null se não há onde
 * cortar sem deixar uma parte muito curta. Funciona com o texto ainda com {nome} e {saudacao} (não corta no meio deles).
 */
export function dividirEmDuas(texto: string): [string, string] | null {
  const t = texto.trim();
  let melhor: [string, string] | null = null, distancia = Infinity;
  for (const m of t.matchAll(/[.!?…]+["”’')\]]*\s+/g)) {
    const corte = (m.index ?? 0) + m[0].length;
    const a = t.slice(0, corte).trim(), b = t.slice(corte).trim();
    if (a.length < MIN_LETRAS_PARTE || b.length < MIN_LETRAS_PARTE) continue;
    const d = Math.abs(corte - t.length / 2);
    if (d < distancia) { distancia = d; melhor = [a, b]; }
  }
  return melhor;
}
/** Este texto pode ser enviado "Quebrado em 2"? (80 letras ou mais e um corte de frase possível) */
export const podeQuebrar = (texto: string) => texto.trim().length >= MIN_LETRAS_QUEBRAR && dividirEmDuas(texto) !== null;

/** O que o último envio da campanha usou (para não repetir a mesma versão nem a mesma estrutura em 2 leads seguidos). */
export type UltimoEnvio = { indice: number | null; estrutura: string | null };

/**
 * Camada 2: sorteia PRIMEIRO a estrutura, nunca igual à do lead anterior (quando há outra disponível), e DEPOIS a versão dessa
 * estrutura, sem repetir a versão anterior. Estruturas disponíveis = as que têm pelo menos uma versão no pool (a principal conta
 * como Direto) + "QUEBRADO", se algum texto puder ser quebrado. `s1` e `s2` são sorteios de 0 a 1.
 */
export function escolherComEstrutura(pool: Candidato[], ultimo: UltimoEnvio, s1: number, s2: number): { candidato: Candidato; estrutura: EstruturaEnvio } | null {
  const quebraveis = pool.filter((c) => podeQuebrar(c.texto));
  const disponiveis: EstruturaEnvio[] = ESTRUTURAS.filter((e) => pool.some((c) => c.estrutura === e));
  if (quebraveis.length) disponiveis.push("QUEBRADO");
  if (!disponiveis.length) return null;
  const outras = disponiveis.length > 1 && ultimo.estrutura ? disponiveis.filter((e) => e !== ultimo.estrutura) : disponiveis;
  const base = outras.length ? outras : disponiveis;
  const x = Number.isFinite(s1) ? s1 : 0;
  const estrutura = base[Math.min(base.length - 1, Math.max(0, Math.floor(x * base.length)))]!;
  const grupo = estrutura === "QUEBRADO" ? quebraveis : pool.filter((c) => c.estrutura === estrutura);
  const candidato = escolherSemRepetir(grupo, ultimo.indice, s2);
  return candidato ? { candidato, estrutura } : null;
}
