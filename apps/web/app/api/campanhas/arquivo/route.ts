// POST /api/campanhas/arquivo — envia o anexo da campanha (decisão #226). Existe para a tela poder mostrar a BARRA DE PROGRESSO
// do upload (uma ação do servidor não informa o andamento). Mesma regra e mesmas permissões de `enviarArquivo`.
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { COOKIE_SESSAO } from "@/lib/auth/session";
import { MSG_MANUTENCAO, emManutencao, tokenDeSuperAdmin } from "@/lib/manutencao";
import { atorCampanhas } from "@/lib/campanhas";
import { salvarAnexo } from "@/lib/anexo-campanha";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  // Modo manutenção (decisão #103): esta rota não passa pelo middleware (decisão #230), então confere aqui, igual a ele:
  // só o Super Admin continua enviando durante a atualização.
  if (await emManutencao()) {
    const token = (await cookies()).get(COOKIE_SESSAO)?.value;
    if (!(await tokenDeSuperAdmin(token))) {
      return NextResponse.json({ ok: false, manutencao: true, mensagem: MSG_MANUTENCAO, erro: MSG_MANUTENCAO }, { status: 503, headers: { "x-manutencao": "1", "retry-after": "60" } });
    }
  }
  let u;
  try { u = await atorCampanhas(); } catch { return NextResponse.json({ ok: false, mensagem: "Acesso negado." }, { status: 403 }); }
  const form = await req.formData().catch(() => null);
  const f = form?.get("arquivo");
  const r = await salvarAnexo(u.id, f instanceof File ? f : null);
  if (r.ok) revalidatePath("/arquivos");
  return NextResponse.json(r, { status: r.ok ? 200 : 400 });
}
