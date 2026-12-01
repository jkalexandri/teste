// POST /api/campanhas/arquivo — envia o anexo da campanha (decisão #226). Existe para a tela poder mostrar a BARRA DE PROGRESSO
// do upload (uma ação do servidor não informa o andamento). Mesma regra e mesmas permissões de `enviarArquivo`.
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { recusarEmManutencao } from "@/lib/manutencao-rota";
import { atorCampanhas } from "@/lib/campanhas";
import { salvarAnexo } from "@/lib/anexo-campanha";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  // Fora do middleware (decisão #230): confere a manutenção aqui
  const man = await recusarEmManutencao();
  if (man) return man;
  let u;
  try { u = await atorCampanhas(); } catch { return NextResponse.json({ ok: false, mensagem: "Acesso negado." }, { status: 403 }); }
  const form = await req.formData().catch(() => null);
  const f = form?.get("arquivo");
  const r = await salvarAnexo(u.id, f instanceof File ? f : null);
  if (r.ok) revalidatePath("/arquivos");
  return NextResponse.json(r, { status: r.ok ? 200 : 400 });
}
