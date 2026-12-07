// Tipos e formatação dos planos (usado no navegador e no servidor).
export type PlanoPublico = {
  id: string;
  slug: string;
  nome: string;
  modulo: "INDIVIDUAL" | "EMPRESARIAL";
  /** Aba do popup Planos (decisão #183) */
  categoria: CategoriaPlano;
  usuarios: number | null;
  gratis: boolean;
  personalizado: boolean;
  precoAntigo: number | null; // centavos
  precoAtual: number | null; // centavos
  periodo: string;
  prazoDias: number;
  testeDias: number | null;
  testeDisparos: number | null;
  /** Limite de leads (decisão #58). Vazio = ilimitado. */
  limiteLeads: number | null;
  /** Limites de treinamento da IA (decisão #77). Vazio = ilimitado. */
  limiteMateriais?: number | null;
  limitePaginasMes?: number | null;
  /** Leads de anúncios incluídos (decisão #90) */
  leadsAnuncios?: boolean;
  /** Redes Sociais (decisão #185): recebe e qualifica os leads das redes; falso em permiteDisparos = plano não dispara campanhas */
  redesSociais?: boolean;
  permiteDisparos?: boolean;
  /** WhatsApp extra (Individual — decisões #79 e #80): máximo de números e preço de cada extra (centavos) */
  maxWhatsapps?: number;
  precoWhatsappExtra?: number | null;
  /** Preço por quantidade (decisão #113): desconto (%) do 2º, 3º, 4º e 5º item */
  descontos?: number[];
  /** Desconto (%) por prazo escolhido na compra (decisão #319): 3, 6 e 12 meses */
  descontosPrazo?: number[];
  /** Custo dos IPs do WhatsApp (decisão #320): custo de 1 IP por mês (centavos), números por IP, números por usuário (Business) e se entra no valor do plano */
  custoIp?: number | null;
  numerosPorIp?: number;
  numerosPorUsuario?: number;
  incluirCustoIp?: boolean;
  /** Empresarial: quantos pacotes de usuários a empresa pode escolher */
  maxPacotes?: number;
  /** Plano por quantidade de envio (decisão #102) */
  disparosPorPeriodo?: number | null;
  pacoteDisparos?: number | null;
  precoPacoteDisparos?: number | null;
  selo: string;
  frase: string;
  condicoes: string;
  ofertaTexto: string;
  recursos: string[];
  textoBotao: string;
  visivel: boolean;
  destaque: boolean;
  ordem: number;
};

/** Módulo 3, item B2: campos do plano que a rota pública /api/planos pode entregar (lista fixa: coluna nova NÃO nasce pública).
 *  Fora dela fica, de propósito, `limiteIAUsd` (limite interno de custo da IA). */
export const CAMPOS_PUBLICOS_PLANO = [
  "id", "slug", "nome", "modulo", "categoria", "usuarios", "gratis", "personalizado", "precoAntigo", "precoAtual", "periodo", "prazoDias",
  "testeDias", "testeDisparos", "limiteLeads", "limiteMateriais", "limitePaginasMes", "leadsAnuncios", "redesSociais", "permiteDisparos",
  "maxWhatsapps", "precoWhatsappExtra", "descontos", "descontosPrazo", "custoIp", "numerosPorIp", "numerosPorUsuario", "incluirCustoIp",
  "maxPacotes", "disparosPorPeriodo", "pacoteDisparos", "precoPacoteDisparos", "selo", "frase", "condicoes", "ofertaTexto", "recursos",
  "textoBotao", "visivel", "destaque", "ordem",
] as const;

// ===== Categorias do popup Planos (decisão #183) =====
// 4 abas: Individual (Free + Individual, mensais e por disparo juntos), Business (antigo Empresarial, tudo junto),
// Redes Sociais e Redes Sociais + Envios (só mensais, para Individual e Business).
export type CategoriaPlano = "INDIVIDUAL" | "BUSINESS" | "REDES" | "REDES_DISPAROS" | "SDR";
/** `largura`, `recuoEsq` e `recuoDir` (px): medidas do modelo do dono (computador): a moldura tem largura fixa e o texto fica num bloco com esses recuos. */
export const CATEGORIAS_PLANOS: { id: CategoriaPlano; titulo: string; frase: string; icone: string; largura: number; recuoEsq: number; recuoDir: number }[] = [
  { id: "INDIVIDUAL", titulo: "Individual", frase: "Para quem vende sozinho e o lead é prioridade", icone: "👤", largura: 227, recuoEsq: 39, recuoDir: 10 },
  { id: "BUSINESS", titulo: "Business", frase: "Para equipes de vendas de pequeno, médio e grande porte", icone: "🏢", largura: 227, recuoEsq: 26, recuoDir: 4 },
  { id: "REDES", titulo: "Redes Sociais", frase: "Receba e qualifique os leads das suas redes", icone: "📲", largura: 281, recuoEsq: 34, recuoDir: 18 },
  { id: "REDES_DISPAROS", titulo: "Redes Sociais + Envios", frase: "Receba seus leads das redes e envie mensagens sem se preocupar com limites", icone: "🚀", largura: 358, recuoEsq: 22, recuoDir: 22 },
  // Decisão #257: plano do módulo SDR (reativação de leads), vendido à parte
  { id: "SDR", titulo: "SDR", frase: "Reative leads antigos com uma IA no WhatsApp", icone: "🎯", largura: 227, recuoEsq: 39, recuoDir: 10 },
];
export const nomeCategoria = (c: CategoriaPlano) => CATEGORIAS_PLANOS.find((x) => x.id === c)?.titulo ?? c;
/** Nome do módulo para o cliente: "Empresarial" passou a se chamar "Business" (decisão #183); o valor interno EMPRESARIAL não muda. */
export const nomeModulo = (m: "INDIVIDUAL" | "EMPRESARIAL") => (m === "EMPRESARIAL" ? "Business" : "Individual");
/** Categorias permitidas para cada módulo: conta Individual → Individual, Redes, Redes + Envios; conta Business → Business, Redes, Redes + Envios. */
export const categoriasDoModulo = (m: "INDIVIDUAL" | "EMPRESARIAL"): CategoriaPlano[] => [m === "EMPRESARIAL" ? "BUSINESS" : "INDIVIDUAL", "REDES", "REDES_DISPAROS"];

// ===== Tipos de cobrança (decisões #111 e #113) — hoje usados só na gestão de usuários; no popup os dois tipos aparecem juntos =====
export type AbaPlanos = "ilimitado" | "quantidade";
export type ModuloPlano = "INDIVIDUAL" | "EMPRESARIAL";
export const ABAS_PLANOS: { id: AbaPlanos; titulo: string; frase: string; icone: string }[] = [
  { id: "ilimitado", titulo: "Mensal", frase: "Sem limite de disparos no período", icone: "🚀" },
  { id: "quantidade", titulo: "Por disparo", frase: "Pague pelo volume que usar", icone: "📦" },
];
/** Aba do plano: com "disparos por período" → Por disparo; sem → Mensal.
 *  Free (decisão #113, item C): teste por dias (sem limite de disparos) → Mensal; teste por disparos → Por disparo. */
export function abasDoPlano(p: Pick<PlanoPublico, "gratis" | "personalizado" | "disparosPorPeriodo"> & { testeDisparos?: number | null }): AbaPlanos[] {
  if (p.gratis) return p.testeDisparos ? ["quantidade"] : ["ilimitado"];
  if (p.personalizado) return ["ilimitado"];
  return p.disparosPorPeriodo ? ["quantidade"] : ["ilimitado"];
}
/** Plano pago precisa de preço maior que zero para aparecer e ser vendido (decisão #111). */
export const semPrecoDeVenda = (p: { gratis: boolean; personalizado: boolean; precoAtual: number | null }) => !p.gratis && !p.personalizado && (p.precoAtual == null || p.precoAtual <= 0);

// ===== Preço por quantidade (decisão #113) =====
// Individual: números de WhatsApp (até 4). Empresarial: pacotes de usuários (Padrão 10→50 etc.).
export const MAX_NUMEROS_INDIVIDUAL = 4;
export const DESCONTOS_PADRAO = [10, 15, 20, 25];

/** Redes Sociais Individual (decisão #195): é para 1 usuário. Não tem vários números de WhatsApp (não envia); o cartão mostra só "Usuário: 1". */
export const soUmUsuario = (p: { modulo: "INDIVIDUAL" | "EMPRESARIAL"; categoria?: CategoriaPlano }) => p.categoria === "REDES" && p.modulo === "INDIVIDUAL";

/** Quantas unidades o cliente pode escolher no cartão (1 = sem seletor). */
export function maxQuantidade(p: Pick<PlanoPublico, "gratis" | "modulo" | "maxWhatsapps" | "maxPacotes"> & { categoria?: CategoriaPlano }) {
  if (p.gratis || soUmUsuario(p)) return 1;
  return p.modulo === "INDIVIDUAL" ? Math.min(MAX_NUMEROS_INDIVIDUAL, Math.max(1, p.maxWhatsapps ?? 1)) : Math.max(1, Math.min(10, p.maxPacotes ?? 1));
}

/** Desconto (%) da posição (2 = segundo item). Depois do último informado, vale o último. */
export function descontoDaPosicao(descontos: number[] | undefined, posicao: number) {
  const d = descontos && descontos.length ? descontos : DESCONTOS_PADRAO;
  return posicao < 2 ? 0 : d[Math.min(posicao - 2, d.length - 1)] ?? 0;
}

/** Preço do item na posição (1 = o próprio plano), em centavos. */
export const precoDaPosicao = (preco: number, descontos: number[] | undefined, posicao: number) =>
  Math.round((preco * (100 - descontoDaPosicao(descontos, posicao))) / 100);

/** Preço total para "quantidade" itens: plano + cada item a mais com o desconto da posição (ex.: 100 + 90 + 85). */
export function precoComQuantidade(preco: number, descontos: number[] | undefined, quantidade: number) {
  let total = 0;
  for (let i = 1; i <= Math.max(1, quantidade); i++) total += precoDaPosicao(preco, descontos, i);
  return total;
}

// ===== Prazo escolhido na compra (decisão #319) =====
// O cliente escolhe pagar 1, 3, 6 ou 12 meses (só os que são múltiplos do prazo do próprio plano).
// Preço = preço do período do plano × (meses ÷ meses do plano) com o desconto do prazo definido pelo Super Admin.
export const OPCOES_MESES = [1, 3, 6, 12];
/** Dias gravados no pedido para cada prazo (mantém os ciclos do Asaas: 28–31, 89–93, 180–186, 360–366). */
const DIAS_DO_PRAZO: Record<number, number> = { 1: 31, 3: 93, 6: 186, 12: 365 };

/** Quantos meses tem um prazo em dias (31 → 1, 93 → 3, 186 → 6, 365 → 12). */
export const mesesDeDias = (dias: number) => Math.max(1, Math.round(dias / 30.4));

/** Prazos que o cliente pode escolher no plano (vazio = sem seletor: Free, Personalizado ou período menor que 1 mês). */
export function opcoesMeses(p: { gratis?: boolean; personalizado?: boolean; prazoDias: number }): number[] {
  if (p.gratis || p.personalizado || p.prazoDias < 28) return [];
  const base = mesesDeDias(p.prazoDias);
  return OPCOES_MESES.filter((m) => m >= base && m % base === 0);
}

/** Desconto (%) do prazo: 3, 6 e 12 meses → posições 0, 1 e 2 da lista. O prazo do próprio plano não tem desconto. */
export function descontoDoPrazo(p: { prazoDias: number; descontosPrazo?: number[] }, meses: number) {
  if (meses <= mesesDeDias(p.prazoDias)) return 0;
  const i = [3, 6, 12].indexOf(meses);
  const d = i >= 0 ? p.descontosPrazo?.[i] ?? 0 : 0;
  return Math.min(90, Math.max(0, d));
}

/** Aplica o prazo ao preço de UM período do plano (já com a quantidade). */
export function precoComPrazo(precoDoPeriodo: number, p: { prazoDias: number; descontosPrazo?: number[] }, meses: number) {
  const base = mesesDeDias(p.prazoDias);
  return Math.round((precoDoPeriodo * (Math.max(base, meses) / base) * (100 - descontoDoPrazo(p, meses))) / 100);
}

/** Dias que o pedido vale para o prazo escolhido. No prazo do próprio plano mantém o prazoDias do plano. */
export function diasDoPrazo(p: { prazoDias: number }, meses: number) {
  return meses <= mesesDeDias(p.prazoDias) ? p.prazoDias : DIAS_DO_PRAZO[meses] ?? p.prazoDias;
}

/** Dados do plano usados no cálculo dos IPs (decisão #320). */
type PlanoIp = { categoria?: CategoriaPlano; modulo?: "INDIVIDUAL" | "EMPRESARIAL"; gratis?: boolean; personalizado?: boolean; permiteDisparos?: boolean; usuarios?: number | null; custoIp?: number | null; numerosPorIp?: number; numerosPorUsuario?: number; incluirCustoIp?: boolean };

/** Quantos IPs o plano precisa para a quantidade escolhida. IP sempre inteiro (nunca fracionado):
 *  Individual = números ÷ números por IP; Business = (usuários × números por usuário) ÷ números por IP; SDR = 1 IP (os 2 números). */
export function ipsDoPlano(p: PlanoIp, quantidade: number) {
  if (p.gratis || p.personalizado || p.permiteDisparos === false) return 0;
  if (p.categoria === "SDR") return 1;
  const porIp = Math.max(1, p.numerosPorIp ?? 2);
  const numeros = p.modulo === "EMPRESARIAL" ? (p.usuarios ?? 1) * Math.max(1, quantidade) * Math.max(1, p.numerosPorUsuario ?? 1) : Math.max(1, quantidade);
  return Math.ceil(numeros / porIp);
}

/** Custo dos IPs por mês (centavos), sem considerar o flag. */
export const custoIpsPorMes = (p: PlanoIp, quantidade: number) => (p.custoIp && p.custoIp > 0 ? ipsDoPlano(p, quantidade) * p.custoIp : 0);

/** Custo dos IPs que entra no preço: só com o flag ligado. Soma os meses do prazo; não recebe desconto de quantidade nem de prazo. */
export const custoIpNoPreco = (p: PlanoIp, quantidade: number, meses: number) => (p.incluirCustoIp ? custoIpsPorMes(p, quantidade) * Math.max(1, meses) : 0);

/** Valor completo: quantidade (números/pacotes) + prazo + custo dos IPs (se o flag estiver ligado). */
export const valorDoPlano = (p: (PlanoPublico | (Pick<PlanoPublico, "prazoDias"> & { precoAtual: number | null; descontos?: number[]; descontosPrazo?: number[] })) & PlanoIp, quantidade: number, meses: number) =>
  precoComPrazo(precoComQuantidade(p.precoAtual ?? 0, p.descontos, quantidade), p, meses) + custoIpNoPreco(p, quantidade, Math.max(meses, mesesDeDias(p.prazoDias)));

/** "1 mês", "3 meses"… */
export const rotuloMeses = (m: number) => (m === 1 ? "1 mês" : `${m} meses`);

/** Prazo em meses de uma conta pelo prazoDias gravado no pedido/conta, em relação ao plano. */
export const mesesDaConta = (prazoDiasConta: number, plano: { prazoDias: number }) => Math.max(mesesDeDias(plano.prazoDias), mesesDeDias(prazoDiasConta));

/** Texto da quantidade escolhida: "2 números de WhatsApp" / "30 usuários". */
export function rotuloQuantidade(p: Pick<PlanoPublico, "modulo" | "usuarios"> & { categoria?: CategoriaPlano }, quantidade: number) {
  if (soUmUsuario(p)) return "1 usuário";
  if (p.modulo === "INDIVIDUAL") return `${quantidade} ${quantidade === 1 ? "número" : "números"} de WhatsApp`;
  const u = (p.usuarios ?? 1) * quantidade;
  return `${u} ${u === 1 ? "usuário" : "usuários"}`;
}

/** 2999 -> "R$ 29,99" */
export function formatarReais(centavos: number) {
  return (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** "29,99" | "29.99" | "R$ 1.299,90" -> 2999 (ou null se vazio/ inválido) */
export function lerReais(texto: string): number | null {
  const limpo = texto.replace(/[^\d,.-]/g, "").trim();
  if (!limpo) return null;
  const normal = limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo;
  const v = Number(normal);
  return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) : null;
}

/** Link de contato: se for telefone, vira link do WhatsApp; se for URL, usa direto. */
export function linkContato(contato: string): string | null {
  const c = contato.trim();
  if (!c) return null;
  if (/^https?:\/\//i.test(c)) return c;
  const digitos = c.replace(/\D/g, "");
  if (digitos.length >= 10) return `https://wa.me/${digitos.length <= 11 ? "55" + digitos : digitos}`;
  return null;
}

// ===== Formas de pagamento pelo Asaas (decisão #115) =====
export type FormaPagamento = "PIX_MANUAL" | "PIX" | "BOLETO" | "CARTAO";
export const NOME_FORMA: Record<FormaPagamento, string> = { PIX_MANUAL: "PIX", PIX: "PIX", BOLETO: "Boleto", CARTAO: "Cartão de crédito" };
/** Boleto tem acréscimo de 2% no valor (item f). */
export const ACRESCIMO_BOLETO = 2;
/** Parcelamento no cartão: até 6x, só em planos trimestrais e anuais (item d). */
export const MAX_PARCELAS = 6;
export const valorBoleto = (valor: number) => Math.round((valor * (100 + ACRESCIMO_BOLETO)) / 100);
/** Plano de 3 meses ou mais (trimestral, anual) pode parcelar. */
export const podeParcelar = (p: { prazoDias: number }) => p.prazoDias >= 89;

// ===== Cobrança automática no cartão (decisão #124) =====
export type CicloAsaas = "MONTHLY" | "QUARTERLY" | "SEMIANNUALLY" | "YEARLY";
/** Período fixo que o Asaas repete (item c): mensal, trimestral, semestral ou anual, pela faixa de dias do plano. Outro prazo: null. */
export function cicloAutomatico(prazoDias: number): CicloAsaas | null {
  if (prazoDias >= 28 && prazoDias <= 31) return "MONTHLY";
  if (prazoDias >= 89 && prazoDias <= 93) return "QUARTERLY";
  if (prazoDias >= 180 && prazoDias <= 186) return "SEMIANNUALLY";
  if (prazoDias >= 360 && prazoDias <= 366) return "YEARLY";
  return null;
}
export const NOME_CICLO: Record<CicloAsaas, string> = { MONTHLY: "mês", QUARTERLY: "trimestre", SEMIANNUALLY: "semestre", YEARLY: "ano" };

/**
 * Parcelas com juros para o cliente (itens d e j): tabela Price com a taxa ao mês do Super Admin.
 * Devolve o valor de cada parcela e o total, em centavos. Taxa 0 = parcelas sem juros.
 */
export function parcelamento(valor: number, parcelas: number, jurosMes: number) {
  const n = Math.max(1, Math.floor(parcelas));
  const i = Math.max(0, jurosMes) / 100;
  if (n === 1) return { parcela: valor, total: valor };
  const parcela = i === 0 ? Math.ceil(valor / n) : Math.ceil((valor * i) / (1 - Math.pow(1 + i, -n)));
  return { parcela, total: parcela * n };
}

/** Valor final do pedido conforme a forma de pagamento escolhida. */
export function valorDaForma(valor: number, forma: FormaPagamento, parcelas = 1, jurosMes: number | null = null) {
  if (forma === "BOLETO") return valorBoleto(valor);
  if (forma === "CARTAO" && parcelas > 1 && jurosMes != null) return parcelamento(valor, parcelas, jurosMes).total;
  return valor;
}
