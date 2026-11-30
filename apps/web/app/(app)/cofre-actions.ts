"use server";

// Ações do cofre dos leads e da trava da tela Número da plataforma (decisão #214). Só o Super Admin.
import { revalidatePath } from "next/cache";
import { exigirSuperAdmin } from "@/lib/auth/exigir";
import { entrarNaPlataforma, entrarNoCofre, fecharCofre, pedirSenhaCofre, type RespostaCofre } from "@/lib/auth/cofre";

function atualizar() { revalidatePath("/", "layout"); }

export async function pedirSenhaLeads(): Promise<RespostaCofre> {
  const s = await exigirSuperAdmin();
  return pedirSenhaCofre(s.id, s.usuario);
}
export async function entrarLeads(senha: string): Promise<RespostaCofre> {
  const s = await exigirSuperAdmin();
  const r = await entrarNoCofre(s.id, s.usuario, String(senha ?? ""));
  if (r.ok) atualizar();
  return r;
}
export async function fecharLeads(): Promise<RespostaCofre> {
  const s = await exigirSuperAdmin();
  await fecharCofre(s.id, s.usuario);
  atualizar();
  return { ok: true, mensagem: "Acesso fechado." };
}
export async function entrarPlataforma(senha: string): Promise<RespostaCofre> {
  const s = await exigirSuperAdmin();
  const r = await entrarNaPlataforma(s.id, s.usuario, String(senha ?? ""));
  if (r.ok) atualizar();
  return r;
}
