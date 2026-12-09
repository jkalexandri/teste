// Leitura de leads a partir de texto colado e de arquivos .xlsx / .csv (decisões #53 e #61).
// Funções puras (sem banco) para poderem ser testadas.
import { classificarTelefone, normalizarTelefone, type ClasseTelefone } from "./telefone";

export type LinhaLead = { nome: string; telefone: string };
export type ResultadoLeitura = {
  linhas: LinhaLead[]; // telefone já normalizado (válidos)
  invalidos: { linha: number; nome: string; telefone: string }[];
  temCabecalho: boolean;
  colunaNome: number | null; // índice (0 = primeira coluna); null = sem coluna de nome
  colunaTelefone: number | null;
};

const CABECALHO_NOME = /^(nome|nome completo|cliente|contato|lead|name)$/i;
const CABECALHO_TELEFONE = /^(telefone|telefones|tel|fone|celular|cel|whatsapp|whats|zap|numero|número|phone|mobile)$/i;

const limpar = (v: unknown) => (v == null ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : String(v)).trim();
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
const temLetras = (s: string) => /[a-zA-ZÀ-ÿ]{2,}/.test(s);

/**
 * Descobre as colunas de nome e telefone.
 * Com cabeçalho: pelo título, em qualquer posição.
 * Sem cabeçalho: telefone = coluna com mais números válidos; nome = coluna com mais textos.
 */
export function detectarColunas(tabela: unknown[][]) {
  const linhas = tabela.map((l) => l.map(limpar));
  const largura = Math.max(0, ...linhas.map((l) => l.length));
  const primeira = linhas[0] ?? [];

  // 1) Cabeçalho reconhecido pelo título
  const tituloTel = primeira.findIndex((c) => CABECALHO_TELEFONE.test(semAcento(c)));
  if (tituloTel >= 0) {
    const tituloNome = primeira.findIndex((c, i) => i !== tituloTel && CABECALHO_NOME.test(semAcento(c)));
    return { temCabecalho: true, colunaTelefone: tituloTel, colunaNome: tituloNome >= 0 ? tituloNome : null };
  }

  // 2) Sem cabeçalho reconhecível: analisa o conteúdo das primeiras 200 linhas
  const amostra = linhas.slice(0, 200);
  const telefones = Array.from({ length: largura }, (_, c) => amostra.filter((l) => normalizarTelefone(l[c])).length);
  const melhorTel = telefones.indexOf(Math.max(0, ...telefones));
  if (largura === 0 || telefones[melhorTel] === 0) return { temCabecalho: false, colunaTelefone: null, colunaNome: null };

  const textos = Array.from({ length: largura }, (_, c) => (c === melhorTel ? -1 : amostra.filter((l) => temLetras(l[c] ?? "") && !normalizarTelefone(l[c])).length));
  const melhorNome = textos.indexOf(Math.max(...textos));
  const colunaNome = melhorNome >= 0 && textos[melhorNome]! > 0 ? melhorNome : null;

  // A 1ª linha é cabeçalho (com títulos desconhecidos) quando não tem telefone válido na coluna do telefone
  const temCabecalho = !normalizarTelefone(primeira[melhorTel]) && primeira.some((c) => temLetras(c));
  return { temCabecalho, colunaTelefone: melhorTel, colunaNome };
}

/** Converte a tabela (linhas x colunas) em leads válidos + lista de inválidos. */
export function lerTabela(tabela: unknown[][]): ResultadoLeitura {
  const { temCabecalho, colunaNome, colunaTelefone } = detectarColunas(tabela);
  const res: ResultadoLeitura = { linhas: [], invalidos: [], temCabecalho, colunaNome, colunaTelefone };
  if (colunaTelefone == null) {
    tabela.forEach((l, i) => {
      const cel = l.map(limpar).filter(Boolean);
      if (cel.length) res.invalidos.push({ linha: i + 1, nome: cel[0] ?? "", telefone: cel.slice(1).join(" ") });
    });
    return res;
  }
  tabela.forEach((l, i) => {
    if (temCabecalho && i === 0) return;
    const cel = l.map(limpar);
    if (!cel.some(Boolean)) return; // linha vazia
    const nome = colunaNome == null ? "" : (cel[colunaNome] ?? "").slice(0, 80);
    const original = cel[colunaTelefone] ?? "";
    const telefone = normalizarTelefone(original);
    if (telefone) res.linhas.push({ nome, telefone });
    else res.invalidos.push({ linha: i + 1, nome, telefone: original });
  });
  return res;
}

/**
 * Texto colado: um por linha, "Nome; telefone" (também aceita tab ou vírgula).
 * Cada linha é lida sozinha: só o telefone = nome em branco; "telefone; nome" também é entendido.
 */
export function lerTextoColado(texto: string): ResultadoLeitura {
  const res: ResultadoLeitura = { linhas: [], invalidos: [], temCabecalho: false, colunaNome: 0, colunaTelefone: 1 };
  texto.split(/\r?\n/).forEach((bruta, i) => {
    const l = bruta.trim();
    if (!l) return;
    const cel = (l.includes(";") ? l.split(";") : l.includes("\t") ? l.split("\t") : separarVirgula(l)).map((c) => c.trim());
    let nome = "", original = "";
    if (cel.length === 1) original = cel[0]!;
    else if (!normalizarTelefone(cel[1]) && normalizarTelefone(cel[0])) [original, nome] = [cel[0]!, cel[1]!];
    else [nome, original] = [cel[0]!, cel.slice(1).join(" ")];
    const telefone = normalizarTelefone(original);
    if (telefone) res.linhas.push({ nome: nome.slice(0, 80), telefone });
    else res.invalidos.push({ linha: i + 1, nome, telefone: original });
  });
  return res;
}

/** "Maria, 11 98765-4321" → ["Maria", "11 98765-4321"]; telefone com vírgula fica junto. */
function separarVirgula(l: string) {
  const i = l.indexOf(",");
  return i > 0 ? [l.slice(0, i), l.slice(i + 1)] : [l];
}

/**
 * Lê os bytes de um CSV/TXT sem estragar os acentos (Módulo 5, M3). O Excel do Windows salva em Windows-1252 (e às vezes em UTF-16):
 * tenta UTF-8 e, se houver bytes inválidos, usa Windows-1252. Arquivo com marca UTF-16 (BOM) é lido como UTF-16.
 */
export function decodificarTexto(bytes: Uint8Array): string {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { return new TextDecoder("windows-1252").decode(bytes); }
}

/** CSV: detecta o separador (; , ou tab) e respeita aspas. */
export function lerCsv(conteudo: string): unknown[][] {
  const texto = conteudo.replace(/^﻿/, ""); // remove BOM do Excel
  const primeira = texto.split(/\r?\n/, 1)[0] ?? "";
  const sep = [";", "\t", ","].map((s) => [s, primeira.split(s).length] as const).sort((a, b) => b[1] - a[1])[0]![0];
  const linhas: string[][] = [];
  let campo = "", linha: string[] = [], aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i]!;
    if (aspas) {
      if (ch === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (ch === '"') aspas = false;
      else campo += ch;
    } else if (ch === '"') aspas = true;
    else if (ch === sep) { linha.push(campo); campo = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && texto[i + 1] === "\n") i++;
      linha.push(campo); linhas.push(linha); linha = []; campo = "";
    } else campo += ch;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas;
}

// ===================== Leitura inteligente de planilha (decisão #369) =====================

export type MotivoDescarte = "Sem telefone" | "Sem DDD" | "Fixo (não é WhatsApp)" | "Telefone inválido";
export type ResultadoInteligente = {
  linhas: LinhaLead[]; // telefones válidos (só dígitos com 55), prontos para o teste no WhatsApp
  origem: number[]; // nº da linha da planilha de cada item de `linhas` (mesma ordem)
  descartados: { linha: number; nome: string; telefone: string; motivo: MotivoDescarte }[];
  temCabecalho: boolean;
  contagem: { linhasLidas: number; semNome: number; comVariosTelefones: number; semTelefone: number; semDdd: number; fixos: number; invalidos: number; /** números que entraram com o DDD informado pelo usuário */ dddAplicado: number };
};

const PALAVRAS_DE_OUTRO_DADO = /(^|[^\p{L}])(cpf|cnpj|rua|avenida|av|cep|data|email|e-mail|telefone|celular|valor|total)($|[^\p{L}])/iu;
const CELULA_DE_TELEFONE = /^[+(\d][\d\s().+-]*$/;
/** CEP (12345-678), CPF formatado (123.456.789-09) e datas não são telefone. */
const parecemOutroDado = (c: string) => /^\d{5}-\d{3}$/.test(c) || /^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(c) || /^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}$/.test(c);

/** Nome de verdade: só letras, sem e-mail, valor, CPF, rua, data… (palavra inteira, para não perder "Datagro" ou "Arthur"). */
function pareceNome(c: string) {
  if (c.length < 2 || c.length > 80) return false;
  if (/\d/.test(c) || /[@$]/.test(c) || /\.(com|br|net|org)\b/i.test(c)) return false;
  if (PALAVRAS_DE_OUTRO_DADO.test(c)) return false;
  return /\p{L}{2,}/u.test(c);
}

/** Separa uma célula com vários telefones ("11 98765-4321 / 11 97654-3210"); devolve [] se não for célula de telefone. */
function telefonesDaCelula(c: string): string[] {
  if (parecemOutroDado(c)) return [];
  const partes = c.split(/\s*[/;|,]\s*|\s+e\s+|\s*\n\s*/).map((p) => p.trim()).filter(Boolean);
  if (!partes.length) return [];
  const bom = partes.every((p) => {
    if (!CELULA_DE_TELEFONE.test(p) || parecemOutroDado(p)) return false;
    const n = p.replace(/\D/g, "").length;
    return n >= 8 && n <= (/^(\+|00)/.test(p) ? 15 : 13);
  });
  return bom ? partes : [];
}

/**
 * Lê a planilha célula por célula, da esquerda para a direita, sem depender da coluna (decisão #369):
 *  - telefone: célula só de números (aceita ( ) - . espaço + 55), 8 a 13 dígitos; nome: célula só de letras
 *  - 1 nome e 2 telefones = 2 contatos ("Jackson" e "Jackson - Tel 2"; no disparo sai só o nome)
 *  - mesma quantidade de nomes e telefones = pareia na ordem; quantidade diferente = usa só o 1º nome
 *  - telefone sem nome fica com o nome em branco; nome sem telefone vai para "Sem telefone"; linha vazia some
 *  - fixo e inválido não entram; sem DDD só entra se o usuário informar um DDD (`dddPadrao`, vale para todos). Tudo o que fica de fora aparece no resumo
 */
export function lerTabelaInteligente(tabela: unknown[][], dddPadrao?: string): ResultadoInteligente {
  const res: ResultadoInteligente = { linhas: [], origem: [], descartados: [], temCabecalho: false, contagem: { linhasLidas: 0, semNome: 0, comVariosTelefones: 0, semTelefone: 0, semDdd: 0, fixos: 0, invalidos: 0, dddAplicado: 0 } };
  const linhas = tabela.map((l) => l.map(limpar));
  const temFone = (l: string[]) => l.some((c) => telefonesDaCelula(c).length > 0);
  // A 1ª linha é cabeçalho quando não tem telefone e as linhas seguintes têm
  res.temCabecalho = !!linhas[0]?.some(Boolean) && !temFone(linhas[0]!) && linhas.slice(1, 21).some(temFone);
  // Com cabeçalho, a coluna "Nome" (ou Cliente/Contato) manda: evita pegar cidade, estado ou empresa como nome
  const colNome = res.temCabecalho ? linhas[0]!.findIndex((c) => /^(nome|name|cliente|contato|nome completo|nome do (lead|cliente|contato))$/i.test(semAcento(c).trim())) : -1;
  const vistos = new Set<string>();
  linhas.forEach((cel, i) => {
    if (res.temCabecalho && i === 0) return;
    if (!cel.some(Boolean)) return; // linha vazia
    const numero = i + 1;
    const nomes: string[] = [];
    const fones: { original: string; classe: ClasseTelefone }[] = [];
    cel.forEach((c, k) => {
      if (!c) return;
      const partes = telefonesDaCelula(c);
      if (partes.length) for (const p of partes) fones.push({ original: p, classe: classificarTelefone(p, dddPadrao) });
      else if (pareceNome(c) && (colNome < 0 || k === colNome)) nomes.push(c);
    });
    if (!nomes.length && !fones.length) return; // só lixo (valores, datas…)
    res.contagem.linhasLidas++;
    if (!fones.length) { // nome sem telefone
      res.contagem.semTelefone++;
      res.descartados.push({ linha: numero, nome: nomes[0] ?? "", telefone: "", motivo: "Sem telefone" });
      return;
    }
    // Quem é o dono de cada telefone: mesma quantidade = na ordem; senão, o 1º nome
    const naOrdem = nomes.length > 1 && nomes.length === fones.length;
    const base = nomes[0] ?? "";
    let n = 0; // posição entre os telefones que entram (para o "- Tel 2")
    fones.forEach((f, k) => {
      const dono = naOrdem ? nomes[k]! : base;
      if (f.classe.tipo !== "ok") {
        const motivo: MotivoDescarte = f.classe.tipo === "fixo" ? "Fixo (não é WhatsApp)" : f.classe.tipo === "sem_ddd" ? "Sem DDD" : "Telefone inválido";
        if (f.classe.tipo === "fixo") res.contagem.fixos++; else if (f.classe.tipo === "sem_ddd") res.contagem.semDdd++; else res.contagem.invalidos++;
        res.descartados.push({ linha: numero, nome: dono, telefone: f.original, motivo });
        return;
      }
      if (vistos.has(f.classe.digitos)) return; // o mesmo número repetido na planilha entra uma vez só
      vistos.add(f.classe.digitos);
      n++;
      if (f.classe.dddAssumido) res.contagem.dddAplicado++;
      const nome = naOrdem || n === 1 || !dono ? dono : `${dono} - Tel ${n}`;
      if (!nome) res.contagem.semNome++;
      res.linhas.push({ nome, telefone: f.classe.digitos });
      res.origem.push(numero);
    });
    if (n > 1) res.contagem.comVariosTelefones++;
  });
  return res;
}
