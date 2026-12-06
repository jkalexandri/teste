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
import { testarProxy, type DadosProxy, type TesteIp } from "./ips-saude.js";

export const MSG_AGUARDANDO_IP = "Aguardando liberação. Estamos preparando a sua conexão segura; você será avisado quando ela for liberada. Não precisa fazer nada.";
export const MSG_IP_LIBERADO = "Conexão segura liberada. Toque em Conectar para ler o QR Code.";
const PLATAFORMA = "plataforma";

export const MSG_SEM_IP_TROCA = "A troca de IP está esperando um IP livre. Estamos providenciando; você será avisado quando a conexão for refeita. Não precisa fazer nada.";

/** "aguardando" = sem vaga; { aguardando: msg } = espera com mensagem própria (troca de IP). */
export type ResultadoIp = "padrao" | "aguardando" | { aguardando: string } | { agente: Agent; rotulo: string };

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

  constructor(private log: Logger, private testar: (ip: DadosProxy) => Promise<TesteIp> = testarProxy,
    /** Aviso ao dono do número (WhatsApp pessoal pelo número da plataforma; Admin da Empresa também) — sempre ligado */
    private avisar: (donoId: string, texto: string) => Promise<unknown> = async () => undefined,
  ) {}

  /** Avisa o dono da sessão pelo WhatsApp; nunca interrompe a rotina se falhar. */
  private async avisarDono(sessaoId: string, texto: string) {
    const s = await prisma.whatsappSessao.findUnique({ where: { id: sessaoId }, select: { usuarioId: true } });
    if (s?.usuarioId) await this.avisar(s.usuarioId, texto).catch((e) => this.log.warn({ e }, "aviso de IP não enviado"));
  }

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
        prisma.whatsappSessao.update({ where: { id: s.id }, data: { ipId: ip.id, aguardandoIp: false, ipLegado: false, migrarIp: false, trocaIp: false } }),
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
    if (ip?.quedaConfirmadaEm) return { aguardando: await this.mensagemTroca(id) }; // IP caiu: espera a vez da troca
    if (!ip) {
      await prisma.whatsappSessao.update({ where: { id }, data: { aguardandoIp: true, ipId: null } });
      if (!s.aguardandoIp) await this.avisarDono(id, "⏳ Seu WhatsApp está aguardando liberação: estamos preparando a sua conexão segura. Você será avisado quando for liberada. Não precisa fazer nada.");
      this.log.warn({ id }, "sem vaga de IP: número aguardando liberação");
      return "aguardando";
    }
    return this.agenteDe(ip);
  }

  /** Libera a vaga quando o número é desconectado de vez (o próximo que conectar escolhe o IP de novo). */
  async liberar(id: string) {
    await prisma.whatsappSessao.updateMany({ where: { id }, data: { ipId: null, aguardandoIp: false, ipLegado: false, migrarIp: false, trocaIp: false } });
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
      await this.avisarDono(s.id, s.creds ? "✅ Sua conexão segura foi liberada. Seu WhatsApp está reconectando agora." : "✅ Sua conexão segura foi liberada. Abra o FilaPro Leads, toque em Conectar e leia o QR Code.");
      await aoLiberar(s.id, !!s.creds);
    }
    return liberados;
  }

  /** Migração gradual: passa UM número legado (já na fila) para um IP e pede a reconexão. Devolve o id, "sem-vaga" ou null (nada na fila). */
  async migrarUm(): Promise<string | "sem-vaga" | null> {
    // 1º a troca por queda de IP (mais urgente), 2º a migração gradual dos legados
    const t = await prisma.whatsappSessao.findFirst({
      where: { trocaIp: true, bloqueada: false }, orderBy: { id: "asc" },
      include: { usuario: { select: { empresaId: true, cargo: true, empresa: { select: { modulo: true } } } } },
    });
    if (t) {
      const antes = t.ipId ? await prisma.ipWhatsapp.findUnique({ where: { id: t.ipId } }) : null;
      await prisma.whatsappSessao.update({ where: { id: t.id }, data: { ipId: null } }); // nunca volta ao IP que caiu
      const novo = await this.atribuir(t as SessaoParaIp);
      if (!novo) {
        await prisma.whatsappSessao.update({ where: { id: t.id }, data: { trocaIp: false, aguardandoIp: true, erro: MSG_SEM_IP_TROCA } });
        await this.avisarDono(t.id, "⏳ A troca de IP do seu WhatsApp está esperando um IP livre. Estamos providenciando e você será avisado quando a conexão for refeita. Não precisa fazer nada.");
        await this.registrar(`Troca de IP sem IP livre: o número ${t.numero ?? t.id} espera uma vaga (IP ${antes ? `${antes.endereco}:${antes.porta}` : "anterior"} caiu)`);
        return "sem-vaga";
      }
      await this.registrar(`Número ${t.numero ?? t.id} trocou de IP: ${antes ? `${antes.endereco}:${antes.porta}` : "—"} → ${novo.endereco}:${novo.porta}`);
      await this.avisarDono(t.id, "🔄 Troca de IP concluída. Seu WhatsApp está reconectando agora e volta a funcionar em instantes.");
      await this.atualizarMensagens();
      return t.id;
    }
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

  private async registrar(texto: string) {
    await prisma.log.create({ data: { empresaId: null, usuarioId: null, quem: "Sistema", tipo: "WHATSAPP", texto: texto.slice(0, 500) } }).catch(() => undefined);
  }

  /** Texto para o usuário enquanto o IP dele caiu: troca em andamento ou posição na fila, com a previsão em minutos. */
  async mensagemTroca(id: string): Promise<string> {
    const [fila, cfg] = await Promise.all([
      prisma.whatsappSessao.findMany({ where: { trocaIp: true, bloqueada: false }, orderBy: { id: "asc" }, select: { id: true } }),
      prisma.configVenda.findUnique({ where: { id: "config" }, select: { ipsIntervaloMigracaoMin: true } }),
    ]);
    const pos = Math.max(0, fila.findIndex((x) => x.id === id));
    const min = Math.max(1, (pos + 1) * (cfg?.ipsIntervaloMigracaoMin ?? 3));
    return pos === 0
      ? `Refazendo a conexão com a troca de IP. Você será reconectado em cerca de ${min} minutos. Não precisa fazer nada.`
      : `Seu número está na fila para a troca de IP (posição ${pos + 1}). Você será reconectado em cerca de ${min} minutos. Não precisa fazer nada.`;
  }

  /** Atualiza o texto de quem espera a troca (a previsão muda a cada número que sai da fila). */
  async atualizarMensagens() {
    const fila = await prisma.whatsappSessao.findMany({ where: { trocaIp: true, bloqueada: false }, select: { id: true } });
    for (const x of fila) await prisma.whatsappSessao.update({ where: { id: x.id }, data: { erro: await this.mensagemTroca(x.id) } });
  }

  /** Testa cada IP ativo. Queda confirmada depois de ipsEsperaQuedaMin: os números dele entram na fila da troca (1 a cada intervalo). */
  async verificarIps(acoes: { aoCair: (id: string) => Promise<void>; aoVoltar: (id: string, temLogin: boolean) => Promise<void>; alerta?: (texto: string) => Promise<void> }) {
    if (!(await this.ativarModo())) return;
    const cfg = await prisma.configVenda.findUnique({ where: { id: "config" }, select: { ipsEsperaQuedaMin: true } });
    const espera = (cfg?.ipsEsperaQuedaMin ?? 5) * 60_000;
    const ips = await prisma.ipWhatsapp.findMany({ where: { ativo: true }, include: { sessoes: { select: { id: true, creds: true } } } });
    for (const ip of ips) {
      const r = await this.testar({ endereco: ip.endereco, porta: ip.porta, usuario: ip.usuario, senha: ip.senha ? descriptografar(ip.senha) : "" }).catch((e) => ({ ok: false, erro: String(e).slice(0, 100) }));
      const nome = `${ip.endereco}:${ip.porta}`;
      if (r.ok) {
        if (ip.quedaEm || ip.estado === "FALHA") {
          await prisma.ipWhatsapp.update({ where: { id: ip.id }, data: { estado: "OK", erro: "", testadoEm: new Date(), quedaEm: null, quedaConfirmadaEm: null } });
          if (ip.quedaEm) {
            await this.registrar(`IP ${nome} voltou${ip.quedaConfirmadaEm ? "; números que esperavam a troca voltam a conectar nele" : ""}`);
            if (ip.quedaConfirmadaEm) {
              // Quem ainda não tinha trocado de IP volta a conectar no mesmo
              const aindaLa = ip.sessoes.map((x) => x.id);
              await prisma.whatsappSessao.updateMany({ where: { id: { in: aindaLa }, trocaIp: true }, data: { trocaIp: false, erro: null } });
              for (const x of ip.sessoes) { await this.avisarDono(x.id, "✅ A conexão do seu WhatsApp normalizou. Ele está reconectando agora."); await acoes.aoVoltar(x.id, !!x.creds); }
            }
          }
        }
        continue;
      }
      if (!ip.quedaEm) {
        await prisma.ipWhatsapp.update({ where: { id: ip.id }, data: { quedaEm: new Date(), estado: "FALHA", erro: r.erro, testadoEm: new Date() } });
        this.log.warn({ ip: nome, erro: r.erro }, "IP sem resposta: esperando para confirmar a queda");
      } else if (!ip.quedaConfirmadaEm && Date.now() - ip.quedaEm.getTime() >= espera) {
        await prisma.ipWhatsapp.update({ where: { id: ip.id }, data: { quedaConfirmadaEm: new Date(), estado: "FALHA", erro: r.erro, testadoEm: new Date() } });
        const ids = ip.sessoes.map((x) => x.id);
        await prisma.whatsappSessao.updateMany({ where: { id: { in: ids }, bloqueada: false }, data: { trocaIp: true } });
        await this.atualizarMensagens();
        const texto = `IP ${nome} caiu (${r.erro}). ${ids.length} número(s) serão trocados de IP, 1 a cada intervalo.`;
        await this.registrar(texto);
        await acoes.alerta?.(texto).catch(() => undefined);
        for (const id of ids) { await this.avisarDono(id, `🔄 ${await this.mensagemTroca(id)}`); await acoes.aoCair(id); }
      } else {
        await prisma.ipWhatsapp.update({ where: { id: ip.id }, data: { erro: r.erro, testadoEm: new Date() } });
      }
    }
  }

  /** Laço do serviço: a cada 30 s tenta liberar quem espera; no intervalo configurado migra 1 número da fila. */
  iniciar(acoes: { aoLiberar: (id: string, temLogin: boolean) => Promise<void>; aoMigrar: (id: string) => Promise<void>; aoFaltarVaga?: (qtd: number) => Promise<void>; aoCair?: (id: string) => Promise<void>; alerta?: (texto: string) => Promise<void> }) {
    let avisouFalta = 0; let ultimoTeste = 0;
    const tick = async () => {
      try {
        // Saúde dos IPs a cada 60 s: queda confirmada → fila da troca
        if (Date.now() - ultimoTeste >= 60_000) {
          ultimoTeste = Date.now();
          await this.verificarIps({ aoCair: acoes.aoCair ?? (async () => undefined), aoVoltar: acoes.aoLiberar, alerta: acoes.alerta });
        }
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
