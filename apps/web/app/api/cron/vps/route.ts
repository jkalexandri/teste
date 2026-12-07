// POST /api/cron/vps — relatório da VPS a cada 15 minutos (deploy/vigia-vps.sh — decisão #171). Protegido por CRON_SECRET.
// Recebe só códigos, níveis e um valor curto de cada verificação; o site decide quando avisar os Super Admins por e-mail.
import { NextResponse } from "next/server";
import { processarRelatorio, guardarMedidas, type ItemRelatorio } from "@/lib/alerta-vps";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || req.headers.get("authorization") !== `Bearer ${segredo}`) {
    return NextResponse.json({ erro: "Não autorizado." }, { status: 401 });
  }
  const corpo = (await req.json().catch(() => null)) as { itens?: unknown; medidas?: unknown } | null;
  if (!corpo || !Array.isArray(corpo.itens) || corpo.itens.length > 50) {
    return NextResponse.json({ erro: "Relatório inválido." }, { status: 400 });
  }
  const itens: ItemRelatorio[] = corpo.itens
    .filter((i): i is Record<string, unknown> => !!i && typeof i === "object")
    .map((i) => ({ id: String(i.id ?? ""), nivel: i.nivel as ItemRelatorio["nivel"], valor: typeof i.valor === "string" ? i.valor : undefined, em: typeof i.em === "number" && Number.isFinite(i.em) && i.em > 1_500_000_000 && i.em < Date.now() / 1000 + (i.id === "certificado" ? 800 * 86400 : 86400) ? Math.round(i.em) : undefined })); // certificado: "em" é a data de vencimento (futuro); nos demais é quando a rotina rodou
  await guardarMedidas(corpo.medidas); // CPU/RAM/disco em % (opcional: vigia antigo não manda)
  // Envio leve de 1 em 1 minuto (deploy/vigia-medidas.sh): só medidas, sem itens — não conta como relatório completo
  if (corpo.itens.length === 0 && corpo.medidas) return NextResponse.json({ acao: "medidas" });
  return NextResponse.json(await processarRelatorio(itens));
}
