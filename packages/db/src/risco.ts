// Camada 11 do antibloqueio — Score de Risco + Trava (decisão #240). Regra pura, usada pela tela e pelo servidor.
// O score soma PONTOS de risco de 0 a 100 (não é porcentagem nem probabilidade de bloqueio: não há medição que sustente isso).
// Faixas: 0 a 40 Seguro, 41 a 70 Médio, 71 a 100 Alto. No Alto o botão Enviar fica travado (sem botão de forçar).
import { MODOS, limiteAquecimento, type Modo } from "./envio";
import { minimoVersoes } from "./versoes";

export type NivelRisco = "SEGURO" | "MEDIO" | "ALTO";
export type FatorRisco = { id: string; rotulo: string; pontos: number; max: number; dica: string };
export type EntradaRisco = {
  totalLeads: number;
  /** Textos diferentes (mensagem principal + versões, com a Camada 1 ligada) */
  textos: number;
  modo: Modo;
  descadastro: boolean;
  /** A mensagem usa {nome}? */
  usaNome: boolean;
  /** Números que vão enviar: idade em dias da conexão (null = desconhecida) */
  numeros: { dias: number | null }[];
  /** Imagens que alternam (0 = sem imagem) e se há links com {link} */
  imagens: number;
  links: number;
};

export const LIMITE_SEGURO = 40;
export const LIMITE_MEDIO = 70;
/** Leads acima disto com 1 só imagem ou 1 só link contam risco de repetição */
const LEADS_REPETICAO = 500;

export const nivelDoRisco = (pontos: number): NivelRisco => (pontos > LIMITE_MEDIO ? "ALTO" : pontos > LIMITE_SEGURO ? "MEDIO" : "SEGURO");

/** Capacidade de um dia, em mensagens, somando os números (o limite do modo, ou o do aquecimento se for menor) */
export function capacidadeDoDia(modo: Modo, numeros: { dias: number | null }[]) {
  return numeros.reduce((s, n) => s + Math.min(MODOS[modo].porDia, n.dias === null ? MODOS[modo].porDia : limiteAquecimento(n.dias) ?? Infinity), 0);
}

export function calcularRisco(e: EntradaRisco) {
  const fatores: FatorRisco[] = [];
  const add = (f: FatorRisco) => { if (f.pontos > 0) fatores.push(f); };
  const leads = Math.max(0, e.totalLeads);

  // 1) Poucos textos diferentes para a quantidade de leads (até 30)
  const recomendado = minimoVersoes(leads);
  if (e.textos < recomendado) {
    add({ id: "textos", rotulo: `Poucos textos diferentes (${e.textos} de ${recomendado} recomendados)`, max: 30, pontos: Math.max(1, Math.round(30 * (1 - e.textos / recomendado))), dica: `Crie mais ${recomendado - e.textos} versões na Camada 1.` });
  }
  // 2) Número novo (menos de 7 dias): 15
  if (e.numeros.some((n) => n.dias !== null && n.dias < 7)) add({ id: "numero-novo", rotulo: "Número com menos de 7 dias de conexão", max: 15, pontos: 15, dica: "Use um número mais antigo ou espere o aquecimento (Camada 5)." });
  // 3) Cancelamento desligado: 15
  if (!e.descadastro) add({ id: "sem-cancelamento", rotulo: "Opção de cancelamento desligada", max: 15, pontos: 15, dica: "Ligue o cancelamento (Camada 14): quem não consegue sair bloqueia e denuncia." });
  // 4) Mais leads do que os números aguentam em um dia (até 15)
  const cap = e.numeros.length ? capacidadeDoDia(e.modo, e.numeros) : 0;
  if (cap > 0 && leads > cap) add({ id: "capacidade", rotulo: `${leads.toLocaleString("pt-BR")} leads para ${cap.toLocaleString("pt-BR")} mensagens por dia`, max: 15, pontos: Math.max(1, Math.round(15 * Math.min(1, leads / cap - 1))), dica: "Escolha mais números (Camada 4) ou divida a lista em mais de uma campanha." });
  // 5) Modo mais rápido (Rápido 10, Equilibrado 5)
  if (e.modo === "RAPIDO") add({ id: "modo", rotulo: "Modo Rápido (intervalos curtos)", max: 10, pontos: 10, dica: "Use o modo Conservador (Camada 3)." });
  else if (e.modo === "EQUILIBRADO") add({ id: "modo", rotulo: "Modo Equilibrado", max: 10, pontos: 5, dica: "O modo Conservador é o mais seguro." });
  // 6) Imagem ou link repetidos para muitos leads (5 cada)
  let rep = 0;
  if (leads > LEADS_REPETICAO && e.imagens === 1) rep += 5;
  if (leads > LEADS_REPETICAO && e.links === 1) rep += 5;
  if (rep) add({ id: "repeticao", rotulo: "Mesma imagem ou mesmo link para muitos leads", max: 10, pontos: rep, dica: "Adicione outras imagens ou links na Camada 6." });
  // 7) Sem {nome}: 5
  if (!e.usaNome) add({ id: "sem-nome", rotulo: "Mensagem sem {nome}", max: 5, pontos: 5, dica: "Personalize com {nome} (Camada 7): resposta do lead protege o número." });

  const pontos = Math.min(100, fatores.reduce((s, f) => s + f.pontos, 0));
  return { pontos, nivel: nivelDoRisco(pontos), fatores };
}
