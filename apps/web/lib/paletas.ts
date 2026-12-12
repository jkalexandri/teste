// Cores da plataforma (decisão #395). O "id" vai para o atributo data-paleta do <html>; as cores de cada tema ficam em globals.css.
// O verde é o padrão histórico e não precisa de regra no CSS (são as cores base).
export const PALETAS = [
  { id: "verde", nome: "Verde", descricao: "Padrão atual", cores: ["#0e9f5a", "#087a44", "#dff6e9"] },
  { id: "azul", nome: "Azul marinho + Prata", descricao: "Sério e sóbrio", cores: ["#1e3a5f", "#14263f", "#e3eaf3"] },
  { id: "roxo", nome: "Roxo", descricao: "Moderno", cores: ["#6d4bd8", "#5434b5", "#ece6fb"] },
  { id: "laranja", nome: "Laranja", descricao: "Energia e vendas", cores: ["#c85a06", "#9a4300", "#fdebd8"] },
  { id: "turquesa", nome: "Turquesa", descricao: "Combina com o login", cores: ["#0a8a94", "#066a72", "#daf4f6"] },
  { id: "vinho", nome: "Vinho", descricao: "Elegante", cores: ["#a3263f", "#7c1a2e", "#f8e1e6"] },
  { id: "grafite", nome: "Grafite", descricao: "Neutro e discreto", cores: ["#3b4752", "#252e36", "#e6eaed"] },
  { id: "rosa", nome: "Rosa", descricao: "Leve e acolhedor", cores: ["#c2185b", "#940f44", "#fce4ee"] },
] as const;

export type IdPaleta = (typeof PALETAS)[number]["id"];
export const IDS_PALETA: string[] = PALETAS.map((p) => p.id);
export const PALETA_PADRAO_INICIAL: IdPaleta = "verde";

/** Aceita só ids conhecidos (o que vier do banco ou da tela é conferido antes de virar atributo no HTML) */
export function paletaValida(v: unknown): v is IdPaleta {
  return typeof v === "string" && IDS_PALETA.includes(v);
}

/** Cor que vale para a pessoa: a dela, se escolheu uma; senão a padrão da plataforma */
export function paletaEfetiva(minha: string | null | undefined, padrao: string | null | undefined): IdPaleta {
  if (paletaValida(minha)) return minha;
  return paletaValida(padrao) ? padrao : PALETA_PADRAO_INICIAL;
}

/** Variações da tela de login (decisão #395): vale para todos os usuários */
export const LOGIN_VARIACOES = [{ id: "verde", nome: "Verde" }, { id: "azul", nome: "Azul" }] as const;
export type VariacaoLogin = "verde" | "azul";
export const variacaoLoginValida = (v: unknown): v is VariacaoLogin => v === "verde" || v === "azul";
