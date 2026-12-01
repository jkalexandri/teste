// Proxy de saída das conexões do WhatsApp (decisão #217).
// Sem nenhuma configuração, tudo sai pelo IP da VPS, como sempre. Com proxy, o WhatsApp enxerga o IP do proxy:
//   PROXY_WHATSAPP         = endereço do proxy para TODOS os números      (ex.: socks5://usuario:senha@host:porta)
//   PROXY_WHATSAPP_SESSOES = JSON {"idDaSessão": "endereço", ...} para números específicos ("plataforma" = número da plataforma)
// Regras: o endereço da sessão vale mais que o geral; se só existir a lista, só os números dela usam proxy.
// As credenciais NUNCA vão para log nem tela: só aparece "host:porta". Proxy inválido = erro claro ao ligar o serviço.
// Com proxy configurado e fora do ar, a conexão FALHA (não cai de volta para o IP da VPS): o número não "muda de IP" sozinho.
import type { Agent } from "node:https";
import { SocksProxyAgent } from "socks-proxy-agent";
import { HttpsProxyAgent } from "https-proxy-agent";

const PROTOCOLOS = ["socks5:", "socks5h:", "socks4:", "socks4a:", "http:", "https:"];

export type ProxyDaSessao = { agente: Agent; rotulo: string };

/** "host:porta" sem usuário e senha (seguro para log). */
export function rotuloDoProxy(endereco: string): string {
  try { const u = new URL(endereco); return `${u.protocol.replace(":", "")}://${u.hostname}:${u.port || "(padrão)"}`; } catch { return "(endereço inválido)"; }
}

/** Valida o endereço e devolve o URL. Lança erro SEM mostrar usuário/senha. */
export function validarProxy(endereco: string, de: string): URL {
  let u: URL;
  try { u = new URL(endereco); } catch { throw new Error(`${de}: endereço de proxy inválido (use, por exemplo, socks5://usuario:senha@host:porta).`); }
  if (!PROTOCOLOS.includes(u.protocol)) throw new Error(`${de}: protocolo "${u.protocol.replace(":", "")}" não é aceito (use socks5, socks5h, http ou https).`);
  if (!u.hostname) throw new Error(`${de}: faltou o endereço (host) do proxy.`);
  return u;
}

function criarAgente(u: URL): Agent {
  return (u.protocol.startsWith("socks") ? new SocksProxyAgent(u) : new HttpsProxyAgent(u)) as unknown as Agent;
}

export class ProxiesWhatsapp {
  private geral: URL | null = null;
  private porSessao = new Map<string, URL>();
  private agentes = new Map<string, ProxyDaSessao>();

  /** `geral` e `sessoes` vêm das variáveis de ambiente (texto). Lança erro se algo estiver inválido. */
  constructor(geral?: string, sessoes?: string) {
    if (geral?.trim()) this.geral = validarProxy(geral.trim(), "PROXY_WHATSAPP");
    if (sessoes?.trim()) {
      let obj: unknown;
      try { obj = JSON.parse(sessoes); } catch { throw new Error('PROXY_WHATSAPP_SESSOES: precisa ser um JSON, ex.: {"plataforma":"socks5://usuario:senha@host:porta"}.'); }
      if (!obj || typeof obj !== "object" || Array.isArray(obj)) throw new Error("PROXY_WHATSAPP_SESSOES: precisa ser um objeto JSON {sessão: endereço}.");
      for (const [id, v] of Object.entries(obj as Record<string, unknown>)) {
        if (typeof v !== "string") throw new Error(`PROXY_WHATSAPP_SESSOES: o valor de "${id}" precisa ser um texto.`);
        this.porSessao.set(id, validarProxy(v.trim(), `PROXY_WHATSAPP_SESSOES (${id})`));
      }
    }
  }

  /** Há algum proxy configurado? */
  get ativo() { return !!this.geral || this.porSessao.size > 0; }

  /** Resumo seguro (sem credenciais) para o log de inicialização. */
  resumo() {
    return { geral: this.geral ? rotuloDoProxy(this.geral.href) : null, sessoes: [...this.porSessao.keys()].length };
  }

  /** Todos os proxies distintos configurados (para o monitor testar cada um). */
  todos(): ProxyDaSessao[] {
    const urls = new Map<string, URL>();
    if (this.geral) urls.set(this.geral.href, this.geral);
    for (const u of this.porSessao.values()) urls.set(u.href, u);
    return [...urls.values()].map((u) => this.agenteDe(u));
  }

  private agenteDe(u: URL): ProxyDaSessao {
    let p = this.agentes.get(u.href);
    if (!p) { p = { agente: criarAgente(u), rotulo: rotuloDoProxy(u.href) }; this.agentes.set(u.href, p); }
    return p;
  }

  /** O proxy desta sessão, ou null (sai pelo IP da VPS). O agente é reaproveitado entre as reconexões. */
  para(sessaoId: string): ProxyDaSessao | null {
    const u = this.porSessao.get(sessaoId) ?? this.geral;
    return u ? this.agenteDe(u) : null;
  }
}
