// GET /api/planos — planos visíveis no popup do login (público).
import { NextResponse } from "next/server";
import { prisma } from "@filapro/db";
import { CAMPOS_PUBLICOS_PLANO } from "@/lib/planos";

export const dynamic = "force-dynamic";

export async function GET() {
  const [planos, config] = await Promise.all([
    prisma.plano.findMany({ where: { visivel: true }, orderBy: { ordem: "asc" } }),
    prisma.configVenda.findUnique({ where: { id: "config" } }),
  ]);
  return NextResponse.json({
    // Só os campos da lista fixa (B2): coluna nova do plano não vira pública sem querer
    planos: planos.map((p) => Object.fromEntries(CAMPOS_PUBLICOS_PLANO.map((c) => [c, (p as Record<string, unknown>)[c]]))),
    contatoPersonalizado: config?.contatoPersonalizado || "",
  });
}
