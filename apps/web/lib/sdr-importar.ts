// Importação de leads do SDR (decisão #261): planilha CSV/XLSX com Nome, Telefone, Produto de Origem,
// Data de Entrada e Motivo de Não Fechamento. Funções puras (sem banco), para poderem ser testadas.
import { normalizarTelefone } from "./telefone";
import { detectarColunas } from "./planilha";

export type LeadSdrLido = { nome: string; telefone: string; produtoOrigem: string; dataEntrada: Date | null; motivoNaoFechamento: string };
export type ErroLeadSdr = { linha: number; nome: string; telefone: string; motivo: string };
export type LeituraSdr = { leads: LeadSdrLido[]; erros: ErroLeadSdr[] };

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const CAB = {
  nome: /^(nome|nome completo|cliente|contato|lead|name)$/,
  telefone: /^(telefone|telefones|tel|fone|celular|cel|whatsapp|whats|zap|numero|phone|mobile)$/,
  produto: /^(produto|produto de origem|produto origem|origem|interesse|empreendimento)$/,
  data: /^(data|data de entrada|data entrada|entrada|data do lead|data de cadastro|cadastro)$/,
  motivo: /^(motivo|motivo de nao fechamento|motivo nao fechamento|motivo de nao fechar|motivo do nao fechamento|objecao)$/,
};
const texto = (v: unknown) => (v == null ? "" : v instanceof Date ? v.toISOString() : String(v)).trim();

/** Aceita Date, "dd/mm/aaaa" ou "aaaa-mm-dd". Devolve null se não entender (a data é opcional). */
export function lerData(v: unknown): Date | null {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  const t = texto(v);
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(t);
  let d: Date;
  if (m) d = new Date(Date.UTC(+m[3]!, +m[2]! - 1, +m[1]!));
  else if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t))) d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!));
  else return null;
  const ano = d.getUTCFullYear();
  return isNaN(d.getTime()) || ano < 2000 || ano > 2100 ? null : d;
}

/**
 * Lê a tabela. Com cabeçalho: acha as 5 colunas pelo título. Sem cabeçalho: usa a detecção de nome/telefone
 * já existente (as demais colunas ficam vazias). Telefone inválido ou repetido na planilha vai para `erros`.
 */
export function lerLeadsSdr(tabela: unknown[][]): LeituraSdr {
  const res: LeituraSdr = { leads: [], erros: [] };
  const titulos = (tabela[0] ?? []).map((c) => semAcento(texto(c)));
  const achar = (re: RegExp) => titulos.findIndex((t) => re.test(t));
  let cTel = achar(CAB.telefone), cNome = achar(CAB.nome);
  const cProd = achar(CAB.produto), cData = achar(CAB.data), cMot = achar(CAB.motivo);
  let cabecalho = cTel >= 0;
  if (!cabecalho) {
    const d = detectarColunas(tabela);
    if (d.colunaTelefone == null) {
      tabela.forEach((l, i) => { const c = l.map(texto).filter(Boolean); if (c.length) res.erros.push({ linha: i + 1, nome: c[0] ?? "", telefone: c.slice(1).join(" "), motivo: "Não achei a coluna de telefone" }); });
      return res;
    }
    cTel = d.colunaTelefone; cNome = d.colunaNome ?? -1; cabecalho = d.temCabecalho;
  }
  const vistos = new Set<string>();
  tabela.forEach((linha, i) => {
    if (cabecalho && i === 0) return;
    const cel = linha.map((c) => (c instanceof Date ? c : texto(c)));
    if (!cel.some((c) => texto(c))) return;
    const nome = cNome >= 0 ? texto(cel[cNome]).slice(0, 80) : "";
    const original = texto(cel[cTel]);
    const telefone = normalizarTelefone(original);
    if (!telefone) return void res.erros.push({ linha: i + 1, nome, telefone: original, motivo: "Telefone inválido (use DDD + número)" });
    if (vistos.has(telefone)) return void res.erros.push({ linha: i + 1, nome, telefone: original, motivo: "Telefone repetido na planilha" });
    vistos.add(telefone);
    res.leads.push({
      nome: nome || "Cliente", telefone,
      produtoOrigem: cProd >= 0 ? texto(cel[cProd]).slice(0, 120) : "",
      dataEntrada: cData >= 0 ? lerData(cel[cData]) : null,
      motivoNaoFechamento: cMot >= 0 ? texto(cel[cMot]).slice(0, 120) : "",
    });
  });
  return res;
}
