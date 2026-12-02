// Materiais completos para a IA do Conversas IA (decisão #244).
// Antes a IA lia só o RESUMO dos materiais (350 palavras cada) dentro da ficha, e detalhes se perdiam. Agora ela recebe o TEXTO COMPLETO:
//  - se o total cabe no limite, TODOS os materiais vão inteiros no bloco fixo do pedido (fica em cache no provedor Anthropic);
//  - se passa do limite, os menores vão inteiros e, dos grandes, vão só os TRECHOS mais relevantes para a pergunta do lead (busca por palavras).
// Regra pura: não usa banco nem IA, para ser testada e usada no serviço 24/7 e na tela de teste.

/** Quantas letras de material vão inteiras no bloco fixo (cerca de 15 mil "tokens") */
export const LIMITE_MATERIAIS_CHARS = 60_000;
/** Trechos de material grande que vão junto da pergunta (máximo e tamanho) */
export const MAX_TRECHOS = 8;
export const TAM_TRECHO = 1200;
const MAX_CHARS_TRECHOS = 10_000;

export type MaterialTexto = { tipo: string; origem: string; texto: string };
export type MaterialUsado = { origem: string; tipo: string; modo: "completo" | "trechos" | "fora"; letras: number };

const PARADAS = new Set(("que para com uma por mais como qual quais tem voce voces sobre esse essa isso nao sim dos das nos nas uns mas foi ser ter " +
  "quero queria gostaria saber favor oi ola bom dia tarde noite tudo bem ate onde quando muito pouco ainda tambem seu sua seus suas meu minha").split(" "));

/** Sem acento, minúsculo, só letras e números */
const limpar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** Radicais das palavras ("preços" e "preço" viram "preco"): cortam em 5 letras */
export function radicais(texto: string): string[] {
  return limpar(texto).split(/[^a-z0-9]+/).filter((p) => p.length >= 3 && !PARADAS.has(p)).map((p) => (p.length > 5 ? p.slice(0, 5) : p));
}

/** Divide em trechos de cerca de `tam` letras, quebrando em parágrafos ou frases */
export function dividirEmTrechos(texto: string, tam = TAM_TRECHO): string[] {
  const partes = texto.split(/\n+|(?<=[.!?])\s+/).map((p) => p.trim()).filter(Boolean);
  const trechos: string[] = [];
  let atual = "";
  for (const p of partes) {
    if (atual && atual.length + p.length + 1 > tam) { trechos.push(atual); atual = ""; }
    // Parte maior que o trecho: corta em pedaços
    if (p.length > tam) { for (let i = 0; i < p.length; i += tam) trechos.push(p.slice(i, i + tam)); continue; }
    atual = atual ? `${atual}\n${p}` : p;
  }
  if (atual) trechos.push(atual);
  return trechos;
}

const formatar = (m: MaterialTexto, i: number) => `--- Material ${i + 1} (${m.tipo}: ${m.origem}) ---\n${m.texto.trim()}`;

/**
 * Monta o que vai para a IA. `completo` não depende da pergunta (bloco fixo, em cache); `trechos` depende da pergunta (vai junto dela).
 * `consulta`: o que o lead escreveu (últimas mensagens).
 */
export function montarMateriais(materiais: MaterialTexto[], consulta: string, limite = LIMITE_MATERIAIS_CHARS) {
  const fontes = materiais.map((m, i) => ({ ...m, i })).filter((m) => m.texto.trim());
  const total = fontes.reduce((s, m) => s + m.texto.length, 0);
  const usados: MaterialUsado[] = [];
  if (total <= limite) {
    for (const m of fontes) usados.push({ origem: m.origem, tipo: m.tipo, modo: "completo", letras: m.texto.length });
    return { completo: fontes.map((m, k) => formatar(m, k)).join("\n\n"), trechos: "", usados };
  }
  // Passa do limite: os menores entram inteiros enquanto couberem; os grandes ficam para a busca por trechos
  const inteiros = new Set<number>();
  let soma = 0;
  for (const m of [...fontes].sort((a, b) => a.texto.length - b.texto.length)) {
    if (soma + m.texto.length <= limite) { inteiros.add(m.i); soma += m.texto.length; }
  }
  const completos = fontes.filter((m) => inteiros.has(m.i));
  const grandes = fontes.filter((m) => !inteiros.has(m.i));
  const chaves = [...new Set(radicais(consulta))];
  const candidatos = grandes.flatMap((m) => dividirEmTrechos(m.texto).map((t, ordem) => ({ m, t, ordem })));
  // Peso de cada palavra da pergunta: palavra rara nos trechos vale mais
  const conj = candidatos.map((c) => new Set(radicais(c.t)));
  const peso = new Map(chaves.map((k) => [k, Math.log(1 + candidatos.length / (1 + conj.filter((s) => s.has(k)).length))]));
  const pontuados = candidatos.map((c, n) => ({ ...c, pontos: chaves.reduce((s, k) => s + (conj[n]!.has(k) ? peso.get(k)! : 0), 0) })).filter((c) => c.pontos > 0);
  pontuados.sort((a, b) => b.pontos - a.pontos);
  const escolhidos: typeof pontuados = [];
  let letras = 0;
  for (const c of pontuados) {
    if (escolhidos.length >= MAX_TRECHOS || letras + c.t.length > MAX_CHARS_TRECHOS) break;
    escolhidos.push(c); letras += c.t.length;
  }
  escolhidos.sort((a, b) => a.m.i - b.m.i || a.ordem - b.ordem);
  for (const m of completos) usados.push({ origem: m.origem, tipo: m.tipo, modo: "completo", letras: m.texto.length });
  for (const m of grandes) usados.push({ origem: m.origem, tipo: m.tipo, modo: escolhidos.some((c) => c.m.i === m.i) ? "trechos" : "fora", letras: m.texto.length });
  return {
    completo: completos.map((m, k) => formatar(m, k)).join("\n\n"),
    trechos: escolhidos.map((c) => `[${c.m.tipo}: ${c.m.origem}]\n${c.t}`).join("\n\n"),
    usados,
  };
}
