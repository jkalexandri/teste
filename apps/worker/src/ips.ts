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
import { prisma, TipoIp, ModoIpPlataforma, Cargo, type Prisma, type IpWhatsapp } from "@filapro/db";
import { descriptografar } from "@filapro/ia/src/cripto.ts";
import { testarProxy, type DadosProxy, type TesteIp } from "./ips-saude.js";

export const MSG_AGUARDANDO_IP = "Aguardando liberação de IP. Você será avisado.";
export const MSG_IP_LIBERADO = "IP liberado. Toque em Conectar para ler o QR Code.";
const PLATAFORMA = "plataforma";
/** Legado que conta para a migração: tem login salvo e não é do Super Admin (o resolver nunca dá IP do gestor a ele). */
const LEGADO_REAL: Prisma.WhatsappSessaoWhereInput = { ipLegado: true, bloqueada: false, creds: { not: null }, usuario: { is: { cargo: { not: Cargo.SUPERADMIN } } } };

export const MSG_SEM_IP_TROCA = "Troca de IP aguardando IP livre. Você será avisado.";
/** IP da Plataforma (decisão #368): a fase pede o proxy, mas ele não está cadastrado/ativo. Nunca cai de volta no IP da VPS. */
export const MSG_SEM_IP_PLATAFORMA = "Aguardando o IP da Plataforma. Você será avisado.";
const NOME_FASE: Record<ModoIpPlataforma, string> = { DESLIGADO: "Desligado", PLATAFORMA: "Plataforma", USUARIOS: "Usuários" };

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
  /** Fase do IP da Plataforma lida do banco (guardada por 5 s para não consultar a cada conexão) */
  private fase: { valor: ModoIpPlataforma; em: number } | null = null;
  /** Última fase vista pelo laço: quando muda, reconecta o número da Plataforma e/ou enfileira a troca dos clientes */
  private ultimaFase: ModoIpPlataforma | null = null;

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

  /** Fase do IP da Plataforma (decisão #368). `forcar` ignora a guarda de 5 s. */
  async faseDaPlataforma(forcar = false): Promise<ModoIpPlataforma> {
    if (!forcar && this.fase && Date.now() - this.fase.em < 5_000) return this.fase.valor;
    const cfg = await prisma.configVenda.findUnique({ where: { id: "config" }, select: { ipPlataformaModo: true } });
    this.fase = { valor: cfg?.ipPlataformaModo ?? ModoIpPlataforma.DESLIGADO, em: Date.now() };
    return this.fase.valor;
  }

  /** Esquece a fase guardada (usado depois de mudar a fase e nos testes). */
  esquecerFase() { this.fase = null; }

  /** Conexão pelo proxy da Plataforma. Sem o IP cadastrado e ativo, espera (não cai no IP da VPS). */
  private async pelaPlataforma(): Promise<ResultadoIp> {
    const ip = await prisma.ipWhatsapp.findFirst({ where: { tipo: TipoIp.PLATAFORMA, ativo: true } });
    return ip ? this.agenteDe(ip) : { aguardando: MSG_SEM_IP_PLATAFORMA };
  }

  /** O modo com IPs liga quando o 1º IP ativo é cadastrado: os números já conectados nessa hora viram "legado" (seguem no IP da VPS até migrar). */
  async ativarModo(): Promise<boolean> {
    if (this.modo.ligado) return true;
    if (Date.now() - this.modo.em < 5_000) return false;
    this.modo.em = Date.now();
    const cfg = await prisma.configVenda.findUnique({ where: { id: "config" }, select: { ipsAtivadoEm: true } });
    if (cfg?.ipsAtivadoEm) return (this.modo.ligado = true);
    if ((await prisma.ipWhatsapp.count({ where: { ativo: true, tipo: { not: TipoIp.PLATAFORMA } } })) === 0) return false; // o IP da Plataforma não conta como "1º IP"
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
  private atribuir(s: SessaoParaIp, condicao?: Prisma.WhatsappSessaoWhereInput): Promise<IpWhatsapp | null> {
    return this.emSerie(async () => {
      // Migração dos legados (decisão #437): confere de novo, já na vez da fila, se o número ainda é legado com login e
      // desbloqueado. Quem desconectou ou foi bloqueado depois da leitura da fila não pega vaga nem é reconectado.
      if (condicao && !(await prisma.whatsappSessao.findFirst({ where: { id: s.id, ...condicao }, select: { id: true } }))) return null;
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
    // Interruptor (decisão #412): Vermelho = todos no IP da VPS; Verde = a Plataforma usa o IP dela e cada cliente o IP que o gestor deu a ele;
    // Verde + "todos no IP da Plataforma" (fase USUARIOS) = todos os números de clientes usam o proxy da Plataforma, sem limite de vagas
    const fase = await this.faseDaPlataforma();
    if (fase === ModoIpPlataforma.DESLIGADO) return "padrao";
    if (id === PLATAFORMA) return this.pelaPlataforma();
    if (fase === ModoIpPlataforma.USUARIOS) {
      const c = await this.lerSessao(id);
      if (c && c.usuarioId && !c.bloqueada && c.usuario?.cargo !== "SUPERADMIN") return this.pelaPlataforma();
    }
    // Liga o modo antes de ler o número: assim quem já estava conectado vira "legado" a tempo
    if (!(await this.ativarModo())) return "padrao";
    const s = await this.lerSessao(id);
    if (!s || !s.usuarioId || s.bloqueada || s.usuario?.cargo === "SUPERADMIN") return "padrao";
    if (s.ipLegado) return "padrao"; // já conectado antes: migra aos poucos
    let ip = s.ipId ? await prisma.ipWhatsapp.findUnique({ where: { id: s.ipId } }) : null;
    if (!ip || !ip.ativo) ip = await this.atribuir(s as SessaoParaIp);
    if (ip?.quedaConfirmadaEm) return { aguardando: await this.mensagemTroca(id) }; // IP caiu: espera a vez da troca
    if (!ip && s.creds) {
      // Número que já funcionava (decisão #412): sem vaga, segue no IP da VPS e entra na fila para migrar quando houver vaga
      await prisma.whatsappSessao.update({ where: { id }, data: { ipLegado: true, migrarIp: true, aguardandoIp: false, ipId: null } });
      this.log.warn({ id }, "sem vaga de IP: número segue no IP da VPS até ter vaga");
      return "padrao";
    }
    if (!ip) {
      await prisma.whatsappSessao.update({ where: { id }, data: { aguardandoIp: true, ipId: null } });
      if (!s.aguardandoIp) await this.avisarDono(id, "⏳ Seu WhatsApp aguarda liberação de IP. Avisaremos quando liberar.");
      this.log.warn({ id }, "sem vaga de IP: número aguardando liberação");
      return "aguardando";
    }
    return this.agenteDe(ip);
  }

  /** Saídas dos IPs cadastrados (Plataforma e clientes) para o monitor de 10 minutos medir (decisão #413). Chave: "ip:<id>". */
  async alvosDoMonitor(): Promise<{ alvo: string; rotulo: string; agente: Agent }[]> {
    const ips = await prisma.ipWhatsapp.findMany({ where: { ativo: true }, orderBy: { criadoEm: "asc" } });
    return ips.map((ip) => ({ alvo: `ip:${ip.id}`, rotulo: ip.tipo === TipoIp.PLATAFORMA ? `IP da Plataforma ${ip.endereco}:${ip.porta}` : `IP ${ip.endereco}:${ip.porta}`, agente: this.agenteDe(ip).agente }));
  }

  /** Libera a vaga quando o número é desconectado de vez (o próximo que conectar escolhe o IP de novo). */
  async liberar(id: string) {
    await prisma.whatsappSessao.updateMany({ where: { id }, data: { ipId: null, aguardandoIp: false, ipLegado: false, migrarIp: false, trocaIp: false } });
  }

  /** Números esperando vaga: tenta de novo. Chama `aoLiberar` para os que ganharam IP. */
  async reavaliarAguardando(aoLiberar: (id: string, temLogin: boolean) => Promise<void>) {
    // Vermelho: ninguém usa os IPs, então ninguém espera vaga
    const faseAtual = await this.faseDaPlataforma();
    if (faseAtual === ModoIpPlataforma.DESLIGADO) return 0;
    // "Todos no IP da Plataforma": sem vagas — quem esperava vaga do gestor conecta pelo proxy
    if (faseAtual === ModoIpPlataforma.USUARIOS) {
      const parados = await prisma.whatsappSessao.findMany({ where: { aguardandoIp: true, bloqueada: false } });
      for (const s of parados) {
        await prisma.whatsappSessao.update({ where: { id: s.id }, data: { aguardandoIp: false, ipId: null } });
        await aoLiberar(s.id, !!s.creds);
      }
      return parados.length;
    }
    if (!(await this.ativarModo())) return 0;
    const espera = await prisma.whatsappSessao.findMany({ where: { aguardandoIp: true, bloqueada: false }, include: { usuario: { select: { empresaId: true, cargo: true, empresa: { select: { modulo: true } } } } } });
    let liberados = 0;
    for (const s of espera) {
      const ip = await this.atribuir(s as SessaoParaIp);
      if (!ip) continue;
      liberados++;
      this.log.info({ id: s.id, ip: `${ip.endereco}:${ip.porta}` }, "número ganhou IP");
      await this.avisarDono(s.id, s.creds ? "✅ IP liberado. Reconectando seu WhatsApp." : "✅ IP liberado. Abra o FilaPro e toque em Conectar.");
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
        await this.avisarDono(t.id, "⏳ Troca de IP aguardando IP livre. Avisaremos.");
        await this.registrar(`Troca de IP sem IP livre: o número ${t.numero ?? t.id} espera uma vaga (IP ${antes ? `${antes.endereco}:${antes.porta}` : "anterior"} caiu)`);
        return "sem-vaga";
      }
      await this.registrar(`Número ${t.numero ?? t.id} trocou de IP: ${antes ? `${antes.endereco}:${antes.porta}` : "—"} → ${novo.endereco}:${novo.porta}`);
      await this.avisarDono(t.id, "🔄 IP trocado. Reconectando seu WhatsApp.");
      await this.atualizarMensagens();
      return t.id;
    }
    // 2º: mudança de fase do IP da Plataforma (decisão #368): o número só reconecta; o resolver já escolhe o IP da fase nova
    const p = await prisma.whatsappSessao.findFirst({ where: { trocaPlataformaIp: true, bloqueada: false }, orderBy: { atualizadoEm: "asc" } });
    if (p) {
      await prisma.whatsappSessao.update({ where: { id: p.id }, data: { trocaPlataformaIp: false } });
      await this.registrar(`Número ${p.numero ?? p.id} reconectado para aplicar a fase do IP da Plataforma`);
      return p.id;
    }
    // No Vermelho ninguém usa os IPs; em "todos no IP da Plataforma" ninguém usa os do gestor: a migração dos legados espera
    if ((await this.faseDaPlataforma()) !== ModoIpPlataforma.PLATAFORMA) return null;
    // Só número com login e que não é do Super Admin (esse fica sempre no IP padrão): registro sem login não ocupa vaga.
    // Tenta um por um, do mais antigo ao mais novo: quem não tem vaga do tipo dele não trava a fila dos outros.
    const fila = await prisma.whatsappSessao.findMany({
      where: { ...LEGADO_REAL, migrarIp: true },
      orderBy: { atualizadoEm: "asc" },
      include: { usuario: { select: { empresaId: true, cargo: true, empresa: { select: { modulo: true } } } } },
    });
    for (const s of fila) {
      const ip = await this.atribuir(s as SessaoParaIp, { ...LEGADO_REAL, migrarIp: true });
      if (!ip) continue;
      this.log.info({ id: s.id, ip: `${ip.endereco}:${ip.porta}` }, "número migrado para o IP");
      return s.id;
    }
    return fila.length ? "sem-vaga" : null;
  }

  /**
   * Interruptor Ligado (decisão #437): número com login que ainda está no IP da VPS entra sozinho na fila da migração,
   * sem depender do botão "Migrar aos poucos". Cobre o IP cadastrado depois de o interruptor já estar ligado.
   * A troca continua aos poucos (1 número a cada intervalo, em migrarUm). Devolve quantos entraram na fila.
   */
  async enfileirarLegados(): Promise<number> {
    if ((await this.faseDaPlataforma()) !== ModoIpPlataforma.PLATAFORMA) return 0;
    if (!(await prisma.ipWhatsapp.count({ where: { ativo: true, tipo: { not: TipoIp.PLATAFORMA } } }))) return 0;
    const r = await prisma.whatsappSessao.updateMany({ where: { ...LEGADO_REAL, migrarIp: false }, data: { migrarIp: true } });
    if (r.count) this.log.info({ numeros: r.count }, "números no IP da VPS entraram na fila da migração");
    return r.count;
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
      ? `Trocando seu IP. Reconecta em ~${min} min.`
      : `Na fila para trocar de IP (nº ${pos + 1}). Reconecta em ~${min} min.`;
  }

  /** Atualiza o texto de quem espera a troca (a previsão muda a cada número que sai da fila). */
  async atualizarMensagens() {
    const fila = await prisma.whatsappSessao.findMany({ where: { trocaIp: true, bloqueada: false }, select: { id: true } });
    for (const x of fila) await prisma.whatsappSessao.update({ where: { id: x.id }, data: { erro: await this.mensagemTroca(x.id) } });
  }

  /** Testa cada IP ativo. Queda confirmada depois de ipsEsperaQuedaMin: os números dele entram na fila da troca (1 a cada intervalo). */
  async verificarIps(acoes: { aoCair: (id: string) => Promise<void>; aoVoltar: (id: string, temLogin: boolean) => Promise<void>; alerta?: (texto: string, chave?: string, tipoId?: string) => Promise<void> }) {
    // Sem o modo do gestor ligado, só o IP da Plataforma (se houver) é testado
    const gestorLigado = await this.ativarModo();
    const cfg = await prisma.configVenda.findUnique({ where: { id: "config" }, select: { ipsEsperaQuedaMin: true } });
    const espera = (cfg?.ipsEsperaQuedaMin ?? 5) * 60_000;
    const ips = await prisma.ipWhatsapp.findMany({ where: { ativo: true, ...(gestorLigado ? {} : { tipo: TipoIp.PLATAFORMA }) }, include: { sessoes: { select: { id: true, creds: true } } } });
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
              for (const x of ip.sessoes) { await this.avisarDono(x.id, "✅ Conexão normalizada. Reconectando."); await acoes.aoVoltar(x.id, !!x.creds); }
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
        const texto = ip.tipo === TipoIp.PLATAFORMA
          ? `O IP da Plataforma ${nome} caiu (${r.erro}). Quem usa esse IP fica sem conexão até ele voltar; nada cai de volta para o IP da VPS.`
          : `IP ${nome} caiu (${r.erro}). ${ids.length} número(s) serão trocados de IP, 1 a cada intervalo.`;
        await this.registrar(texto);
        // Tipo "ip-problema" do painel de Avisos (decisão #439): decide quem recebe no celular
        await acoes.alerta?.(texto, undefined, "ip-problema").catch(() => undefined);
        for (const id of ids) { await this.avisarDono(id, `🔄 ${await this.mensagemTroca(id)}`); await acoes.aoCair(id); }
      } else {
        await prisma.ipWhatsapp.update({ where: { id: ip.id }, data: { erro: r.erro, testadoEm: new Date() } });
      }
    }
  }

  /**
   * Mudança de fase do IP da Plataforma (decisão #368). A tela só grava a fase; aqui o serviço aplica:
   * o número da Plataforma reconecta na hora (é um só); os números de clientes entram na fila e trocam 1 a cada intervalo.
   * Na primeira leitura depois de ligar o serviço não há o que aplicar (tudo reconecta já pela fase atual).
   */
  async aplicarMudancaDeFase(reconectarPlataforma: (id: string) => Promise<void>) {
    const atual = await this.faseDaPlataforma(true);
    const antes = this.ultimaFase;
    this.ultimaFase = atual;
    if (antes === null || antes === atual) return;
    await this.registrar(`IP da Plataforma: fase ${NOME_FASE[antes]} → ${NOME_FASE[atual]}`);
    // A Plataforma só muda de IP quando liga ou desliga (Verde ↔ Vermelho); entre Verde e "todos no IP da Plataforma" ela segue no proxy
    if ((antes === ModoIpPlataforma.DESLIGADO) !== (atual === ModoIpPlataforma.DESLIGADO)) {
      const p = await prisma.whatsappSessao.findUnique({ where: { id: PLATAFORMA }, select: { creds: true } });
      if (p?.creds) await reconectarPlataforma(PLATAFORMA);
    }
    const clientes: Prisma.WhatsappSessaoWhereInput = { id: { not: PLATAFORMA }, usuarioId: { not: null }, bloqueada: false, creds: { not: null }, usuario: { is: { cargo: { not: Cargo.SUPERADMIN } } } };
    if (atual === ModoIpPlataforma.DESLIGADO) {
      // Vermelho: quem usava proxy (o do gestor ou o da Plataforma) volta ao IP da VPS, 1 a cada intervalo; as vagas ficam livres
      const noProxy = antes === ModoIpPlataforma.USUARIOS ? clientes : { ...clientes, ipId: { not: null } };
      const r = await prisma.whatsappSessao.updateMany({ where: noProxy, data: { trocaPlataformaIp: true } });
      await prisma.whatsappSessao.updateMany({ where: { id: { not: PLATAFORMA }, ipId: { not: null } }, data: { ipId: null, aguardandoIp: false } });
      this.log.info({ de: antes, numeros: r.count }, "Vermelho: números na fila para voltar ao IP da VPS");
      return;
    }
    if (atual === ModoIpPlataforma.USUARIOS || antes === ModoIpPlataforma.USUARIOS) {
      const r = await prisma.whatsappSessao.updateMany({ where: clientes, data: { trocaPlataformaIp: true } });
      this.log.info({ de: antes, para: atual, numeros: r.count }, "fase do IP da Plataforma mudou: números na fila para reconectar");
      return;
    }
    // Vermelho → Verde: cada cliente passa a usar o IP que o gestor dá a ele (só se já há IPs de clientes cadastrados)
    if (await prisma.ipWhatsapp.count({ where: { ativo: true, tipo: { not: TipoIp.PLATAFORMA } } })) {
      const r = await prisma.whatsappSessao.updateMany({ where: { ...clientes, ipId: null, ipLegado: false }, data: { trocaPlataformaIp: true } });
      const l = await prisma.whatsappSessao.updateMany({ where: { ipLegado: true, bloqueada: false }, data: { migrarIp: true } });
      this.log.info({ reconectar: r.count, legados: l.count }, "Verde: números na fila para passar aos IPs do gestor");
    }
  }

  /** Laço do serviço: a cada 30 s tenta liberar quem espera; no intervalo configurado migra 1 número da fila. */
  iniciar(acoes: { aoLiberar: (id: string, temLogin: boolean) => Promise<void>; aoMigrar: (id: string) => Promise<void>; aoFaltarVaga?: (qtd: number) => Promise<void>; aoCair?: (id: string) => Promise<void>; alerta?: (texto: string, chave?: string, tipoId?: string) => Promise<void> }) {
    let avisouFalta = 0; let ultimoTeste = 0;
    const tick = async () => {
      try {
        await this.aplicarMudancaDeFase(acoes.aoMigrar);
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
        await this.enfileirarLegados();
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
