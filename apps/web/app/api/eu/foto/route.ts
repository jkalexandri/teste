// GET /api/eu/foto — foto de perfil do próprio usuário (decisão #374). Só quem está logado vê a sua.
import { NextResponse } from "next/server";
import { prisma } from "@filapro/db";
import { sessaoDaRota } from "@/lib/auth/rota";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await sessaoDaRota();
  if (!s) return NextResponse.json({ erro: "Acesso negado." }, { status: 403 });
  const f = await prisma.fotoUsuario.findUnique({ where: { usuarioId: s.usuario.id } });
  if (!f) return NextResponse.json({ erro: "Sem foto." }, { status: 404 });
  return new Response(new Uint8Array(f.dados), { headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=86400" } });
}
