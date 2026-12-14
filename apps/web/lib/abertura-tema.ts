// Cores da tela de abertura do app (ícone FP animado + nome), acompanhando o modelo de login escolhido em Aparência.
// O login grava o modelo no aparelho (localStorage) e a abertura lê; sem nada gravado usa o verde de sempre.
import type { VariacaoLogin } from "@/lib/paletas";

export const CHAVE_LOGIN_VARIACAO = "fp-login-variacao";

export type TemaAbertura = {
  fundoDe: string; fundoAte: string;     // fundo da tela de abertura (degradê radial)
  icone1: string; icone2: string;        // fundo do quadrado do ícone
  letraDe: string; letraAte: string;     // degradê do "FP"
  trilha: string; luz1: string; luz2: string; // circuitos e as duas luzes que correm
  nome: string | null;                   // cor lisa do nome (null = degradê neon do login)
  ponto: string;                         // ponto depois de "FilaPro Leads"
  filtro?: string;                       // o login Azul é o verde com este filtro de cor
};

export const TEMAS_ABERTURA: Record<VariacaoLogin, TemaAbertura> = {
  verde: { fundoDe: "#0d2a26", fundoAte: "#050d18", icone1: "#0d2a26", icone2: "#050d18", letraDe: "#25D366", letraAte: "#2dd4ff", trilha: "#25D366", luz1: "#7dffb5", luz2: "#a8f0ff", nome: null, ponto: "#25D366" },
  // Igual ao login Azul: mesma paleta do verde com o mesmo filtro de cor
  azul: { fundoDe: "#0d2a26", fundoAte: "#050d18", icone1: "#0d2a26", icone2: "#050d18", letraDe: "#25D366", letraAte: "#2dd4ff", trilha: "#25D366", luz1: "#7dffb5", luz2: "#a8f0ff", nome: null, ponto: "#25D366", filtro: "hue-rotate(38deg) saturate(1.25)" },
  "fila-escura": { fundoDe: "#10193a", fundoAte: "#0a1124", icone1: "#1b2750", icone2: "#0d1630", letraDe: "#2dd4ff", letraAte: "#7fe7ff", trilha: "#2dd4ff", luz1: "#7fe7ff", luz2: "#ffffff", nome: "#eef2ff", ponto: "#2dd4ff" },
  "fila-verde": { fundoDe: "#ffffff", fundoAte: "#f2f7f3", icone1: "#12362a", icone2: "#0c2a1f", letraDe: "#13a35a", letraAte: "#3ddc97", trilha: "#13a35a", luz1: "#7dffb5", luz2: "#d8ffe9", nome: "#0c2a1f", ponto: "#13a35a" },
};

export function guardarVariacaoLogin(v: VariacaoLogin) {
  try { localStorage.setItem(CHAVE_LOGIN_VARIACAO, v); } catch { /* sem armazenamento */ }
}

export function lerTemaAbertura(): TemaAbertura {
  try {
    const v = localStorage.getItem(CHAVE_LOGIN_VARIACAO);
    if (v && v in TEMAS_ABERTURA) return TEMAS_ABERTURA[v as VariacaoLogin];
  } catch { /* sem armazenamento */ }
  return TEMAS_ABERTURA.verde;
}
