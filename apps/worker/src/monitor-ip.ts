// Monitor de bloqueio de IP (decisão #218). A cada 10 minutos testa se o WhatsApp ACEITA a conexão (WebSocket) pelo IP da VPS
// e por cada proxy configurado. Serve para separar "o IP foi recusado" de uma queda comum e avisar o Super Admin na hora.
// - 3 testes seguidos com problema (30 min) → alerta no celular/e-mail, com o que fazer; quando volta → avisa que voltou.
// - O resultado fica na tabela SaudeRede (a tela Número da plataforma mostra). Não há alerta repetido a cada teste.
import { request } from "node:https";
import type { Agent } from "node:https";
import type { Logger } from "pino";
import { prisma } from "@filapro/db";

export const INTERVALO_MONITOR_MS = 10 * 60_000;
export const FALHAS_PARA_ALERTAR = 3;

export type Resultado = { ok: boolean; tipo: "ok" | "recusado" | "rede"; detalhe: string };
export type Alvo = { alvo: string; rotulo: string; agente?: Agent };

/** Pergunta ao ipify qual IP a internet enxerga nesta saída (pelo proxy, se houver agente). Devolve "" se não conseguir. Só leitura. */
export function lerIpReal(agente?: Agent, limiteMs = 12_000): Promise<string> {
  return new Promise((resolve) => {
    const req = request({ host: "api.ipify.org", path: "/", method: "GET", agent: agente, timeout: limiteMs }, (res) => {
      let corpo = "";
      res.on("data", (d) => { if (corpo.length < 64) corpo += d; });
      res.on("end", () => resolve(res.statusCode === 200 && /^[0-9a-fA-F.:]{3,45}$/.test(corpo.trim()) ? corpo.trim() : ""));
    });
    req.on("timeout", () => { req.destroy(); resolve(""); });
    req.on("error", () => resolve(""));
    req.end();
  });
}

/** Abre a conexão do WhatsApp (pedido de WebSocket) e confere a resposta: 101 = aceitou. Não envia nada além do pedido. */
export function testarWhatsapp(agente?: Agent, limiteMs = 15_000): Promise<Resultado> {
  return new Promise((resolve) => {
    let fim = false;
    const terminar = (r: Resultado) => { if (!fim) { fim = true; resolve(r); } };
    const req = request({
      host: "web.whatsapp.com", path: "/ws/chat", method: "GET", agent: agente, timeout: limiteMs,
      headers: { Connection: "Upgrade", Upgrade: "websocket", "Sec-WebSocket-Version": "13", "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==", Origin: "https://web.whatsapp.com" },
    });
    req.on("upgrade", (res, socket) => { socket.destroy(); terminar(res.statusCode === 101 ? { ok: true, tipo: "ok", detalhe: "101 Switching Protocols" } : { ok: false, tipo: "recusado", detalhe: `HTTP ${res.statusCode}` }); });
    req.on("response", (res) => { res.resume(); terminar({ ok: false, tipo: "recusado", detalhe: `HTTP ${res.statusCode}` }); });
    req.on("timeout", () => { terminar({ ok: false, tipo: "rede", detalhe: "sem resposta no tempo limite" }); req.destroy(); });
    req.on("error", (e: NodeJS.ErrnoException) => terminar({ ok: false, tipo: "rede", detalhe: e.code || "erro de conexão" }));
    req.end();
  });
}

type Opcoes = {
  alvos: () => Alvo[] | Promise<Alvo[]>;
  /** Mede o IP real da saída (decisão #413); sem isto o IP não é medido */
  lerIp?: (a: Alvo) => Promise<string>;
  testar?: (a: Alvo) => Promise<Resultado>;
  enviar?: (texto: string, chave?: string, tipoId?: string) => Promise<void>;
  agora?: () => Date;
};

export class MonitorIp {
  private laco: ReturnType<typeof setInterval> | null = null;
  private rodando = false;
  constructor(private log: Logger, private o: Opcoes) {}

  iniciar() {
    // Primeiro teste logo depois de ligar (com folga para as conexões subirem), depois a cada 10 minutos
    setTimeout(() => void this.verificar().catch((e) => this.log.error({ e }, "falha no monitor de IP")), 60_000).unref?.();
    this.laco = setInterval(() => void this.verificar().catch((e) => this.log.error({ e }, "falha no monitor de IP")), INTERVALO_MONITOR_MS);
    this.laco.unref?.();
  }
  parar() { if (this.laco) clearInterval(this.laco); this.laco = null; }

  /** Testa todas as saídas uma vez. */
  async verificar() {
    if (this.rodando) return;
    this.rodando = true;
    try {
      const alvos = await this.o.alvos();
      for (const a of alvos) await this.verificarAlvo(a);
      // Saídas que deixaram de existir (proxy removido) saem da tela
      await prisma.saudeRede.deleteMany({ where: { alvo: { notIn: alvos.map((a) => a.alvo) } } });
    } finally { this.rodando = false; }
  }

  private async verificarAlvo(a: Alvo) {
    const agora = this.o.agora?.() ?? new Date();
    const r = await (this.o.testar ?? ((x) => testarWhatsapp(x.agente)))(a);
    const ipLido = this.o.lerIp ? await this.o.lerIp(a).catch(() => "") : "";
    const antes = await prisma.saudeRede.findUnique({ where: { alvo: a.alvo } });
    const ipReal = ipLido || antes?.ipReal || ""; // se esta medição falhar, mantém a última conhecida
    const falhas = r.ok ? 0 : (antes?.falhasSeguidas ?? 0) + 1;
    const mudou = !antes || antes.ok !== r.ok;
    let alertadoEm = antes?.alertadoEm ?? null;
    if (!r.ok && falhas >= FALHAS_PARA_ALERTAR && !alertadoEm) {
      alertadoEm = agora;
      await this.avisar(textoProblema(a.rotulo, r));
    } else if (r.ok && alertadoEm) {
      alertadoEm = null;
      await this.avisar(`✅ A conexão com o WhatsApp voltou ao normal (${a.rotulo}).`);
    }
    await prisma.saudeRede.upsert({
      where: { alvo: a.alvo },
      create: { alvo: a.alvo, ipReal, ok: r.ok, tipo: r.tipo, detalhe: r.detalhe, falhasSeguidas: falhas, alertadoEm, verificadoEm: agora, mudouEm: agora },
      update: { ipReal, ok: r.ok, tipo: r.tipo, detalhe: r.detalhe, falhasSeguidas: falhas, alertadoEm, verificadoEm: agora, ...(mudou ? { mudouEm: agora } : {}) },
    });
    if (!r.ok) this.log.warn({ alvo: a.alvo, tipo: r.tipo, detalhe: r.detalhe, falhas }, "teste de conexão com o WhatsApp falhou");
  }

  // Tipo "ip-problema" do painel de Avisos (decisão #439): decide quem recebe no celular
  private async avisar(texto: string) { await this.o.enviar?.(texto, undefined, "ip-problema").catch((e) => this.log.warn({ e }, "alerta do monitor de IP não enviado")); }
}

/** Texto do alerta: o que aconteceu e o que fazer. */
export function textoProblema(rotulo: string, r: Resultado): string {
  if (r.tipo === "recusado") {
    return `🚫 O WhatsApp está RECUSANDO a conexão (${rotulo}: ${r.detalhe}) há 30 minutos. Pode ser bloqueio do IP.\nO que fazer: 1) peça à Hostinger para trocar o IP da VPS (ou ligue o proxy: manual do Super Admin → Proxy do WhatsApp); 2) depois confira em Número da plataforma → Conexão com o WhatsApp.`;
  }
  return `⚠️ Não consegui falar com o WhatsApp (${rotulo}: ${r.detalhe}) há 30 minutos. Pode ser a rede da VPS ou do proxy.\nO que fazer: confira a internet da VPS e o proxy (deploy/testar-proxy.sh). Se só este teste falha e as conexões estão normais, pode ignorar.`;
}
