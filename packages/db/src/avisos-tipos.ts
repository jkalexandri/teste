// Painel de Avisos (decisão #439, 16/12/2026 — escolhas do dono, um a um):
// lista única de todos os avisos que a plataforma manda às pessoas, pelo WhatsApp e no celular (app),
// e a regra que decide, para cada pessoa e cada aviso, por quais canais ele sai.
//  - "usuario": o próprio usuário liga/desliga WhatsApp e Celular na tela Avisos.
//  - "fixo": sempre ligado para o usuário (aparece travado); só o Super Admin liga/desliga, para todos de uma vez.
//  - "plataforma": só o Super Admin recebe e controla.
// O Super Admin controla todos os avisos para ele mesmo.
import { prisma } from "./index";

export type ControleAviso = "usuario" | "fixo" | "plataforma";
export type Canais = { whatsapp: boolean; celular: boolean };
export type MapaCanais = Record<string, { w?: boolean; c?: boolean }>;

/** Campo antigo (liga/desliga único de antes da #439) usado enquanto a pessoa não salva a tela nova. */
type CampoAntigo = "avisoQuente" | "avisoAnuncio" | "avisoRespondeu" | "avisoCampanhaInicio" | "avisoCampanhaFim" | "avisoConexao";

export type TipoAvisoInfo = {
  id: string;
  grupo: string;
  icone: string;
  rotulo: string;
  exemplo: string;
  controle: ControleAviso;
  /** Vem ligado? (início e fim de campanha vêm desligados — decisão #197) */
  padrao: boolean;
  antigo?: CampoAntigo;
};

export const GRUPOS_AVISO = ["Leads e conversas", "Campanhas", "WhatsApp e conexão", "SDR", "Conta e suporte", "Plataforma"] as const;

export const TIPOS_AVISO: TipoAvisoInfo[] = [
  // Leads e conversas
  { id: "quente", grupo: "Leads e conversas", icone: "🔥", rotulo: "Lead Quente", exemplo: "🔥 Maria Silva é lead Quente.", controle: "usuario", padrao: true, antigo: "avisoQuente" },
  { id: "anuncio", grupo: "Leads e conversas", icone: "📣", rotulo: "Lead de anúncio", exemplo: "📣 Novo lead do Google Ads: João Souza.", controle: "usuario", padrao: true, antigo: "avisoAnuncio" },
  { id: "respondeu", grupo: "Leads e conversas", icone: "💬", rotulo: "Lead respondeu", exemplo: "💬 Ana respondeu: “Quero o preço”.", controle: "usuario", padrao: true, antigo: "avisoRespondeu" },
  { id: "audio", grupo: "Leads e conversas", icone: "🎤", rotulo: "Lead mandou áudio", exemplo: "🎤 João mandou um áudio.", controle: "usuario", padrao: true },
  { id: "limite-leads", grupo: "Leads e conversas", icone: "ℹ️", rotulo: "Lead acima do limite de leads", exemplo: "ℹ️ Lead de anúncio entrou acima do limite.", controle: "usuario", padrao: true },
  // Recepção e atendimento por produto (decisão #452): a recepção concluiu que nenhum produto serve (1 aviso por lead)
  { id: "sem-produto", grupo: "Leads e conversas", icone: "🧭", rotulo: "Lead sem produto", exemplo: "🧭 Nenhum produto serviu para Ana: a IA perguntou o perfil.", controle: "usuario", padrao: true },
  { id: "ia-nao-sabe", grupo: "Leads e conversas", icone: "❓", rotulo: "IA não soube responder", exemplo: "❓ A IA não soube responder João.", controle: "fixo", padrao: true },
  { id: "ia-limite", grupo: "Leads e conversas", icone: "⏸️", rotulo: "IA parou por hoje (limite)", exemplo: "⏸️ A IA parou de responder Ana hoje.", controle: "fixo", padrao: true },
  { id: "ia-falhou", grupo: "Leads e conversas", icone: "⚠️", rotulo: "IA falhou 3 vezes", exemplo: "⚠️ A resposta para Ana falhou 3 vezes.", controle: "fixo", padrao: true },
  // Campanhas
  { id: "campanha-inicio", grupo: "Campanhas", icone: "▶️", rotulo: "Início de campanha", exemplo: "▶️ Campanha “Black Friday” iniciada.", controle: "usuario", padrao: false, antigo: "avisoCampanhaInicio" },
  { id: "campanha-fim", grupo: "Campanhas", icone: "✅", rotulo: "Fim de campanha", exemplo: "✅ Black Friday: 480 enviados, 12 falhas.", controle: "usuario", padrao: false, antigo: "avisoCampanhaFim" },
  { id: "campanha-numero-caiu", grupo: "Campanhas", icone: "⚠️", rotulo: "Número desconectado na campanha", exemplo: "⚠️ “Whats 5838” desconectado. A campanha segue.", controle: "usuario", padrao: true },
  { id: "campanha-limite-dia", grupo: "Campanhas", icone: "ℹ️", rotulo: "Limite de envios do dia", exemplo: "ℹ️ Limite de 20 envios de hoje atingido.", controle: "usuario", padrao: true },
  { id: "campanha-pausada", grupo: "Campanhas", icone: "⏸️", rotulo: "Campanha pausada", exemplo: "⏸️ “Black Friday” pausada: WhatsApp desconectou.", controle: "fixo", padrao: true },
  { id: "campanha-falhas", grupo: "Campanhas", icone: "🚫", rotulo: "Número com falhas seguidas", exemplo: "🚫 Um número teve 5 falhas e ficou fora 30 min.", controle: "fixo", padrao: true },
  // WhatsApp e conexão
  { id: "conexao", grupo: "WhatsApp e conexão", icone: "🔄", rotulo: "Conexão segura (IP)", exemplo: "🔄 Trocando seu IP. Reconecta em ~3 min.", controle: "usuario", padrao: true, antigo: "avisoConexao" },
  { id: "numero-queda", grupo: "WhatsApp e conexão", icone: "📵", rotulo: "Número caiu, voltou ou desconectou", exemplo: "📵 “Whats 0513” caiu. Reconecte em WhatsApp.", controle: "fixo", padrao: true },
  { id: "leads-esperando", grupo: "WhatsApp e conexão", icone: "⏳", rotulo: "Leads esperando com o WhatsApp fora", exemplo: "⏳ WhatsApp fora: 3 leads esperam resposta.", controle: "fixo", padrao: true },
  { id: "anuncio-sem-whatsapp", grupo: "WhatsApp e conexão", icone: "📣", rotulo: "Lead de anúncio com o WhatsApp fora", exemplo: "📣 Chegou lead de anúncio, WhatsApp fora.", controle: "fixo", padrao: true },
  // SDR
  { id: "sdr-repasse", grupo: "SDR", icone: "🤝", rotulo: "Lead escreveu para o SDR", exemplo: "🤝 Ana escreveu para o SDR: “Tenho interesse”.", controle: "fixo", padrao: true },
  { id: "sdr-limite", grupo: "SDR", icone: "⏸️", rotulo: "SDR parou por hoje (limite)", exemplo: "⏸️ O SDR parou de responder Ana hoje.", controle: "fixo", padrao: true },
  // Conta e suporte
  { id: "renovacao", grupo: "Conta e suporte", icone: "🔁", rotulo: "Renovação do plano", exemplo: "🔁 Seu plano vence em 3 dias. Renove pelo link.", controle: "fixo", padrao: true },
  { id: "cobranca-cartao", grupo: "Conta e suporte", icone: "💳", rotulo: "Cobrança no cartão", exemplo: "💳 A renovação no cartão será em 3 dias.", controle: "fixo", padrao: true },
  { id: "suporte-respondeu", grupo: "Conta e suporte", icone: "🛟", rotulo: "Suporte respondeu", exemplo: "🛟 O suporte respondeu a sua mensagem.", controle: "fixo", padrao: true },
  // Plataforma (só Super Admin)
  { id: "plataforma-numero", grupo: "Plataforma", icone: "📡", rotulo: "Número da plataforma caiu ou voltou", exemplo: "📡 O número da plataforma caiu.", controle: "plataforma", padrao: true },
  { id: "quedas-massa", grupo: "Plataforma", icone: "📉", rotulo: "Quedas em massa de números", exemplo: "📉 12 números caíram na última hora.", controle: "plataforma", padrao: true },
  { id: "ip-problema", grupo: "Plataforma", icone: "🌐", rotulo: "IP com problema ou sem vaga", exemplo: "🌐 IP mobile-gb caiu. 2 números na troca.", controle: "plataforma", padrao: true },
  { id: "suporte-chamou", grupo: "Plataforma", icone: "🛟", rotulo: "Cliente chamou o suporte", exemplo: "🛟 Jackson pediu um atendente.", controle: "plataforma", padrao: true },
  { id: "interessado", grupo: "Plataforma", icone: "🙋", rotulo: "Interessado do site escreveu", exemplo: "🙋 Novo interessado no Fale conosco.", controle: "plataforma", padrao: true },
  { id: "vigia-ia", grupo: "Plataforma", icone: "🧠", rotulo: "Vigia da IA", exemplo: "🧠 Ponto “Respostas” ficou amarelo.", controle: "plataforma", padrao: true },
  { id: "pedido", grupo: "Plataforma", icone: "🛒", rotulo: "Novo pedido e PIX parado", exemplo: "🛒 Novo pedido: Plano Pro, R$ 197.", controle: "plataforma", padrao: true },
  { id: "asaas", grupo: "Plataforma", icone: "💰", rotulo: "Pagamentos do Asaas", exemplo: "💰 Cobrança estornada: Empresa X.", controle: "plataforma", padrao: true },
  { id: "contas", grupo: "Plataforma", icone: "📅", rotulo: "Contas a pagar e receber", exemplo: "📅 3 contas vencem hoje.", controle: "plataforma", padrao: true },
  { id: "seguranca", grupo: "Plataforma", icone: "🔐", rotulo: "Alertas de segurança", exemplo: "🔐 Entrada de um IP novo na sua conta.", controle: "plataforma", padrao: true },
  { id: "servico-vps", grupo: "Plataforma", icone: "🖥️", rotulo: "Serviço do WhatsApp e VPS", exemplo: "🖥️ O serviço do WhatsApp voltou.", controle: "plataforma", padrao: true },
];

export type IdAviso = (typeof TIPOS_AVISO)[number]["id"];
const POR_ID = new Map(TIPOS_AVISO.map((t) => [t.id, t]));
export function tipoAviso(id: string) {
  const t = POR_ID.get(id);
  if (!t) throw new Error(`Tipo de aviso desconhecido: ${id}`);
  return t;
}

/** Lê o mapa salvo (Json do banco) sem confiar no formato. */
export function lerMapaCanais(v: unknown): MapaCanais {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const r: MapaCanais = {};
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    if (!x || typeof x !== "object") continue;
    const o = x as { w?: unknown; c?: unknown };
    r[k] = { w: typeof o.w === "boolean" ? o.w : undefined, c: typeof o.c === "boolean" ? o.c : undefined };
  }
  return r;
}

export type PessoaAviso = {
  cargo: string;
  avisoCanais?: unknown;
  avisoCelular?: boolean;
} & Partial<Record<CampoAntigo, boolean>>;

/**
 * Canais de um aviso para uma pessoa (regra pura; `fixos` = ConfigVenda.avisosFixos).
 * - Super Admin: as chaves dele mesmo, para todos os tipos (padrão: ligado, como hoje).
 * - Aviso "plataforma": só o Super Admin recebe.
 * - Aviso "fixo": o que o Super Admin escolheu para todos (padrão: ligado).
 * - Aviso "usuario": a escolha da pessoa; sem escolha salva na tela nova, vale o liga/desliga antigo
 *   (o mesmo para os dois canais) e, no celular, a chave geral antiga "Receber também no celular".
 */
export function canaisPara(p: PessoaAviso, tipoId: string, fixos: unknown): Canais {
  const t = tipoAviso(tipoId);
  const ehSuper = p.cargo === "SUPERADMIN";
  if (t.controle === "plataforma" && !ehSuper) return { whatsapp: false, celular: false };
  if (t.controle === "fixo" && !ehSuper) {
    const f = lerMapaCanais(fixos)[t.id];
    return { whatsapp: f?.w ?? true, celular: f?.c ?? true };
  }
  const salvo = lerMapaCanais(p.avisoCanais)[t.id];
  const antigo = t.antigo ? p[t.antigo] : undefined;
  const base = typeof antigo === "boolean" ? antigo : t.padrao;
  return {
    whatsapp: salvo?.w ?? base,
    celular: salvo?.c ?? (base && p.avisoCelular !== false),
  };
}

/** Mesma regra, buscando a pessoa e a configuração no banco. */
export async function canaisDoAviso(usuarioId: string, tipoId: string): Promise<Canais> {
  const [u, cfg] = await Promise.all([
    prisma.usuario.findUnique({ where: { id: usuarioId }, select: { cargo: true, avisoCanais: true, avisoCelular: true, avisoQuente: true, avisoAnuncio: true, avisoRespondeu: true, avisoCampanhaInicio: true, avisoCampanhaFim: true, avisoConexao: true } }),
    prisma.configVenda.findUnique({ where: { id: "config" }, select: { avisosFixos: true } }),
  ]);
  if (!u) return { whatsapp: false, celular: false };
  return canaisPara(u, tipoId, cfg?.avisosFixos);
}

/**
 * Avisos que vão ao número de avisos da PLATAFORMA (ConfigVenda.numeroAvisos) e ao celular dos Super Admins.
 * WhatsApp: sai se algum Super Admin ativo deixou o WhatsApp desse aviso ligado. Celular: lista dos Super Admins com o celular ligado.
 */
export async function canaisDoSuperAdmin(tipoId: string): Promise<{ whatsapp: boolean; celularIds: string[] }> {
  const supers = await prisma.usuario.findMany({ where: { cargo: "SUPERADMIN", status: "ATIVO" }, select: { id: true, cargo: true, avisoCanais: true, avisoCelular: true } });
  const cfg = await prisma.configVenda.findUnique({ where: { id: "config" }, select: { avisosFixos: true } });
  let whatsapp = !supers.length; // sem Super Admin cadastrado, mantém o comportamento de antes
  const celularIds: string[] = [];
  for (const s of supers) {
    const c = canaisPara(s, tipoId, cfg?.avisosFixos);
    if (c.whatsapp) whatsapp = true;
    if (c.celular) celularIds.push(s.id);
  }
  return { whatsapp, celularIds };
}
