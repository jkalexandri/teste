// GET /api/manutencao — o sistema está em atualização e em que ponto? (decisão #103). Usado pela tela de login e pela tela de manutenção.
import { NextResponse } from "next/server";
import { emManutencao, progressoManutencao } from "@/lib/manutencao";

export const dynamic = "force-dynamic";

export async function GET() {
  const manutencao = await emManutencao();
  return NextResponse.json({ manutencao, progresso: manutencao ? await progressoManutencao() : null }, { headers: { "cache-control": "no-store" } });
}
