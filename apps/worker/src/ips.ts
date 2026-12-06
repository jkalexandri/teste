// IPs dos WhatsApp (decisão #320, etapa 2): distribui cada número de cliente por um IP (proxy) disponível.
// Regras fechadas com o dono:
//  • 2 números por IP (campo "vagas" de cada IP); IP de Empresa e de SDR nunca é dividido entre empresas;
//    no Individual, clientes diferentes podem dividir e os números do mesmo cliente ficam juntos primeiro.
//  • Nenhum número de cliente usa o IP da VPS depois que o modo com IPs liga: sem vaga = "Aguardando liberação".
//  • Quem já estava conectado quando o 1º IP foi cadastrado (ipLegado) continua no IP da VPS até migrar:
//    a migração é gradual (1 número por vez, no intervalo configurado) — nada cai no dia em que o IP é cadastrado.
//  • Plataforma e Super Admin ficam como antes (IP da VPS ou o proxy do .env — decisão #217).
import type { Agent } from "node:https";
import type { Logger } from "pino";
import { HttpsProxyAgent } from "https-proxy-agent";
import { prisma, TipoIp, type IpWhatsapp } from "@filapro/db";
import { descriptografar } from "@filapro/ia/src/cripto.ts";

export const MSG_AGUARDANDO_IP = "Aguardando liberação. Estamos preparando a sua conexão segura; você será avisado quando ela for liberada. Não precisa fazer nada.";
export const MSG_IP_LIBERADO = "Conexão segura liberada. Toque em Conectar para ler o QR Code.";
const PLATAFORMA = "plataforma";

export type ResultadoIp = "padrao" | "aguardando" | { agente: Agent; rotulo: string };

type SessaoParaIp = { id: string; usuarioId: string | null; sdr: boolean; usuario: { empresaId: string | null; cargo: string; empresa: { modulo: string } | null } | null };

/** Tipo de IP que o número precisa: SDR, Empresa (conta Business) ou Individual. */
export function tipoDoNumero(s: Pick<SessaoParaIp, "sdr" | "usuario">): TipoIp {
  if (s.sdr) return TipoIp.SDR;
  return s.usuario?.empresa?.modulo === "EMPRESARIAL" ? TipoIp.EMPRESA : TipoIp.INDIVIDUAL;
}

export class GestorIps {
  private agentes = new Map<string, { versao: number; agente: Agent }>();
  private fila: Promise<unknown> = Promise.resolve();
  private ultimaMigracao = 0;
  private modo: { ligado: boolean; em: number } = { ligado: false, em: 0 };

  constructor(private log: Logger) {}

  /** Uma atribuição de cada vez neste serviço (evita dois números pegarem a mesma última vaga). */
  private emSerie<T>(fn: () => Promise<T>): Promise<T> {
    const r = this.fila.then(fn, fn);
    this.fila = r.catch(() => undefined);
    return r;
  }

  /** O modo com IPs liga quando o 1º IP ativo é cadastrado: os números já conectados nessa hora viram "legado" (seguem no IP da VPS até migrar). */
  async ativarModo(): Promise<boolean> {
    if (this.modo.ligado) return true;
    if (Date.now() - this.modo.em < 5_000) return false;
    this.modo.em = Date.now();
    const cfg = await prisma.configVenda.findUnique({ where: { id: "config" }, select: { ipsAtivadoEm: true } });
    if (cfg?.ipsAtivadoEm) return (this.modo.ligado = true);
    if ((await prisma.ipWhatsapp.count({ where: { ativo: true } })) === 0) return false;
    await prisma.$transaction([
      prisma.whatsappSessao.updateMany({
        where: { id: { not: PLATAFORMA }, usuarioId: { not: null }, bloqueada: false, OR: [{ creds: { not: null } }, { status: { in: ["CONECTADO", "RECONECTANDO", "CONECTANDO"] } }] },
        data: { ipLegado: true },
      }),
      prisma.configVenda.upsert({ where: { id: "config" }, update: { ipsAtivadoEm: new Date() }, create: { id: "config", ipsAtivadoEm: new Date() } }),
    ]);
    this.log.info("IPs dos WhatsApp ligados: números já conectados seguem no IP da VPS até migrar");
    return (this.modo.ligado = true);
  }

  private agenteDe(ip: IpWhatsapp): { agente: Agent; rotulo: string } {
    const versao = ip.atualizadoEm.getTime();
    let a = this.agentes.get(ip.id);
    if (!a || a.versao !== versao) {
      const senha = ip.senha ? descriptografar(ip.senha) : "";
      const auth = ip.usuario || senha ? `${encodeURIComponent(ip.usuario)}:${encodeURIComponent(senha)}@` : "";
      a = { versao, agente: new HttpsProxyAgent(`http://${auth}${ip.endereco}:${ip.porta}`) as unknown as Agent };
      this.agentes.set(ip.id, a);
    }
    return { agente: a.agente, rotulo: `${ip.endereco}:${ip.porta}` };
  }

  /** Escolhe um IP com vaga para o número (ou null). Individual: junta números do mesmo cliente e enche um IP antes de abrir outro. */
  private async escolher(s: SessaoParaIp): Promise<IpWhatsapp | null> {
    const tipo = tipoDoNumero(s);
    const empresaId = s.usuario?.empresaId ?? null;
    const ips = await prisma.ipWhatsapp.findMany({
      where: { ativo: true, tipo, estado: { not: "FALHA" } },
      include: { sessoes: { select: { id: true, usuarioId: true } } },
      orderBy: { criadoEm: "asc" },
    });
    const livres = ips.filter((i) => i.sessoes.filter((x) => x.id !== s.id).length < i.vagas);
    if (tipo === TipoIp.INDIVIDUAL) {
      const doCliente = livres.find((i) => i.sessoes.some((x) => x.usuarioId === s.usuarioId && x.id !== s.id));
      const cheiosPrimeiro = [...livres].sort((a, b) => b.sessoes.length - a.sessoes.length)[0];
      return doCliente ?? cheiosPrimeiro ?? null;
    }
    // Empresa e SDR: IP da própria empresa com vaga; senão um IP vazio (sem número) que passa a ser dela
    const daEmpresa = livres.find((i) => !!empresaId && i.empresaId === empresaId);
    if (daEmpresa) return daEmpresa;
    const vazio = livres.find((i) => i.sessoes.filter((x) => x.id !== s.id).length === 0);
    return vazio ?? null;
  }

  /** Atribui um IP ao número. Devolve o IP, ou null se não há vaga (o número fica aguardando). */
  private atribuir(s: SessaoParaIp): Promise<IpWhatsapp | null> {
    return this.emSerie(async () => {
      const ip = await this.escolher(s);
      if (!ip) return null;
      const empresaId = s.usuario?.empresaId ?? null;
      await prisma.$transaction([
        prisma.ipWhatsapp.update({ where: { id: ip.id }, data: ip.tipo === TipoIp.INDIVIDUAL ? {} : { empresaId } }),
        prisma.whatsappSessao.update({ where: { id: s.id }, data: { ipId: ip.id, aguardandoIp: false, ipLegado: false, migrarIp: false } }),
      ]);
      return ip;
    });
  }

  private lerSessao(id: string) {
    return prisma.whatsappSessao.findUnique({
      where: { id },
      include: { usuario: { select: { empresaId: true, cargo: true, empresa: { select: { modulo: true } } } } },
    });
  }

  /** Que IP este número usa agora? "padrao" = como antes (VPS ou proxy do .env); "aguardando" = sem vaga, não conecta. */
  async resolver(id: string): Promise<ResultadoIp> {
    if (id === PLATAFORMA) return "padrao";
    // Liga o modo antes de ler o número: assim quem já estava conectado vira "legado" a tempo
    if (!(await this.ativarModo())) return "padrao";
    const s = await this.lerSessao(id);
    if (!s || !s.usuarioId || s.bloqueada || s.usuario?.cargo === "SUPERADMIN") return "padrao";
    if (s.ipLegado) return "padrao"; // já conectado antes: migra aos poucos
    let ip = s.ipId ? await prisma.ipWhatsapp.findUnique({ where: { id: s.ipId } }) : null;
    if (!ip || !ip.ativo) ip = await this.atribuir(s as SessaoParaIp);
    if (!ip) {
      await prisma.whatsappSessao.update({ where: { id }, data: { aguardandoIp: true, ipId: null } });
      this.log.warn({ id }, "sem vaga de IP: número aguardando liberação");
      return "aguardando";
    }
    return this.agenteDe(ip);
  }

  /** Libera a vaga quando o número é desconectado de vez (o próximo que conectar escolhe o IP de novo). */
  async liberar(id: string) {
    await prisma.whatsappSessao.updateMany({ where: { id }, data: { ipId: null, aguardandoIp: false, ipLegado: false, migrarIp: false } });
  }

  /** Números esperando vaga: tenta de novo. Chama `aoLiberar` para os que ganharam IP. */
  async reavaliarAguardando(aoLiberar: (id: string, temLogin: boolean) => Promise<void>) {
    if (!(await this.ativarModo())) return 0;
    const espera = await prisma.whatsappSessao.findMany({ where: { aguardandoIp: true, bloqueada: false }, include: { usuario: { select: { empresaId: true, cargo: true, empresa: { select: { modulo: true } } } } } });
    let liberados = 0;
    for (const s of espera) {
      const ip = await this.atribuir(s as SessaoParaIp);
      if (!ip) continue;
      liberados++;
      this.log.info({ id: s.id, ip: `${ip.endereco}:${ip.porta}` }, "número ganhou IP");
      await aoLiberar(s.id, !!s.creds);
    }
    return liberados;
  }

  /** Migração gradual: passa UM número legado (já na fila) para um IP e pede a reconexão. Devolve o id, "sem-vaga" ou null (nada na fila). */
  async migrarUm(): Promise<string | "sem-vaga" | null> {
    const s = await prisma.whatsappSessao.findFirst({
      where: { ipLegado: true, migrarIp: true, bloqueada: false },
      orderBy: { atualizadoEm: "asc" },
      include: { usuario: { select: { empresaId: true, cargo: true, empresa: { select: { modulo: true } } } } },
    });
    if (!s) return null;
    const ip = await this.atribuir(s as SessaoParaIp);
    if (!ip) return "sem-vaga";
    this.log.info({ id: s.id, ip: `${ip.endereco}:${ip.porta}` }, "número migrado para o IP");
    return s.id;
  }

  /** Laço do serviço: a cada 30 s tenta liberar quem espera; no intervalo configurado migra 1 número da fila. */
  iniciar(acoes: { aoLiberar: (id: string, temLogin: boolean) => Promise<void>; aoMigrar: (id: string) => Promise<void>; aoFaltarVaga?: (qtd: number) => Promise<void> }) {
    let avisouFalta = 0;
    const tick = async () => {
      try {
        await this.reavaliarAguardando(acoes.aoLiberar);
        // Alerta ao Super Admin (no máximo 1 a cada 6 h) quando há número esperando vaga
        const esperando = await prisma.whatsappSessao.count({ where: { aguardandoIp: true, bloqueada: false } });
        if (esperando > 0 && acoes.aoFaltarVaga && Date.now() - avisouFalta > 6 * 3600_000) { avisouFalta = Date.now(); await acoes.aoFaltarVaga(esperando); }
        const cfg = await prisma.configVenda.findUnique({ where: { id: "config" }, select: { ipsIntervaloMigracaoMin: true } });
        const intervalo = (cfg?.ipsIntervaloMigracaoMin ?? 3) * 60_000;
        if (Date.now() - this.ultimaMigracao >= intervalo) {
          const r = await this.migrarUm();
          if (r && r !== "sem-vaga") { this.ultimaMigracao = Date.now(); await acoes.aoMigrar(r); }
        }
      } catch (e) { this.log.error({ e }, "falha no laço dos IPs"); }
    };
    const t = setInterval(() => void tick(), 30_000);
    t.unref?.();
    return () => clearInterval(t);
  }
}
