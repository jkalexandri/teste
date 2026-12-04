// GET /api/leads/:id/foto — foto do perfil do WhatsApp do lead (decisão #283).
// Só o dono do lead, o Admin da mesma empresa ou o Super Admin veem. A foto vem da VPS.
import { NextResponse } from "next/server";
import { prisma, Cargo } from "@filapro/db";
import { sessaoDaRota } from "@/lib/auth/rota";
import { lerArquivoDoWorker } from "@/lib/worker";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await sessaoDaRota();
  if (!s || s.precisaTrocar) return NextResponse.json({ erro: "Acesso negado." }, { status: 403 });
  const l = await prisma.lead.findUnique({ where: { id }, select: { usuarioId: true, empresaId: true, fotoId: true } });
  const adminDaEmpresa = s.usuario.cargo === Cargo.ADMIN_EMPRESA && !!s.usuario.empresaId && l?.empresaId === s.usuario.empresaId;
  if (!l?.fotoId || (l.usuarioId !== s.usuario.id && s.usuario.cargo !== Cargo.SUPERADMIN && !adminDaEmpresa)) return NextResponse.json({ erro: "Não encontrado." }, { status: 404 });
  const r = await lerArquivoDoWorker(l.fotoId);
  if (!r?.body) return NextResponse.json({ erro: "Foto indisponível no momento." }, { status: 503 });
  return new Response(r.body, { headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=3600" } });
}
