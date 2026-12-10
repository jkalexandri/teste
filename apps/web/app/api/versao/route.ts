// GET /api/versao — identifica a montagem (build) do site que está no ar.
// A tela aberta no navegador compara este valor com o dela: se mudou, houve atualização e o aviso "Nova versão" aparece.
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    { build: process.env.NEXT_PUBLIC_BUILD ?? "", versao: process.env.NEXT_PUBLIC_VERSAO ?? "" },
    { headers: { "cache-control": "no-store" } },
  );
}
