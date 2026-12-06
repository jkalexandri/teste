// GET /api/sdr/atendimento — conversas do SDR em atendimento agora (painel em tempo real, decisão #317).
import { NextResponse } from "next/server";
import { obterSessao } from "@/lib/auth/session";
import { acessoDaSessao, motivoSemAcesso } from "@/lib/auth/acesso";
import { ehDonoDaConta } from "@/lib/upgrade";
import { atendimentosAoVivo } from "@/lib/sdr-atendimento";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await obterSessao();
  if (!s || s.precisaTrocar || motivoSemAcesso(s) || !s.usuario.empresaId || !acessoDaSessao(s).sdr) return NextResponse.json({ erro: "Acesso negado." }, { status: 403 });
  const dados = await atendimentosAoVivo({ empresaId: s.usuario.empresaId, id: s.usuario.id, dono: ehDonoDaConta(s.usuario) });
  return NextResponse.json(dados, { headers: { "cache-control": "no-store" } });
}
