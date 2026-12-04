// Estilo de conversa (decisão #271): como a IA do Conversas IA deve soar. Só orienta o JEITO de falar;
// os fatos (preço, prazo, condições) e as regras de segurança continuam vindo da ficha, dos materiais e do script.

export const TAMANHOS_ESTILO = ["CURTA", "NORMAL"] as const;
export type TamanhoEstilo = (typeof TAMANHOS_ESTILO)[number];
export const MAX_EXEMPLOS_ESTILO = 4000;
export const MAX_PROIBIDAS_ESTILO = 1500;
export const MAX_FRASES_PROIBIDAS = 30;

export type EstiloConversa = { exemplos: string; proibidas: string; tamanho: TamanhoEstilo };

export const lerTamanhoEstilo = (v: unknown): TamanhoEstilo => (v === "CURTA" ? "CURTA" : "NORMAL");

/** Lista de frases proibidas: uma por linha, sem vazias nem repetidas. */
export function listarProibidas(texto: string): string[] {
  const vistas = new Set<string>();
  const r: string[] = [];
  for (const l of String(texto ?? "").split("\n")) {
    const f = l.replace(/^[-•*\s]+/, "").trim().slice(0, 120);
    if (f.length < 2 || vistas.has(f.toLowerCase())) continue;
    vistas.add(f.toLowerCase());
    r.push(f);
    if (r.length >= MAX_FRASES_PROIBIDAS) break;
  }
  return r;
}

const normalizar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ");

/** Frases proibidas que aparecem no texto (ignora maiúsculas, acentos e espaços repetidos). */
export function proibidasUsadas(texto: string, proibidas: string): string[] {
  const t = normalizar(texto);
  return listarProibidas(proibidas).filter((f) => t.includes(normalizar(f)));
}

/** Há alguma coisa para orientar a IA? */
export const estiloVazio = (e?: EstiloConversa | null) => !e || (!e.exemplos.trim() && !listarProibidas(e.proibidas).length && e.tamanho !== "CURTA");

/** Bloco que vai no contexto da IA. Vazio quando o dono não configurou nada. */
export function blocoEstilo(e?: EstiloConversa | null): string {
  if (estiloVazio(e)) return "";
  const x = e!;
  const partes = ["Estilo de conversa da empresa (vale só para o JEITO de falar; não muda os fatos, os preços nem as regras de segurança):"];
  partes.push(x.tamanho === "CURTA"
    ? "- Respostas CURTAS: no máximo 2 frases curtas por mensagem, uma ideia só, sem listas nem textão."
    : "- Respostas naturais e objetivas, de 1 a 3 frases curtas, uma pergunta por vez.");
  partes.push("- Escreva como uma pessoa no WhatsApp: fale direto, varie a forma de começar cada resposta, não repita a mesma saudação nem o mesmo fecho, e não use frases de atendimento automático.");
  const proibidas = listarProibidas(x.proibidas);
  if (proibidas.length) partes.push(`- NUNCA use estas frases (nem parecidas):\n${proibidas.map((f) => `  • ${f}`).join("\n")}`);
  if (x.exemplos.trim()) partes.push(`Exemplos de conversas que deram certo (IMITE o tom, o ritmo e o tamanho das mensagens, mas NÃO copie fatos, preços nem nomes deles):\n${x.exemplos.trim().slice(0, MAX_EXEMPLOS_ESTILO)}`);
  return partes.join("\n");
}
