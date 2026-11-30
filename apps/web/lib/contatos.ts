// Importar dos contatos do celular (decisão #206): lê contatos do seletor do Android ou de um arquivo .vcf e filtra enquanto se digita.
import { normalizarTelefone } from "@/lib/telefone";

export type Contato = {
  id: string;
  nome: string;
  /** Como veio na agenda */
  telefone: string;
  /** Só dígitos com código do país, ou "" se o número não é válido */
  digitos: string;
};

/** Minúsculas e sem acento, para a busca achar "joao" em "João". */
export const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Nome sem ";" nem quebras de linha (o formato colado é "Nome; telefone"). */
export const nomeLimpo = (n: string) => n.replace(/[;\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);

/** Monta a lista a partir de pares nome/telefone; um contato com 2 números vira 2 linhas; números repetidos entram uma vez só. */
export function montarContatos(brutos: { nome: string; telefones: string[] }[]): { contatos: Contato[]; repetidos: number } {
  const vistos = new Set<string>();
  const contatos: Contato[] = [];
  let repetidos = 0;
  for (const b of brutos) {
    const nome = nomeLimpo(b.nome);
    for (const tel of b.telefones) {
      const t = String(tel ?? "").trim();
      if (!t) continue;
      const digitos = normalizarTelefone(t);
      const chave = digitos || `invalido:${t}`;
      if (vistos.has(chave)) { repetidos++; continue; }
      vistos.add(chave);
      contatos.push({ id: String(contatos.length), nome, telefone: t, digitos });
    }
  }
  contatos.sort((a, b) => semAcento(a.nome || "~").localeCompare(semAcento(b.nome || "~")));
  return { contatos, repetidos };
}

/** Resultado do seletor de contatos do Android: [{ name: string[], tel: string[] }]. */
export function deSeletor(itens: { name?: string[]; tel?: string[] }[]) {
  return montarContatos(itens.map((i) => ({ nome: (i.name ?? [])[0] ?? "", telefones: i.tel ?? [] })));
}

function decodificarQP(v: string) {
  try {
    const bytes: number[] = [];
    const s = v.replace(/=\r?\n/g, "");
    for (let i = 0; i < s.length; i++) {
      if (s[i] === "=" && /^[0-9A-Fa-f]{2}$/.test(s.slice(i + 1, i + 3))) { bytes.push(parseInt(s.slice(i + 1, i + 3), 16)); i += 2; }
      else bytes.push(...new TextEncoder().encode(s[i]!));
    }
    return new TextDecoder("utf-8").decode(new Uint8Array(bytes));
  } catch { return v; }
}

/** Lê um arquivo de contatos .vcf (vCard 2.1, 3.0 ou 4.0). */
export function lerVcf(texto: string) {
  // Junta as linhas dobradas (começam com espaço/tab) e as quebras de "quoted-printable" (terminam em "=")
  const bruto = texto.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\n[ \t]/g, "");
  const linhas: string[] = [];
  for (const l of bruto.split("\n")) {
    const ant = linhas[linhas.length - 1];
    if (ant !== undefined && /ENCODING=QUOTED-PRINTABLE/i.test(ant) && ant.endsWith("=")) linhas[linhas.length - 1] = ant.slice(0, -1) + l;
    else linhas.push(l);
  }
  const brutos: { nome: string; telefones: string[] }[] = [];
  let atual: { fn: string; n: string; telefones: string[] } | null = null;
  for (const l of linhas) {
    const up = l.toUpperCase();
    if (up.startsWith("BEGIN:VCARD")) { atual = { fn: "", n: "", telefones: [] }; continue; }
    if (up.startsWith("END:VCARD")) {
      if (atual) {
        const [familia = "", dado = ""] = atual.n.split(";");
        brutos.push({ nome: atual.fn || `${dado} ${familia}`.trim(), telefones: atual.telefones });
      }
      atual = null; continue;
    }
    if (!atual) continue;
    const i = l.indexOf(":");
    if (i < 0) continue;
    const chave = l.slice(0, i).replace(/^item\d+\./i, "").toUpperCase();
    let valor = l.slice(i + 1).trim();
    if (/ENCODING=QUOTED-PRINTABLE/i.test(chave)) valor = decodificarQP(valor);
    const campo = chave.split(";")[0];
    if (campo === "FN") atual.fn = valor;
    else if (campo === "N") atual.n = valor;
    else if (campo === "TEL") atual.telefones.push(valor.replace(/^tel:/i, ""));
  }
  return montarContatos(brutos);
}

/** Filtra enquanto digita: o texto vale para o nome (sem acento, em qualquer parte) e para o número (só dígitos). Vazio = todos. */
export function filtrarContatos(contatos: Contato[], busca: string) {
  const q = semAcento(busca);
  if (!q) return contatos;
  const qDig = q.replace(/\D/g, "");
  return contatos.filter((c) => semAcento(c.nome).includes(q) || (qDig.length >= 2 && (c.digitos.includes(qDig) || c.telefone.replace(/\D/g, "").includes(qDig))));
}

/** Linhas no formato "Nome; telefone" para o salvamento dos leads colados. */
export function linhasParaSalvar(contatos: Contato[]) {
  return contatos.filter((c) => c.digitos).map((c) => `${c.nome}; ${c.digitos.startsWith("55") ? "+" + c.digitos : "+" + c.digitos}`);
}
