// Desligar a cobrança automática pelo link do e-mail (Módulo 3, item M8; decisão #273): vale para quem não consegue entrar
// (plano vencido). O token do link de renovação identifica a conta; só desliga (nunca liga nem cobra).
import { NextResponse } from "next/server";
import { prisma } from "@filapro/db";
import { limitarPorIp } from "@/lib/limite-acesso";
import { desligarAssinatura } from "@/lib/assinatura";

export async function POST(req: Request) {
  // Mesmo limite do link de renovação: 10 por hora por endereço de internet
  const limite = await limitarPorIp("desligar-cobranca", 10, 3600_000);
  if (limite) return limite;
  const c = await req.json().catch(() => ({}));
  const token = String(c.token || "");
  const empresa = token ? await prisma.empresa.findUnique({ where: { tokenRenovacao: token } }) : null;
  if (!empresa) return NextResponse.json({ ok: false, mensagem: "Link inválido ou já utilizado." }, { status: 404 });
  const r = await desligarAssinatura(empresa.id, null, "você pediu o desligamento pelo link enviado por e-mail");
  return NextResponse.json(r, { status: r.ok || /já está desligada/.test(r.mensagem) ? 200 : 502 });
}
