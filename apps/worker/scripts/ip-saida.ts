// Mostra por qual IP o proxy da Plataforma sai, ao lado do IP da VPS — roda na VPS: bash deploy/ip-saida.sh
// SOMENTE LEITURA. NUNCA mostra usuário nem senha do proxy.
import https from "node:https";
import { HttpsProxyAgent } from "https-proxy-agent";
import { prisma, TipoIp } from "@filapro/db";
import { descriptografar } from "@filapro/ia";

const ok = (t: string) => console.log(`  ✅ ${t}`);
const erro = (t: string) => console.log(`  ❌ ${t}`);
const info = (t: string) => console.log(`  • ${t}`);

/** Pergunta ao ipify qual é o IP de quem chamou (pelo proxy, se houver agente). */
function lerIp(agente?: https.Agent): Promise<string> {
  return new Promise((resolve) => {
    const req = https.get("https://api.ipify.org", { agent: agente, timeout: 15_000 }, (r) => {
      let corpo = "";
      r.on("data", (d) => (corpo += d));
      r.on("end", () => resolve(r.statusCode === 200 ? corpo.trim() : ""));
    });
    req.on("timeout", () => { req.destroy(); resolve(""); });
    req.on("error", () => resolve(""));
  });
}

async function main() {
  console.log("\n=== IP de saída do WhatsApp — FilaPro Leads ===\n");
  const cfg = await prisma.configVenda.findUnique({ where: { id: "config" }, select: { ipPlataformaModo: true } });
  info(`Fase do IP da Plataforma: ${cfg?.ipPlataformaModo ?? "DESLIGADO"}`);

  const ip = await prisma.ipWhatsapp.findFirst({ where: { tipo: TipoIp.PLATAFORMA, ativo: true } });
  if (!ip) { erro("Nenhum IP da Plataforma ativo cadastrado."); return; }
  info(`Proxy cadastrado: ${ip.endereco}:${ip.porta}`);

  const ipVps = await lerIp();
  info(`IP da VPS: ${ipVps || "(não consegui ler)"}`);

  const senha = ip.senha ? descriptografar(ip.senha) : "";
  const auth = ip.usuario || senha ? `${encodeURIComponent(ip.usuario)}:${encodeURIComponent(senha)}@` : "";
  const ipProxy = await lerIp(new HttpsProxyAgent(`http://${auth}${ip.endereco}:${ip.porta}`) as unknown as https.Agent);
  info(`IP pelo proxy: ${ipProxy || "(FALHOU: o proxy não respondeu)"}`);

  if (!ipProxy) erro("O proxy não respondeu (endereço, porta, usuário/senha ou saldo).");
  else if (ipProxy === ipVps) erro("O IP pelo proxy é o mesmo da VPS: o proxy não está mudando o IP.");
  else ok("O proxy sai por outro IP, diferente da VPS.");

  const s = await prisma.whatsappSessao.findUnique({ where: { id: "plataforma" }, select: { status: true, atualizadoEm: true } });
  if (s) info(`Número da Plataforma: ${s.status} (atualizado em ${s.atualizadoEm.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })})`);
  console.log("");
}

main().catch((e) => { console.log(`  ❌ Erro: ${e instanceof Error ? e.message : e}`); process.exitCode = 1; }).finally(() => prisma.$disconnect());
