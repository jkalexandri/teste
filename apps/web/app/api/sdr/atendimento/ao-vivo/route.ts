// GET /api/sdr/atendimento/ao-vivo — fluxo em tempo real (Server-Sent Events) do Painel de Atendimento (decisão #317).
// O servidor confere o banco a cada 1 s e SÓ envia à tela quando algo mudou (mensagem nova, conversa que entra/sai, entrega).
// A conexão encerra sozinha em 25 min (o navegador reconecta); um sinal a cada 15 s mantém o caminho aberto.
import { obterSessao } from "@/lib/auth/session";
import { acessoDaSessao, motivoSemAcesso } from "@/lib/auth/acesso";
import { ehDonoDaConta } from "@/lib/upgrade";
import { atendimentosAoVivo } from "@/lib/sdr-atendimento";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function GET(req: Request) {
  const s = await obterSessao();
  if (!s || s.precisaTrocar || motivoSemAcesso(s) || !s.usuario.empresaId || !acessoDaSessao(s).sdr) return new Response("Acesso negado.", { status: 403 });
  const u = { empresaId: s.usuario.empresaId, id: s.usuario.id, dono: ehDonoDaConta(s.usuario) };
  const enc = new TextEncoder();
  let fechado = false;
  const stream = new ReadableStream({
    async start(controller) {
      const inicio = Date.now();
      let ultimo = "";
      let ciclos = 0;
      req.signal.addEventListener("abort", () => { fechado = true; });
      while (!fechado && Date.now() - inicio < 25 * 60_000) {
        try {
          const d = await atendimentosAoVivo(u);
          const chave = JSON.stringify({ ...d, em: "" });
          if (chave !== ultimo) { ultimo = chave; controller.enqueue(enc.encode(`data: ${JSON.stringify(d)}\n\n`)); }
          else if (++ciclos % 15 === 0) controller.enqueue(enc.encode(": sinal\n\n"));
        } catch { /* banco indisponível por instantes: tenta de novo no próximo ciclo */ }
        await espera(1000);
      }
      try { controller.close(); } catch { /* já fechado */ }
    },
    cancel() { fechado = true; },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store, no-transform", connection: "keep-alive", "x-accel-buffering": "no" } });
}
