// GET /api/importacoes/painel — importações do usuário ainda em andamento, para a lista no fim da tela Leads.
import { NextResponse } from "next/server";
import { obterSessao } from "@/lib/auth/session";
import { motivoSemAcesso } from "@/lib/auth/acesso";
import { painelImportacoes } from "@/lib/importacoes-painel";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await obterSessao();
  if (!s || s.precisaTrocar || motivoSemAcesso(s)) return NextResponse.json({ ok: false }, { status: 401 });
  return NextResponse.json({ ok: true, itens: await painelImportacoes(s.usuario.id) });
}
