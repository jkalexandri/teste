// Avisos ao usuário pelo número da plataforma (etapa 10b — decisões #81 e #94).
// Tipos com liga/desliga: lead Quente, lead novo de anúncio e lead respondeu.
// O usuário e o Admin da Empresa (avisos de todos da empresa) recebem no número que cadastraram.
// Resumo: o primeiro aviso sai na hora; os que chegarem nos 10 minutos seguintes vão juntos num resumo.
import type { Logger } from "pino";
import { prisma, Cargo } from "@filapro/db";
import { enviarPush, urlDoAviso } from "./push.js";
import { motivoContaSemAcesso } from "./conta-acesso.js";
import { reservarAviso } from "./aviso-unico.js";

export const INTERVALO_RESUMO_MS = 10 * 60_000;
export type TipoAviso = "QUENTE" | "ANUNCIO" | "RESPONDEU";
const CAMPO: Record<TipoAviso, "avisoQuente" | "avisoAnuncio" | "avisoRespondeu"> = { QUENTE: "avisoQuente", ANUNCIO: "avisoAnuncio", RESPONDEU: "avisoRespondeu" };

type Destino = { id: string; cargo: Cargo; whatsapp: string | null; numeroAvisos: string | null };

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
    const destinos: { u: typeof dono; texto: string }[] = [];
    if (dono.cargo !== Cargo.ADMIN_EMPRESA && dono[CAMPO[tipo]]) destinos.push({ u: dono, texto });
    if (dono.empresaId && dono.cargo === Cargo.USUARIO) {
      const admins = await prisma.usuario.findMany({ where: { empresaId: dono.empresaId, cargo: Cargo.ADMIN_EMPRESA, status: "ATIVO", [CAMPO[tipo]]: true }, include: { empresa: true } });
      for (const a of admins) destinos.push({ u: a, texto: `[${dono.nome}] ${texto}` });
    }
    for (const d of destinos) await this.entregar(d.u, d.texto, chave);
  }

  /** Aviso imediato aos Admins da Empresa (decisão #198): operação da roleta (lead sem atendimento). Sempre ligado. */
  async avisarAdminsDaEmpresa(empresaId: string, texto: string, chave?: string) {
    const admins = await prisma.usuario.findMany({ where: { empresaId, cargo: Cargo.ADMIN_EMPRESA, status: "ATIVO" }, include: { empresa: true } });
    for (const a of admins) if (!motivoContaSemAcesso(a, this.agora())) await this.enviar(a, texto, chave);
  }

  /** Aviso de INÍCIO ou FIM de campanha (decisão #197): sai na hora, no WhatsApp que recebe os avisos, para o dono (se ligou o tipo)
   *  e para os Admins da Empresa dele que ligaram o tipo (com "[Nome]"). Não entra no resumo de 10 minutos. */
  async avisarCampanha(tipo: "INICIO" | "FIM", donoId: string, texto: string, chave?: string) {
    const campo = tipo === "INICIO" ? "avisoCampanhaInicio" : "avisoCampanhaFim";
    const dono = await prisma.usuario.findUnique({ where: { id: donoId }, include: { empresa: true } });
    if (!dono || dono.status !== "ATIVO" || motivoContaSemAcesso(dono, this.agora())) return;
    if (dono.cargo !== Cargo.ADMIN_EMPRESA && dono[campo]) await this.entregarOuSegurar(dono, texto, chave);
    if (dono.empresaId && dono.cargo === Cargo.USUARIO) {
      const admins = await prisma.usuario.findMany({ where: { empresaId: dono.empresaId, cargo: Cargo.ADMIN_EMPRESA, status: "ATIVO", [campo]: true } });
      for (const a of admins) await this.entregarOuSegurar(a, `[${dono.nome}] ${texto}`, chave);
    }
  }

  /** Envia na hora, ou guarda para o resumo se o usuário está no horário de silêncio. */
  private async entregarOuSegurar(u: Destino & { silencioAtivo: boolean; silencioDe: string; silencioAte: string }, texto: string, chave?: string) {
    // Trava geral (decisão #422): o mesmo acontecimento não vira dois avisos, nem guardado para o resumo
    if (!(await reservarAviso(u.id, chave))) return;
    if (emSilencio(u, this.agora())) await prisma.avisoPendente.create({ data: { usuarioId: u.id, texto } });
    else await this.enviar(u, texto);
  }

  /** Aviso do sistema sobre o número do dono (decisão #142): sempre ligado e na hora (sem resumo).
   *  Vai para o dono e, com "[Nome]", para os Admins da Empresa dele. */
  async avisarSempre(donoId: string, texto: string, chave?: string) {
    const dono = await prisma.usuario.findUnique({ where: { id: donoId }, include: { empresa: true } });
    if (!dono || dono.status !== "ATIVO" || motivoContaSemAcesso(dono, this.agora())) return; // conta sem acesso não recebe avisos (decisão #158)
    if (dono.cargo !== Cargo.ADMIN_EMPRESA) await this.enviar(dono, texto, chave);
    if (dono.empresaId && dono.cargo === Cargo.USUARIO) {
      const admins = await prisma.usuario.findMany({ where: { empresaId: dono.empresaId, cargo: Cargo.ADMIN_EMPRESA, status: "ATIVO" } });
      for (const a of admins) await this.enviar(a, `[${dono.nome}] ${texto}`, chave);
    }
  }

  /** Avisos da conexão segura (IPs — decisão #324): o usuário pode desligar em Avisos; o Admin da Empresa recebe os da empresa (com "[Nome]").
   *  Ignoram o horário de silêncio: a pessoa precisa saber na hora que o WhatsApp parou. */
  async avisarConexao(donoId: string, texto: string, chave?: string) {
    const dono = await prisma.usuario.findUnique({ where: { id: donoId }, include: { empresa: true } });
    if (!dono || dono.status !== "ATIVO" || motivoContaSemAcesso(dono, this.agora())) return;
    if (dono.cargo !== Cargo.ADMIN_EMPRESA && dono.avisoConexao) await this.enviar(dono, texto, chave);
    if (dono.empresaId && dono.cargo === Cargo.USUARIO) {
      const admins = await prisma.usuario.findMany({ where: { empresaId: dono.empresaId, cargo: Cargo.ADMIN_EMPRESA, status: "ATIVO", avisoConexao: true } });
      for (const a of admins) await this.enviar(a, `[${dono.nome}] ${texto}`, chave);
    }
  }

  private async entregar(u: Destino & { ultimoAvisoEm: Date | null }, texto: string, chave?: string) {
    if (!(await reservarAviso(u.id, chave))) return; // mesmo acontecimento: não avisa de novo (decisão #422)
    const agora = this.agora();
    const pendentes = await prisma.avisoPendente.count({ where: { usuarioId: u.id } });
    if (emSilencio(u as never, agora)) { await prisma.avisoPendente.create({ data: { usuarioId: u.id, texto } }); return; } // espera o fim do silêncio (decisão #324)
    const livre = !u.ultimoAvisoEm || agora.getTime() - u.ultimoAvisoEm.getTime() >= INTERVALO_RESUMO_MS;
    if (livre && !pendentes) {
      await this.enviar(u, texto);
      return;
    }
    await prisma.avisoPendente.create({ data: { usuarioId: u.id, texto } });
  }

  private async enviar(u: Destino, texto: string, chave?: string) {
    // O resumo (enviarResumos) e os avisos já reservados em entregar/entregarOuSegurar chamam sem chave; os diretos reservam aqui
    if (!(await reservarAviso(u.id, chave))) return;
    await prisma.usuario.update({ where: { id: u.id }, data: { ultimoAvisoEm: this.agora() } });
    // Também no celular (app), se a pessoa ativou (decisão #99)
    await enviarPush(u.id, texto, urlDoAviso(texto)).catch(() => undefined);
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
      const texto = itens.length === 1 ? itens[0]!.texto : `📋 FilaPro Leads — resumo (${itens.length} avisos):\n${itens.slice(0, 30).map((i) => `• ${i.texto}`).join("\n")}${itens.length > 30 ? `\n… e mais ${itens.length - 30}.` : ""}`;
      await this.enviar(u, texto.slice(0, 4000));
    }
  }
}
