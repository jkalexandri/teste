// Lista das conversas compartilhadas com o Admin da Empresa (decisão #371). Chamar esta lista é o que faz o tempo começar a contar.
import { NextResponse } from "next/server";
import { adminDasCompartilhadas, listarParaAdmin } from "@/lib/compartilhadas";

export const dynamic = "force-dynamic";

export async function GET() {
  const a = await adminDasCompartilhadas();
  if (!a) return NextResponse.json({ erro: "Acesso negado." }, { status: 403 });
  return NextResponse.json({ itens: await listarParaAdmin(a.empresaId) });
}
