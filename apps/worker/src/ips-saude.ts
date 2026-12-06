// Teste de saúde de um IP (proxy): pede um túnel HTTP CONNECT até o WhatsApp Web. Dá certo se o proxy responder 200.
// (Mesma regra do botão "Testar" da tela IPs — decisão #320.)
import net from "node:net";

export type TesteIp = { ok: boolean; erro: string };
export type DadosProxy = { endereco: string; porta: number; usuario: string; senha: string };

export function testarProxy(ip: DadosProxy, limiteMs = 8000): Promise<TesteIp> {
  return new Promise((resolve) => {
    let fim = false;
    const terminar = (ok: boolean, erro: string) => { if (fim) return; fim = true; sock.destroy(); resolve({ ok, erro }); };
    const sock = net.connect({ host: ip.endereco, port: ip.porta });
    sock.setTimeout(limiteMs, () => terminar(false, "Tempo esgotado: o IP não respondeu."));
    sock.on("error", (e) => terminar(false, e.message.includes("ECONNREFUSED") ? "Conexão recusada pelo IP." : "Não foi possível conectar ao IP."));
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
