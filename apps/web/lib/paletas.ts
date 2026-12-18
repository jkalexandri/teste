// Cores da plataforma (decisão #395). O "id" vai para o atributo data-paleta do <html>; as cores de cada tema ficam em globals.css.
// O "classico" é o visual de antes (menu branco, destaque verde) e usa as cores base do CSS; as demais pintam o menu lateral inteiro.
export const PALETAS = [
  { id: "azulescuro", nome: "Azul escuro", descricao: "Profundo e elegante", cores: ["#0b1b3a", "#5b8def", "#e1e8f5"] },
  { id: "azulbranco", nome: "Azul escuro + branco", descricao: "Menu escuro, fundo branco", cores: ["#0b1b3a", "#ffffff", "#e1e8f5"] },
  { id: "verde", nome: "Verde", descricao: "Menu verde escuro", cores: ["#0b3d2a", "#0e9f5a", "#dff6e9"] },
  { id: "azul", nome: "Azul marinho + Prata", descricao: "Sério e sóbrio", cores: ["#15325a", "#aab4c0", "#e3eaf3"] },
  { id: "roxo", nome: "Roxo", descricao: "Moderno", cores: ["#2e1f6b", "#6d4bd8", "#ece6fb"] },
  { id: "laranja", nome: "Laranja", descricao: "Energia e vendas", cores: ["#6b2f05", "#c85a06", "#fdebd8"] },
  { id: "turquesa", nome: "Turquesa", descricao: "Combina com o login", cores: ["#05464c", "#0a8a94", "#daf4f6"] },
  { id: "vinho", nome: "Vinho", descricao: "Elegante", cores: ["#5a1424", "#a3263f", "#f8e1e6"] },
  { id: "grafite", nome: "Grafite", descricao: "Neutro e discreto", cores: ["#1f272e", "#3b4752", "#e6eaed"] },
  { id: "rosa", nome: "Rosa", descricao: "Leve e acolhedor", cores: ["#6e1f45", "#d6407f", "#fbe0ec"] },
  { id: "classico", nome: "Clássico", descricao: "Como era antes: menu branco", cores: ["#ffffff", "#0e9f5a", "#dff6e9"] },
] as const;

export type IdPaleta = (typeof PALETAS)[number]["id"];
export const IDS_PALETA: string[] = PALETAS.map((p) => p.id);
export const PALETA_PADRAO_INICIAL: IdPaleta = "azulescuro";

/** Aceita só ids conhecidos (o que vier do banco ou da tela é conferido antes de virar atributo no HTML) */
export function paletaValida(v: unknown): v is IdPaleta {
  return typeof v === "string" && IDS_PALETA.includes(v);
}

/** Cor que vale para a pessoa: a dela, se escolheu uma; senão a padrão da plataforma */
export function paletaEfetiva(minha: string | null | undefined, padrao: string | null | undefined): IdPaleta {
  if (paletaValida(minha)) return minha;
  return paletaValida(padrao) ? padrao : PALETA_PADRAO_INICIAL;
}

/** Variações da tela de login (decisão #395): vale para todos os usuários.
 *  "verde" e "azul" = login de circuitos; "fila-verde" e "fila-escura" = login com a fila de leads lida pela IA (prévia 4). */
export const LOGIN_VARIACOES = [
  { id: "verde", nome: "Verde" },
  { id: "azul", nome: "Azul" },
  { id: "fila-verde", nome: "Fila verde" },
  { id: "fila-escura", nome: "Fila escura" },
] as const;
export type VariacaoLogin = (typeof LOGIN_VARIACOES)[number]["id"];
export const variacaoLoginValida = (v: unknown): v is VariacaoLogin => LOGIN_VARIACOES.some((x) => x.id === v);
