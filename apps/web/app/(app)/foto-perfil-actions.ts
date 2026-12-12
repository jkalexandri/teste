"use server";

// Foto de perfil do usuário (decisão #374): vale para todos os perfis (Individual, Usuário da equipe, Admin da Empresa e Super Admin).
import { revalidatePath } from "next/cache";
import { prisma } from "@filapro/db";
import { sessaoDaRota } from "@/lib/auth/rota";

type R = { ok: boolean; mensagem: string };
const MAX_BYTES = 300 * 1024; // o navegador já reduz a foto para ~256 px; isto é só uma trava

export async function salvarFotoPerfil(form: FormData): Promise<R> {
  const s = await sessaoDaRota();
  if (!s) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  const f = form.get("foto");
  if (!(f instanceof File) || f.size === 0) return { ok: false, mensagem: "Escolha uma foto." };
  if (f.size > MAX_BYTES) return { ok: false, mensagem: "Foto grande demais. Tente outra." };
  const dados = Buffer.from(await f.arrayBuffer());
  if (!(dados[0] === 0xff && dados[1] === 0xd8)) return { ok: false, mensagem: "Use uma foto JPG ou PNG." };
  await prisma.$transaction([
    prisma.fotoUsuario.upsert({ where: { usuarioId: s.usuario.id }, create: { usuarioId: s.usuario.id, dados }, update: { dados, criadoEm: new Date() } }),
    prisma.usuario.update({ where: { id: s.usuario.id }, data: { fotoEm: new Date() } }),
  ]);
  revalidatePath("/", "layout");
  return { ok: true, mensagem: "Foto atualizada." };
}

export async function removerFotoPerfil(): Promise<R> {
  const s = await sessaoDaRota();
  if (!s) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  await prisma.fotoUsuario.deleteMany({ where: { usuarioId: s.usuario.id } });
  await prisma.usuario.update({ where: { id: s.usuario.id }, data: { fotoEm: null } });
  revalidatePath("/", "layout");
  return { ok: true, mensagem: "Foto removida." };
}
