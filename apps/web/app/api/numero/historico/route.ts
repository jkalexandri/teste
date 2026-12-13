// GET /api/numero/historico?sessaoId=… — histórico resumido do número para o popup do painel de saúde (decisão #417).
// Dono do espaço, admin da mesma empresa (SDR) ou Super Admin. O usuário comum só vê o que é do próprio uso.
import { NextResponse } from "next/server";
import { prisma, Cargo } from "@filapro/db";
import { obterSessao } from "@/lib/auth/session";
import { historicoDoEspaco } from "@/lib/memoria-numero";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const sessao = await obterSessao();
  if (!sessao || sessao.precisaTrocar) return NextResponse.json({ ok: false }, { status: 401 });
  const u = sessao.usuario;
  const id = new URL(req.url).searchParams.get("sessaoId") ?? "";
  const esp = id ? await prisma.whatsappSessao.findUnique({ where: { id }, select: { usuarioId: true, usuario: { select: { empresaId: true } } } }) : null;
  if (!esp) return NextResponse.json({ ok: false, mensagem: "Número não encontrado." }, { status: 404 });
  const superAdmin = u.cargo === Cargo.SUPERADMIN;
  const permitido = superAdmin || esp.usuarioId === u.id || (u.cargo === Cargo.ADMIN_EMPRESA && !!u.empresaId && u.empresaId === esp.usuario?.empresaId);
  if (!permitido) return NextResponse.json({ ok: false }, { status: 403 });
  const h = await historicoDoEspaco(id, u.id, superAdmin);
  return NextResponse.json({ ok: true, historico: h });
}
