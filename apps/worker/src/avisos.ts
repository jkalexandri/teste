// Avisos ao usuário pelo número da plataforma (etapa 10b — decisões #81 e #94).
// Tipos com liga/desliga: lead Quente, lead novo de anúncio e lead respondeu.
// O usuário e o Admin da Empresa (avisos de todos da empresa) recebem no número que cadastraram.
// Resumo: o primeiro aviso sai na hora; os que chegarem nos 10 minutos seguintes vão juntos num resumo.
import type { Logger } from "pino";
import { prisma, Cargo } from "@filapro/db";
import { enviarPush, urlDoAviso } from "./push.js";
import { motivoContaSemAcesso } from "./conta-acesso.js";
import { reservarAviso } from "./aviso-unico.js";
import { canaisPara, type Canais } from "@filapro/db/src/avisos-tipos.ts";

export const INTERVALO_RESUMO_MS = 10 * 60_000;
export type TipoAviso = "QUENTE" | "ANUNCIO" | "RESPONDEU" | "AUDIO";
/** Tipo do painel de Avisos (decisão #439) de cada aviso de lead */
const ID: Record<TipoAviso, string> = { QUENTE: "quente", ANUNCIO: "anuncio", RESPONDEU: "respondeu", AUDIO: "audio" };

type Destino = { id: string; cargo: Cargo; whatsapp: string | null; numeroAvisos: string | null };
/** Pessoa com os campos que decidem os canais (decisão #439) */
const algum = (c: Canais) => c.whatsapp || c.celular;

/** Número que recebe os avisos: o cadastrado em Avisos; senão o WhatsApp do usuário (Super Admin: o número de avisos da plataforma). */
export async function numeroDeAvisos(u: Destino) {
  let para = u.numeroAvisos || u.whatsapp || "";
  if (!u.numeroAvisos && u.cargo === Cargo.SUPERADMIN) para = (await prisma.configVenda.findUnique({ where: { id: "config" } }))?.numeroAvisos || para;
  const dig = para.replace(/\D/g, "");
  const numero = dig.length === 10 || dig.length === 11 ? "55" + dig : dig;
  return /^\d{12,15}$/.test(numero) ? numero : null;
}

/** Está dentro do horário de silêncio do usuário (hora de Brasília)? Aceita janela que passa da meia-noite (22:00 → 07:00). */
export function emSilencio(u: { silencioAtivo: boolean; silencioDe: string; silencioAte: string }, agora: Date) {
  if (!u.silencioAtivo) return false;
  const min = (h: string) => { const [a, b] = h.split(":").map(Number); return (a ?? 0) * 60 + (b ?? 0); };
  const partes = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(agora);
  const hoje = Number(partes.find((p) => p.type === "hour")!.value) % 24 * 60 + Number(partes.find((p) => p.type === "minute")!.value);
  const de = min(u.silencioDe), ate = min(u.silencioAte);
  if (de === ate) return false;
  return de < ate ? hoje >= de && hoje < ate : hoje >= de || hoje < ate;
}

export class Avisador {
  private laco: ReturnType<typeof setInterval> | null = null;

  constructor(
    private log: Logger,
    private opcoes: { notificar?: (para: string, texto: string) => Promise<unknown>; agora?: () => Date },
  ) {}

  private agora() { return this.opcoes.agora?.() ?? new Date(); }

  iniciar() { this.laco = setInterval(() => void this.enviarResumos().catch((e) => this.log.error({ e }, "falha nos resumos de avisos")), 60_000); }
  parar() { if (this.laco) clearInterval(this.laco); }

  /** Aviso de um evento do lead de `donoId`: vai para o dono e para o Admin da Empresa dele (quem tiver o tipo ligado). */
  async avisar(tipo: TipoAviso, donoId: string, texto: string, chave?: string) {
    const dono = await prisma.usuario.findUnique({ where: { id: donoId }, include: { empresa: true } });
    if (!dono) return;
    if (motivoContaSemAcesso(dono, this.agora())) return; // conta sem acesso não recebe avisos (decisão #158)
    const fixos = await this.fixos();
    const destinos: { u: typeof dono; texto: string; canais: Canais }[] = [];
    if (dono.cargo !== Cargo.ADMIN_EMPRESA) destinos.push({ u: dono, texto, canais: canaisPara(dono, ID[tipo], fixos) });
    if (dono.empresaId && dono.cargo === Cargo.USUARIO) {
      const admins = await prisma.usuario.findMany({ where: { empresaId: dono.empresaId, cargo: Cargo.ADMIN_EMPRESA, status: "ATIVO" }, include: { empresa: true } });
      for (const a of admins) destinos.push({ u: a, texto: `[${dono.nome}] ${texto}`, canais: canaisPara(a, ID[tipo], fixos) });
    }
    for (const d of destinos) if (algum(d.canais)) await this.entregar(d.u, d.texto, chave, d.canais);
  }

  /** Avisos fixos escolhidos pelo Super Admin para todos (decisão #439) */
  private async fixos() {
    return (await prisma.configVenda.findUnique({ where: { id: "config" }, select: { avisosFixos: true } }))?.avisosFixos;
  }

  /** Aviso imediato aos Admins da Empresa (decisão #198): operação da roleta (lead sem atendimento). Sempre ligado. */
  async avisarAdminsDaEmpresa(empresaId: string, texto: string, chave?: string) {
    const admins = await prisma.usuario.findMany({ where: { empresaId, cargo: Cargo.ADMIN_EMPRESA, status: "ATIVO" }, include: { empresa: true } });
    // Lead parado na roleta: não está no painel de Avisos (decisão #439), sai como antes (WhatsApp e celular com a chave geral)
    for (const a of admins) if (!motivoContaSemAcesso(a, this.agora())) await this.enviar(a, texto, chave, { whatsapp: true, celular: a.avisoCelular });
  }

  /** Aviso de INÍCIO ou FIM de campanha (decisão #197): sai na hora, no WhatsApp que recebe os avisos, para o dono (se ligou o tipo)
   *  e para os Admins da Empresa dele que ligaram o tipo (com "[Nome]"). Não entra no resumo de 10 minutos. */
  async avisarCampanha(tipo: "INICIO" | "FIM", donoId: string, texto: string, chave?: string) {
    const id = tipo === "INICIO" ? "campanha-inicio" : "campanha-fim";
    const dono = await prisma.usuario.findUnique({ where: { id: donoId }, include: { empresa: true } });
    if (!dono || dono.status !== "ATIVO" || motivoContaSemAcesso(dono, this.agora())) return;
    const fixos = await this.fixos();
    if (dono.cargo !== Cargo.ADMIN_EMPRESA) await this.entregarOuSegurar(dono, texto, chave, canaisPara(dono, id, fixos));
    if (dono.empresaId && dono.cargo === Cargo.USUARIO) {
      const admins = await prisma.usuario.findMany({ where: { empresaId: dono.empresaId, cargo: Cargo.ADMIN_EMPRESA, status: "ATIVO" } });
      for (const a of admins) await this.entregarOuSegurar(a, `[${dono.nome}] ${texto}`, chave, canaisPara(a, id, fixos));
    }
  }

  /** Envia na hora, ou guarda para o resumo se o usuário está no horário de silêncio. */
  private async entregarOuSegurar(u: Destino & { silencioAtivo: boolean; silencioDe: string; silencioAte: string }, texto: string, chave: string | undefined, canais: Canais) {
    if (!algum(canais)) return; // os dois canais desligados para este aviso (decisão #439)
    // Trava geral (decisão #422): o mesmo acontecimento não vira dois avisos, nem guardado para o resumo
    if (!(await reservarAviso(u.id, chave))) return;
    if (emSilencio(u, this.agora())) await prisma.avisoPendente.create({ data: { usuarioId: u.id, texto, whatsapp: canais.whatsapp, celular: canais.celular } });
    else await this.enviar(u, texto, undefined, canais);
  }

  /** Aviso do sistema sobre o número do dono (decisão #142): sempre ligado e na hora (sem resumo).
   *  Vai para o dono e, com "[Nome]", para os Admins da Empresa dele. */
  async avisarSempre(donoId: string, texto: string, chave?: string, tipoId = "numero-queda") {
    const dono = await prisma.usuario.findUnique({ where: { id: donoId }, include: { empresa: true } });
    if (!dono || dono.status !== "ATIVO" || motivoContaSemAcesso(dono, this.agora())) return; // conta sem acesso não recebe avisos (decisão #158)
    const fixos = await this.fixos();
    if (dono.cargo !== Cargo.ADMIN_EMPRESA) await this.enviar(dono, texto, chave, canaisPara(dono, tipoId, fixos));
    if (dono.empresaId && dono.cargo === Cargo.USUARIO) {
      const admins = await prisma.usuario.findMany({ where: { empresaId: dono.empresaId, cargo: Cargo.ADMIN_EMPRESA, status: "ATIVO" } });
      for (const a of admins) await this.enviar(a, `[${dono.nome}] ${texto}`, chave, canaisPara(a, tipoId, fixos));
    }
  }

  /** Aviso só ao dono (sem o Admin da Empresa), pelos canais do tipo (decisão #439). Usado pelas conversas e campanhas. */
  async avisarDono(donoId: string, tipoId: string, texto: string, chave?: string, url?: string) {
    const dono = await prisma.usuario.findUnique({ where: { id: donoId } });
    if (!dono) return;
    await this.enviar(dono, texto, chave, canaisPara(dono, tipoId, await this.fixos()), url);
  }

  /** Avisos da conexão segura (IPs — decisão #324): o usuário pode desligar em Avisos; o Admin da Empresa recebe os da empresa (com "[Nome]").
   *  Ignoram o horário de silêncio: a pessoa precisa saber na hora que o WhatsApp parou. */
  async avisarConexao(donoId: string, texto: string, chave?: string) {
    const dono = await prisma.usuario.findUnique({ where: { id: donoId }, include: { empresa: true } });
    if (!dono || dono.status !== "ATIVO" || motivoContaSemAcesso(dono, this.agora())) return;
    const fixos = await this.fixos();
    if (dono.cargo !== Cargo.ADMIN_EMPRESA) await this.enviar(dono, texto, chave, canaisPara(dono, "conexao", fixos));
    if (dono.empresaId && dono.cargo === Cargo.USUARIO) {
      const admins = await prisma.usuario.findMany({ where: { empresaId: dono.empresaId, cargo: Cargo.ADMIN_EMPRESA, status: "ATIVO" } });
      for (const a of admins) await this.enviar(a, `[${dono.nome}] ${texto}`, chave, canaisPara(a, "conexao", fixos));
    }
  }

  private async entregar(u: Destino & { ultimoAvisoEm: Date | null }, texto: string, chave: string | undefined, canais: Canais) {
    if (!(await reservarAviso(u.id, chave))) return; // mesmo acontecimento: não avisa de novo (decisão #422)
    const agora = this.agora();
    const pendentes = await prisma.avisoPendente.count({ where: { usuarioId: u.id } });
    const guardar = { usuarioId: u.id, texto, whatsapp: canais.whatsapp, celular: canais.celular };
    if (emSilencio(u as never, agora)) { await prisma.avisoPendente.create({ data: guardar }); return; } // espera o fim do silêncio (decisão #324)
    const livre = !u.ultimoAvisoEm || agora.getTime() - u.ultimoAvisoEm.getTime() >= INTERVALO_RESUMO_MS;
    if (livre && !pendentes) {
      await this.enviar(u, texto, undefined, canais);
      return;
    }
    await prisma.avisoPendente.create({ data: guardar });
  }

  /**
   * Envia pelos canais escolhidos (decisão #439): WhatsApp pelo número da plataforma e/ou notificação no celular.
   * O resumo e os avisos já reservados em entregar/entregarOuSegurar chamam sem chave; os diretos reservam aqui.
   */
  private async enviar(u: Destino, texto: string, chave: string | undefined, canais: Canais, url?: string) {
    if (!algum(canais)) return;
    if (!(await reservarAviso(u.id, chave))) return;
    await prisma.usuario.update({ where: { id: u.id }, data: { ultimoAvisoEm: this.agora() } });
    // No celular (app — decisão #99): a escolha do canal já foi feita aqui, então não confere a chave geral antiga
    if (canais.celular) await enviarPush(u.id, texto, url ?? urlDoAviso(texto), { canalDecidido: true }).catch(() => undefined);
    if (!canais.whatsapp) return;
    const numero = await numeroDeAvisos(u);
    if (!numero || !this.opcoes.notificar) return;
    await this.opcoes.notificar(numero, texto).catch((e) => this.log.warn({ e }, "aviso pelo WhatsApp não enviado"));
  }

  /** Junta os avisos guardados num resumo, para quem já passou dos 10 minutos desde o último. */
  async enviarResumos() {
    const grupos = await prisma.avisoPendente.groupBy({ by: ["usuarioId"] });
    const agora = this.agora().getTime();
    for (const g of grupos) {
      const u = await prisma.usuario.findUnique({ where: { id: g.usuarioId } });
      if (!u) { await prisma.avisoPendente.deleteMany({ where: { usuarioId: g.usuarioId } }); continue; }
      if (emSilencio(u, this.agora())) continue; // segura até o silêncio acabar
      if (u.ultimoAvisoEm && agora - u.ultimoAvisoEm.getTime() < INTERVALO_RESUMO_MS) continue;
      const itens = await prisma.avisoPendente.findMany({ where: { usuarioId: u.id }, orderBy: { criadoEm: "asc" } });
      if (!itens.length) continue;
      await prisma.avisoPendente.deleteMany({ where: { id: { in: itens.map((i) => i.id) } } });
      // Cada canal recebe só os avisos que estão ligados nele (decisão #439)
      const resumo = (lista: typeof itens) => (lista.length === 1 ? lista[0]!.texto : `📋 FilaPro Leads — resumo (${lista.length} avisos):\n${lista.slice(0, 30).map((i) => `• ${i.texto}`).join("\n")}${lista.length > 30 ? `\n… e mais ${lista.length - 30}.` : ""}`).slice(0, 4000);
      const noWhats = itens.filter((i) => i.whatsapp), noCelular = itens.filter((i) => i.celular);
      const mesmo = noWhats.length === noCelular.length && noWhats.every((i, k) => i.id === noCelular[k]!.id);
      if (mesmo) await this.enviar(u, resumo(noWhats), undefined, { whatsapp: noWhats.length > 0, celular: noCelular.length > 0 });
      else {
        if (noWhats.length) await this.enviar(u, resumo(noWhats), undefined, { whatsapp: true, celular: false });
        if (noCelular.length) await this.enviar(u, resumo(noCelular), undefined, { whatsapp: false, celular: true });
      }
    }
  }
}
