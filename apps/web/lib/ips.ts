// IPs (proxies) dos WhatsApp (decisão #320): validação, teste de conexão, leitura de linhas coladas e resumo para a tela.
import "server-only";
import net from "node:net";

export const TIPOS_IP = { INDIVIDUAL: "Individual", EMPRESA: "Empresa", SDR: "SDR" } as const;
export type TipoIpTxt = keyof typeof TIPOS_IP;

// A leitura de texto (endereço, porta e linha colada) mora em ips-texto.ts, que a tela também usa (decisão #356)
import { enderecoValido, lerLinhaIp, portaValida } from "./ips-texto";
export { enderecoValido, lerLinhaIp, portaValida };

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
