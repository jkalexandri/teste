// Uso do nome do lead pela IA do Conversas IA (decisão #254): 1 vez por dia, sempre ou nunca.
// A IA não sabe a data (as mensagens que ela lê não trazem horário), então QUEM decide é o sistema:
// confere se a IA já falou o nome hoje (horário de Brasília) e, se já falou, nem manda o nome para ela.

export const USO_NOME = ["DIA", "SEMPRE", "NUNCA"] as const;
export type UsoNome = (typeof USO_NOME)[number];
/** Padrão de toda ficha (contas existentes incluídas — decisão #254). */
export const USO_NOME_PADRAO: UsoNome = "DIA";
export const ROTULO_USO_NOME: Record<UsoNome, string> = {
  DIA: "1 vez por dia",
  SEMPRE: "Sempre que fizer sentido",
  NUNCA: "Nunca",
};
export const lerUsoNome = (v: unknown): UsoNome => (USO_NOME as readonly string[]).includes(String(v)) ? (v as UsoNome) : USO_NOME_PADRAO;

/** Início do dia de hoje em Brasília (UTC-3, sem horário de verão). */
export function inicioDoDiaBrasilia(agora = new Date()) {
  const br = new Date(agora.getTime() - 3 * 3600_000);
  return new Date(Date.UTC(br.getUTCFullYear(), br.getUTCMonth(), br.getUTCDate(), 3, 0, 0, 0));
}

const normalizar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Tira o sufixo " - Tel N" que a importação de planilha põe no 2º/3º telefone do mesmo nome (decisão #369): disparo e IA usam só o nome. */
export const nomeSemTel = (nome: string) => nome.replace(/\s*-\s*Tel\s*\d+\s*$/i, "").trim();

/** Primeiro nome do lead ("Maria Souza" → "Maria"); vazio se não tiver nome de verdade. */
export function primeiroNome(nome: string) {
  const n = nomeSemTel(nome).trim().split(/\s+/)[0] ?? "";
  return n.length >= 2 && /[a-zA-ZÀ-ÿ]/.test(n) ? n : "";
}

/** A IA já falou o primeiro nome do lead em alguma destas mensagens (palavra inteira, sem diferenciar acento nem maiúscula)? */
export function jaUsouONome(nome: string, textosDaIAHoje: string[]) {
  const p = primeiroNome(nome);
  if (!p) return false;
  const re = new RegExp(`(^|[^\\p{L}\\p{N}])${normalizar(p).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}\\p{N}])`, "u");
  return textosDaIAHoje.some((t) => re.test(normalizar(t)));
}

/** O que a IA recebe sobre o nome: o nome (ou vazio) e a linha de fato que explica a regra. */
export function decidirNome(o0: { uso: UsoNome; nome: string; textosDaIAHoje: string[] }): { nomeLead: string; aviso: string } {
  const o = { ...o0, nome: nomeSemTel(o0.nome) }; // a IA nunca vê "- Tel 2"
  if (o.uso === "NUNCA") return { nomeLead: "", aviso: "Não use o nome do lead nas respostas." };
  if (o.uso === "SEMPRE") return { nomeLead: o.nome, aviso: "" };
  if (jaUsouONome(o.nome, o.textosDaIAHoje)) return { nomeLead: "", aviso: "Você JÁ usou o nome do lead hoje: não use o nome dele de novo hoje." };
  return { nomeLead: o.nome, aviso: "Você ainda NÃO usou o nome do lead hoje: pode usar o nome dele uma vez nesta resposta." };
}
