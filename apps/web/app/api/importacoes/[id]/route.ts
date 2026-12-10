// GET /api/importacoes/:id — andamento e relatório da importação de leads com teste de WhatsApp (decisão #213).
import { NextResponse } from "next/server";
import { prisma, Cargo } from "@filapro/db";
import { obterSessao } from "@/lib/auth/session";
import { motivoSemAcesso } from "@/lib/auth/acesso";
import { painelImportacoes } from "@/lib/importacoes-painel";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await obterSessao();
  if (!s || s.precisaTrocar || motivoSemAcesso(s)) return NextResponse.json({ ok: false }, { status: 401 });
  const j = await prisma.importacaoLeads.findUnique({ where: { id } });
  if (!j || (j.atorId !== s.usuario.id && s.usuario.cargo !== Cargo.SUPERADMIN)) return NextResponse.json({ ok: false }, { status: 404 });
  // A lista de quem ficou de fora vai só no download (não pesa na tela)
  const { listaSemWhatsapp, ...resultado } = (j.resultado ?? {}) as Record<string, unknown>;
  // Estimativa de tempo (só enquanto está em andamento): o popup da tela de importação usa
  const estimativa = j.status === "VERIFICANDO" ? ((await painelImportacoes(j.atorId, j.id))[0]?.estimativa ?? null) : null;
  return NextResponse.json({
    ok: true, estimativa, liberados: j.liberados, pausada: j.pausada, id: j.id, status: j.status, origem: j.origem, total: j.total, verificados: j.verificados, invalidos: j.invalidos, erro: j.erro, aviso: j.aviso,
    resultado: j.resultado ? { ...resultado, temLista: Array.isArray(listaSemWhatsapp) && listaSemWhatsapp.length > 0 } : null,
  });
}
