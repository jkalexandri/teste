// Regras das campanhas no site (etapa 8a — prompt seção 8, decisões #57, #62, #64–#68).
import { saldoDisparos } from "@filapro/db";
import "server-only";
import { prisma, idsMidias, limparLinks, Cargo, Modulo, StatusLead, StatusCampanha, StatusEnvio, lerVersoes, type Versao, type Prisma } from "@filapro/db";
import { formatarTelefone } from "@/lib/telefone";
import { obterSessao } from "@/lib/auth/session";
import { motivoSemAcesso } from "@/lib/auth/acesso";
import { DIAS_BLOQUEIO_SAIR } from "@/lib/leads-status";

export const MSG_SEM_DISPAROS = "O seu plano (Redes Sociais) não inclui disparos de campanha. Faça upgrade para Redes Sociais + Envios.";

/** Quem pode ter campanhas: Usuário com a permissão "campanhas" e o Super Admin (decisão #62). Admin da Empresa não envia. */
export async function atorCampanhas() {
  const s = await obterSessao();
  if (!s || s.precisaTrocar || motivoSemAcesso(s)) throw new Error("Acesso negado.");
  const u = s.usuario;
  const pode = u.cargo === Cargo.SUPERADMIN || (u.cargo === Cargo.USUARIO && u.permissoes.includes("campanhas"));
  if (!pode) throw new Error("Acesso negado.");
  // Plano só de Redes Sociais não dispara campanhas (decisão #185)
  if (u.cargo === Cargo.USUARIO && u.empresa && !u.empresa.permiteDisparos) throw new Error(MSG_SEM_DISPAROS);
  return u;
}

export type DadosCampanha = {
  id?: string | null;
  assunto: string;
  referencia: string;
  mensagem: string;
  /** Camada 1 (decisão #232): versões da mensagem e chave liga/desliga */
  versoes: Versao[];
  variarVersoes: boolean;
  /** Camada 2 (decisão #235): sorteio de estrutura, incluindo o "Quebrado em 2 mensagens" */
  variarEstrutura: boolean;
  /** Camada 6 (decisão #236): imagens extras (ids; a tela pode mandar também objetos com id) e chave liga/desliga */
  midiasExtras: Array<string | { id: string }>;
  variarMidia: boolean;
  /** Camada 6 (decisão #237): links alternados; o marcador {link} da mensagem vira um deles */
  links: string[];
  modo: "CONSERVADOR" | "EQUILIBRADO" | "RAPIDO";
  bloqueio24h: boolean;
  /** Camada 9 (decisão #241): pausa de almoço das 12h às 13h (opcional, desligada por padrão) */
  pausaAlmoco: boolean;
  descadastro: boolean;
  textoDescadastro: string;
  incluirDataHora: boolean;
  eliminarDuplicados: boolean;
  randomizar: boolean;
  selecaoTodos: boolean;
  selecaoStatus: string[];
  leadsEscolhidos: string[];
  /** Pacotes de leads escolhidos (Módulo 5, #355): a campanha vai para os leads ativos destes pacotes MAIS os leads avulsos (decisão #357) */
  pacotesEscolhidos: string[];
  /** Inclui também quem já está em outra campanha em andamento, agendada ou pausada (decisão #357); desligado = esses leads ficam de fora */
  incluirEmOutraCampanha: boolean;
  manterQuemSaiu: string[];
  arquivoId: string | null;
  /** Números que enviam (rodízio — decisão #79); vazio = o principal */
  sessoes: string[];
  /** Produto da campanha (decisão #246): a IA atende quem responder sabendo de que produto se trata. `produtoDefinido` = o usuário escolheu (um produto ou "Sem vínculo"). */
  produtoId: string | null;
  produtoDefinido: boolean;
};

const MODOS_OK = ["CONSERVADOR", "EQUILIBRADO", "RAPIDO"];
const STATUS_OK = Object.values(StatusLead) as string[];
const texto = (v: unknown, max: number) => String(v ?? "").slice(0, max);
const lista = (v: unknown, max = 50_000) => (Array.isArray(v) ? v.map(String).slice(0, max) : []);

/** Produtos da conta de quem está na tela (a ficha do Empresa | IA: da empresa, ou do Super Admin) — decisão #246 */
export async function produtosDaConta(u: { id: string; cargo: Cargo; empresaId: string | null }) {
  const onde = u.cargo === Cargo.SUPERADMIN ? { superAdminId: u.id } : u.empresaId ? { empresaId: u.empresaId } : null;
  if (!onde) return [];
  const f = await prisma.fichaEmpresa.findUnique({ where: onde, select: { id: true } });
  if (!f) return [];
  return prisma.produto.findMany({ where: { fichaId: f.id }, orderBy: { nome: "asc" }, select: { id: true, nome: true } });
}

/** Confere o produto escolhido: só vale produto da própria conta. Produto que não existe mais volta a "não escolhido" (o usuário precisa escolher de novo). */
export async function produtoDaCampanha(u: { id: string; cargo: Cargo; empresaId: string | null }, produtoId: string | null, definido: boolean) {
  if (!definido) return { produtoId: null, produtoDefinido: false };
  if (!produtoId) return { produtoId: null, produtoDefinido: true }; // "Sem vínculo"
  const ok = (await produtosDaConta(u)).some((p) => p.id === produtoId);
  return ok ? { produtoId, produtoDefinido: true } : { produtoId: null, produtoDefinido: false };
}

/** Limpa o que veio do navegador antes de gravar. */
export function limparDados(d: DadosCampanha): Omit<DadosCampanha, "id" | "midiasExtras"> & { midiasExtras: string[] } {
  return {
    assunto: texto(d.assunto, 120).trim(),
    referencia: texto(d.referencia, 4000),
    mensagem: texto(d.mensagem, 4000),
    versoes: lerVersoes(d.versoes),
    variarVersoes: !!d.variarVersoes,
    variarEstrutura: !!d.variarEstrutura,
    midiasExtras: idsMidias(d.midiasExtras),
    variarMidia: d.variarMidia === undefined ? true : !!d.variarMidia,
    links: limparLinks(d.links),
    modo: (MODOS_OK.includes(d.modo) ? d.modo : "CONSERVADOR") as DadosCampanha["modo"],
    bloqueio24h: !!d.bloqueio24h,
    pausaAlmoco: !!d.pausaAlmoco,
    descadastro: !!d.descadastro,
    textoDescadastro: texto(d.textoDescadastro, 300),
    incluirDataHora: !!d.incluirDataHora,
    eliminarDuplicados: !!d.eliminarDuplicados,
    randomizar: !!d.randomizar,
    selecaoTodos: !!d.selecaoTodos,
    selecaoStatus: lista(d.selecaoStatus, 10).filter((s) => STATUS_OK.includes(s)),
    leadsEscolhidos: lista(d.leadsEscolhidos),
    pacotesEscolhidos: lista(d.pacotesEscolhidos),
    incluirEmOutraCampanha: !!d.incluirEmOutraCampanha,
    manterQuemSaiu: lista(d.manterQuemSaiu),
    arquivoId: d.arquivoId ? String(d.arquivoId) : null,
    sessoes: lista(d.sessoes, 10),
    produtoId: d.produtoId ? String(d.produtoId) : null,
    produtoDefinido: !!d.produtoDefinido,
  };
}

/**
 * Leads que a campanha vai alcançar (decisões #56, #57 e #357):
 * - pacotes escolhidos + leads avulsos, juntos e sem repetir;
 * - só leads ATIVOS do próprio usuário;
 * - quem já está em outra campanha ativa fica de fora (a não ser que o usuário peça para incluir);
 * - "Pediu para sair" há menos de 45 dias: bloqueado;
 * - há mais de 45 dias: sai, a não ser que o usuário tenha escolhido manter.
 */
export async function resolverLeads(usuarioId: string, d: Pick<DadosCampanha, "leadsEscolhidos" | "pacotesEscolhidos" | "manterQuemSaiu" | "incluirEmOutraCampanha">) {
  // Pacotes e leads avulsos valem JUNTOS (decisão #357): um lead que aparece nos dois conta uma vez só (uma consulta só, com OU).
  // Só entram leads ativos do PRÓPRIO usuário; pacote ou lead de outro dono simplesmente não aparece.
  const filtros: Prisma.LeadWhereInput[] = [];
  if (d.pacotesEscolhidos?.length) filtros.push({ pacoteId: { in: d.pacotesEscolhidos } });
  if (d.leadsEscolhidos?.length) filtros.push({ id: { in: d.leadsEscolhidos } });
  if (!filtros.length) return { enviar: [], bloqueados: [], antigosSair: [], emOutra: [] };
  const leads = await prisma.lead.findMany({ where: { usuarioId, ativo: true, OR: filtros }, select: { id: true, codigo: true, nome: true, telefone: true, status: true, pediuSairEm: true, whatsappVerificadoEm: true }, orderBy: { criadoEm: "asc" } });
  const limite45 = Date.now() - DIAS_BLOQUEIO_SAIR * 86400000;
  const candidatos: typeof leads = [];
  const bloqueados: typeof leads = [];
  const antigosSair: typeof leads = [];
  for (const l of leads) {
    if (l.status === StatusLead.PEDIU_SAIR) {
      if (!l.pediuSairEm || l.pediuSairEm.getTime() > limite45) bloqueados.push(l);
      else if (d.manterQuemSaiu.includes(l.id)) candidatos.push(l);
      else antigosSair.push(l);
    } else candidatos.push(l);
  }
  // Quem já está na fila de outra campanha em andamento, agendada ou pausada (decisão #357): fica de fora, a não ser que o usuário peça para incluir
  const ocupados = await leadsEmOutraCampanha(candidatos.map((l) => l.id));
  const emOutra = candidatos.filter((l) => ocupados.has(l.id));
  const enviar = d.incluirEmOutraCampanha ? candidatos : candidatos.filter((l) => !ocupados.has(l.id));
  return { enviar, bloqueados, antigosSair, emOutra };
}

/** Campanhas em que o lead ainda pode receber mensagem (fila pendente): em andamento, agendada ou pausada. */
export const STATUS_CAMPANHA_ATIVA = [StatusCampanha.EM_ANDAMENTO, StatusCampanha.AGENDADA, StatusCampanha.PAUSADA];

/** Dos leads informados, quais têm envio pendente em outra campanha ativa (decisão #357). */
export async function leadsEmOutraCampanha(ids: string[]): Promise<Set<string>> {
  const achados = new Set<string>();
  for (let i = 0; i < ids.length; i += 5000) {
    const linhas = await prisma.envio.findMany({
      where: { leadId: { in: ids.slice(i, i + 5000) }, status: StatusEnvio.PENDENTE, campanha: { status: { in: STATUS_CAMPANHA_ATIVA } } },
      select: { leadId: true }, distinct: ["leadId"],
    });
    for (const e of linhas) if (e.leadId) achados.add(e.leadId);
  }
  return achados;
}

/** Disparos que ainda restam no período (teste grátis e planos por quantidade — decisões #34 e #102). null = sem limite. */
export async function disparosRestantes(empresa: { id: string; limiteDisparos: number | null; disparosExtras: number; inicioPeriodo: Date } | null) {
  const s = await saldoDisparos(prisma, empresa);
  return s ? s.restantes : null;
}

/** Janela da conta (empresa / individual) ou do Super Admin. */
export async function janelaDe(u: { cargo: Cargo; empresa: { janelaInicio: number; janelaFim: number; modulo: Modulo } | null }) {
  const global = await prisma.configEnvio.upsert({ where: { id: "config" }, update: {}, create: { id: "config" } });
  const janela = u.cargo === Cargo.SUPERADMIN || !u.empresa
    ? { inicio: global.janelaInicioSuperAdmin, fim: global.janelaFimSuperAdmin }
    : { inicio: u.empresa.janelaInicio, fim: u.empresa.janelaFim };
  return { janela, global };
}

/** Campanhas que ainda podem ser editadas no formulário "Nova". */
export const EDITAVEIS: StatusCampanha[] = [StatusCampanha.RASCUNHO];

/** Números de WhatsApp do usuário que podem enviar (não bloqueados), com o principal primeiro (etapa 10c). */
export async function numerosParaCampanha(usuarioId: string) {
  const ss = await prisma.whatsappSessao.findMany({ where: { usuarioId, sdr: false, bloqueada: false }, orderBy: { ordem: "asc" } });
  const principal = ss.find((s) => s.id === usuarioId);
  const extras = ss.filter((s) => s.id !== usuarioId);
  return [
    { id: usuarioId, rotulo: principal?.apelido ? `WhatsApp principal — ${principal.apelido}` : "WhatsApp principal", conectado: principal?.status === "CONECTADO" },
    ...extras.map((s, i) => ({ id: s.id, rotulo: s.apelido ? `WhatsApp ${i + 2} — ${s.apelido}` : `WhatsApp ${i + 2}`, conectado: s.status === "CONECTADO" })),
  ];
}

/** Intervalo mínimo entre campanhas diferentes no mesmo número (antibloqueio — decisão #227). */
export const PAUSA_ENTRE_CAMPANHAS_MIN = 30;

/** Começo do dia de hoje em São Paulo (UTC-3), como Date. */
function inicioDoDiaSP(agora = new Date()) {
  const sp = new Date(agora.getTime() - 3 * 3600_000);
  sp.setUTCHours(0, 0, 0, 0);
  return new Date(sp.getTime() + 3 * 3600_000);
}

/**
 * Números do usuário com o estado para a escolha na campanha (decisão #227): telefone, idade da conexão (aquecimento),
 * envios de hoje e, se o número foi usado há menos de 30 minutos, quanto falta para ficar disponível.
 */
export async function numerosComEstado(usuarioId: string, agora = new Date()) {
  const base = await numerosParaCampanha(usuarioId);
  const sessoes = await prisma.whatsappSessao.findMany({ where: { id: { in: base.map((n) => n.id) } }, select: { id: true, numero: true, primeiraConexaoEm: true } });
  const inicio = inicioDoDiaSP(agora);
  const limite = new Date(agora.getTime() - PAUSA_ENTRE_CAMPANHAS_MIN * 60_000);
  // Duas consultas para todos os números (antes eram duas por número — Módulo 6, B3)
  const ids = base.map((n) => n.id);
  const [somaHoje, ultimos] = await Promise.all([
    prisma.envio.groupBy({ by: ["sessaoId"], where: { sessaoId: { in: ids }, status: StatusEnvio.ENVIADO, enviadoEm: { gte: inicio } }, _sum: { partes: true } }),
    prisma.envio.groupBy({ by: ["sessaoId"], where: { sessaoId: { in: ids }, status: StatusEnvio.ENVIADO, enviadoEm: { gte: limite } }, _max: { enviadoEm: true } }),
  ]);
  return base.map((n) => {
    const s = sessoes.find((x) => x.id === n.id);
    const hoje = somaHoje.find((g) => g.sessaoId === n.id)?._sum.partes ?? 0;
    const ultimo = ultimos.find((g) => g.sessaoId === n.id)?._max.enviadoEm ?? null;
    const restanteMs = ultimo ? Math.max(0, ultimo.getTime() + PAUSA_ENTRE_CAMPANHAS_MIN * 60_000 - agora.getTime()) : 0;
    return {
      ...n,
      numero: s?.numero ? formatarTelefone(s.numero) : null,
      dias: s?.primeiraConexaoEm ? Math.floor((agora.getTime() - s.primeiraConexaoEm.getTime()) / 86_400_000) : null,
      usadosHoje: hoje,
      /** Milissegundos que faltam para sair da pausa de 30 min (0 = disponível) */
      restanteMs,
    };
  });
}

/** Só os números do próprio usuário (e não bloqueados) entram na campanha. */
export async function validarSessoes(usuarioId: string, sessoes: string[]) {
  const validos = new Set((await numerosParaCampanha(usuarioId)).map((n) => n.id));
  const r = sessoes.filter((s) => validos.has(s));
  return r.length ? r : [usuarioId];
}
