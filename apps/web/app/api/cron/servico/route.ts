// GET /api/cron/servico — roda a cada 5 minutos (agendador da VPS: deploy/vigia-servico.sh — decisão #151).
// Avisa os Super Admins por e-mail quando o serviço 24/7 fica fora do ar (e quando volta). Protegido por CRON_SECRET.
import { NextResponse } from "next/server";
import { conferirServico } from "@/lib/alerta-servico";
import { prisma } from "@filapro/db";
import { limparTentativasVelhas } from "@/lib/auth/tentativas";
import { limparSenhasVelhas } from "@/lib/auth/cofre";
import { avisarPixParado } from "@/lib/pix-parado";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || req.headers.get("authorization") !== `Bearer ${segredo}`) {
    return NextResponse.json({ erro: "Não autorizado." }, { status: 401 });
  }
  // Limpeza (decisão #158): sessões vencidas há mais de 1 dia não servem para nada (só o hash do token fica guardado)
  const limpas = await prisma.sessao.deleteMany({ where: { expiraEm: { lt: new Date(Date.now() - 24 * 3600_000) } } }).then((r) => r.count).catch(() => 0);
  await limparSenhasVelhas().catch(() => undefined); // hashes das senhas do cofre com mais de 90 dias (decisão #214)
  const tentativasLimpas = await limparTentativasVelhas().catch(() => 0); // linhas de controle de login/recuperação com mais de 1 dia
  const pixParados = await avisarPixParado().catch(() => 0); // PIX manual aguardando há muito tempo (Módulo 3, B3)
  return NextResponse.json({ ...(await conferirServico()), sessoesLimpas: limpas, tentativasLimpas, pixParados });
}
