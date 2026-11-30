// GET /api/importacoes/:id/nao-importados — planilha (CSV) com os números que não têm WhatsApp e ficaram de fora (decisão #213).
import { Cargo, prisma } from "@filapro/db";
import { obterSessao } from "@/lib/auth/session";
import { motivoSemAcesso } from "@/lib/auth/acesso";

export const dynamic = "force-dynamic";

const campo = (v: string) => `"${String(v ?? "").replace(/"/g, '""')}"`;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await obterSessao();
  if (!s || s.precisaTrocar || motivoSemAcesso(s)) return new Response("Não autorizado", { status: 401 });
  const j = await prisma.importacaoLeads.findUnique({ where: { id } });
  if (!j || (j.atorId !== s.usuario.id && s.usuario.cargo !== Cargo.SUPERADMIN)) return new Response("Não encontrado", { status: 404 });
  const lista = ((j.resultado as { listaSemWhatsapp?: { nome: string; telefone: string }[] } | null)?.listaSemWhatsapp ?? []);
  const linhas = ["Nome;Telefone;Motivo", ...lista.map((l) => [campo(l.nome), campo(`+${l.telefone}`), campo("Sem WhatsApp")].join(";"))];
  return new Response("\uFEFF" + linhas.join("\r\n") + "\r\n", {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="leads-sem-whatsapp.csv"`, "cache-control": "no-store" },
  });
}
