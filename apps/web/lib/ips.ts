// IPs (proxies) dos WhatsApp (decisão #320): validação, teste de conexão, leitura de linhas coladas e resumo para a tela.
import "server-only";
import net from "node:net";

export const TIPOS_IP = { INDIVIDUAL: "Individual", EMPRESA: "Empresa", SDR: "SDR" } as const;
export type TipoIpTxt = keyof typeof TIPOS_IP;

const REGEX_HOST = /^(?:\d{1,3}(?:\.\d{1,3}){3}|[a-zA-Z0-9]([a-zA-Z0-9.-]{0,251}[a-zA-Z0-9])?)$/;
export const enderecoValido = (e: string) => REGEX_HOST.test(e) && e.length <= 253;
export const portaValida = (p: number) => Number.isInteger(p) && p >= 1 && p <= 65535;

/** Uma linha colada: "ip:porta:usuario:senha" ou "usuario:senha@ip:porta" (usuário e senha são opcionais). */
export function lerLinhaIp(linha: string): { endereco: string; porta: number; usuario: string; senha: string } | null {
  const t = linha.trim();
  if (!t) return null;
  let m: RegExpMatchArray | null;
  if (t.includes("@")) {
    m = t.match(/^(?:([^:@]*):?([^@]*)@)?([^:@\s]+):(\d{1,5})$/);
    if (!m) return null;
    const r = { endereco: m[3]!, porta: Number(m[4]), usuario: m[1] ?? "", senha: m[2] ?? "" };
    return enderecoValido(r.endereco) && portaValida(r.porta) ? r : null;
  }
  const p = t.split(":");
  if (p.length < 2 || p.length > 4) return null;
  const r = { endereco: p[0]!.trim(), porta: Number(p[1]), usuario: (p[2] ?? "").trim(), senha: (p[3] ?? "").trim() };
  return enderecoValido(r.endereco) && portaValida(r.porta) ? r : null;
}

/** Testa o proxy: conecta e pede um túnel (HTTP CONNECT) até o WhatsApp Web. Dá certo se o proxy responder 200. */
export function testarProxy(ip: { endereco: string; porta: number; usuario: string; senha: string }, limiteMs = 8000): Promise<{ ok: boolean; ms: number; erro: string }> {
  return new Promise((resolve) => {
    const ini = Date.now();
    let fim = false;
    const terminar = (ok: boolean, erro: string) => {
      if (fim) return;
      fim = true;
      sock.destroy();
      resolve({ ok, ms: Date.now() - ini, erro });
    };
    const sock = net.connect({ host: ip.endereco, port: ip.porta });
    sock.setTimeout(limiteMs, () => terminar(false, "Tempo esgotado: o IP não respondeu."));
    sock.on("error", (e) => terminar(false, e.message.includes("ECONNREFUSED") ? "Conexão recusada pelo IP." : e.message.includes("ENOTFOUND") ? "Endereço não encontrado." : "Não foi possível conectar ao IP."));
    sock.on("connect", () => {
      const auth = ip.usuario || ip.senha ? `Proxy-Authorization: Basic ${Buffer.from(`${ip.usuario}:${ip.senha}`).toString("base64")}\r\n` : "";
      sock.write(`CONNECT web.whatsapp.com:443 HTTP/1.1\r\nHost: web.whatsapp.com:443\r\n${auth}\r\n`);
    });
    sock.once("data", (d) => {
      const linha = d.toString("latin1").split("\r\n")[0] ?? "";
      if (/^HTTP\/1\.\d 200/.test(linha)) terminar(true, "");
      else if (/ 407 /.test(linha)) terminar(false, "Usuário ou senha do proxy recusados (407).");
      else terminar(false, `O proxy respondeu: ${linha.slice(0, 60) || "resposta inesperada"}.`);
    });
  });
}
