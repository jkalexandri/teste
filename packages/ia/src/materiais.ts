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

// ===================== Materiais POR PRODUTO (decisão #247) =====================
// Cada produto da empresa tem os seus materiais. A IA recebe blocos "PRODUTO: nome" e sabe que tudo dentro de um bloco é sobre aquele produto.
// Mesmas regras de tamanho de antes (até 60 mil letras inteiras no total), agora com PRIORIDADE: o produto do lead (da última campanha enviada) e os
// produtos que o lead citou entram inteiros primeiro; o que sobrar passa pela busca de trechos, que marca de qual produto vem cada trecho.

export type ProdutoTexto = { id: string; nome: string; materiais: MaterialTexto[] };
export type MaterialUsadoPorProduto = MaterialUsado & { produto: string };

/**
 * Produtos citados na pergunta do lead. Só contam as palavras que DISTINGUEM o produto (as que não aparecem no nome de outro produto, como "produto" ou
 * "residencial"): é preciso que pelo menos metade delas esteja no que o lead escreveu, ou que um código do nome (ex.: "VM268") apareça.
 */
export function produtosCitados(nomes: { id: string; nome: string }[], consulta: string): string[] {
  const q = new Set(radicais(consulta));
  const rads = nomes.map((p) => [...new Set(radicais(p.nome))]);
  return nomes.filter((p, i) => {
    const todas = rads[i]!;
    const proprias = todas.filter((k) => !rads.some((outras, j) => j !== i && outras.includes(k)));
    const r = proprias.length ? proprias : todas;
    if (!r.length) return false;
    return r.some((k) => /\d/.test(k) && k.length >= 3 && q.has(k)) || r.filter((k) => q.has(k)).length >= Math.max(1, Math.ceil(r.length / 2));
  }).map((p) => p.id);
}

const blocoDoProduto = (nome: string, materiais: MaterialTexto[]) =>
  `=== PRODUTO: ${nome} ===\n(tudo abaixo, até o próximo PRODUTO, é sobre ${nome})\n` +
  materiais.map((m, k) => `--- Material ${k + 1} (${m.tipo}: ${m.origem}) ---\n${m.texto.trim()}`).join("\n\n");

export function montarMateriaisPorProduto(produtos: ProdutoTexto[], consulta: string, produtoDoLeadId: string | null | (string | null)[] = null, limite = LIMITE_MATERIAIS_CHARS) {
  const itens = produtos.flatMap((p, pi) => p.materiais.map((m, mi) => ({ p, pi, m, mi })).filter((x) => x.m.texto.trim()));
  const total = itens.reduce((s, x) => s + x.m.texto.length, 0);
  const usados: MaterialUsadoPorProduto[] = [];
  const nomes = produtos.map((p) => p.nome);
  const montar = (inteiros: Set<(typeof itens)[number]>) =>
    produtos.map((p) => ({ p, ms: itens.filter((x) => x.p === p && inteiros.has(x)).map((x) => x.m) })).filter((g) => g.ms.length).map((g) => blocoDoProduto(g.p.nome, g.ms)).join("\n\n");
  if (total <= limite) {
    for (const x of itens) usados.push({ produto: x.p.nome, origem: x.m.origem, tipo: x.m.tipo, modo: "completo", letras: x.m.texto.length });
    return { completo: montar(new Set(itens)), trechos: "", usados, nomes };
  }
  // Passa do limite: prioridade ao produto do lead e aos citados; dentro de cada grupo, os menores primeiro
  const prioritarios = new Set<string>([...[produtoDoLeadId].flat().filter((x): x is string => !!x), ...produtosCitados(produtos, consulta)]);
  const ordem = [...itens].sort((a, b) => Number(prioritarios.has(b.p.id)) - Number(prioritarios.has(a.p.id)) || a.m.texto.length - b.m.texto.length);
  const inteiros = new Set<(typeof itens)[number]>();
  let soma = 0;
  for (const x of ordem) if (soma + x.m.texto.length <= limite) { inteiros.add(x); soma += x.m.texto.length; }
  const grandes = itens.filter((x) => !inteiros.has(x));
  const chaves = [...new Set(radicais(consulta))];
  const candidatos = grandes.flatMap((x) => dividirEmTrechos(x.m.texto).map((t, ordemTrecho) => ({ x, t, ordemTrecho })));
  const conj = candidatos.map((c) => new Set(radicais(c.t)));
  const peso = new Map(chaves.map((k) => [k, Math.log(1 + candidatos.length / (1 + conj.filter((s) => s.has(k)).length))]));
  const pontuados = candidatos.map((c, n) => ({ ...c, pontos: chaves.reduce((s, k) => s + (conj[n]!.has(k) ? peso.get(k)! : 0), 0) + (prioritarios.has(c.x.p.id) ? 0.01 : 0) })).filter((c) => c.pontos > 0.01 || (c.pontos > 0 && !prioritarios.size));
  pontuados.sort((a, b) => b.pontos - a.pontos);
  const escolhidos: typeof pontuados = [];
  let letras = 0;
  for (const c of pontuados) {
    if (escolhidos.length >= MAX_TRECHOS || letras + c.t.length > MAX_CHARS_TRECHOS) break;
    escolhidos.push(c); letras += c.t.length;
  }
  escolhidos.sort((a, b) => a.x.pi - b.x.pi || a.x.mi - b.x.mi || a.ordemTrecho - b.ordemTrecho);
  for (const x of itens) usados.push({ produto: x.p.nome, origem: x.m.origem, tipo: x.m.tipo, letras: x.m.texto.length, modo: inteiros.has(x) ? "completo" : escolhidos.some((c) => c.x === x) ? "trechos" : "fora" });
  return {
    completo: montar(inteiros),
    trechos: escolhidos.map((c) => `[PRODUTO ${c.x.p.nome} • ${c.x.m.tipo}: ${c.x.m.origem}]\n${c.t}`).join("\n\n"),
    usados,
    nomes,
  };
}

/**
 * Liga o nome do produto que veio no formulário do anúncio (decisão #248) a um produto cadastrado. Só liga quando há UM produto certo:
 * nome igual (sem acento, sem maiúsculas, espaços repetidos contam um) ou o texto cita as palavras que distinguem um único produto (ex.: "VM268").
 * Nenhum ou mais de um possível = não liga (a IA pergunta ao lead).
 */
export function acharProduto<T extends { id: string; nome: string }>(produtos: T[], textoDoFormulario: string): T | null {
  const igual = (s: string) => limpar(s).replace(/[^a-z0-9]+/g, " ").trim();
  const t = igual(textoDoFormulario);
  if (!t) return null;
  const exatos = produtos.filter((p) => igual(p.nome) === t);
  if (exatos.length === 1) return exatos[0]!;
  if (exatos.length > 1) return null;
  const citados = produtosCitados(produtos, textoDoFormulario);
  return citados.length === 1 ? produtos.find((p) => p.id === citados[0]) ?? null : null;
}
