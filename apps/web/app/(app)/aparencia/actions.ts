"use server";

// Aparência (decisão #395): cor de cada usuário, cor padrão da plataforma e variação do login (as duas últimas só o Super Admin).
import { revalidatePath } from "next/cache";
import { prisma, Cargo } from "@filapro/db";
import { obterSessao } from "@/lib/auth/session";
import { motivoSemAcesso } from "@/lib/auth/acesso";
import { paletaValida, variacaoLoginValida } from "@/lib/paletas";

type R = { ok: boolean; mensagem: string };

async function ator() {
  const s = await obterSessao();
  if (!s || s.precisaTrocar || motivoSemAcesso(s)) throw new Error("Acesso negado.");
  return s.usuario;
}

async function atorSuperAdmin() {
  const u = await ator();
  if (u.cargo !== Cargo.SUPERADMIN) throw new Error("Acesso negado.");
  return u;
}

/** Cor da própria pessoa. `null` = voltar a seguir o padrão da plataforma. */
export async function salvarMinhaPaleta(id: string | null): Promise<R> {
  const u = await ator();
  if (id !== null && !paletaValida(id)) return { ok: false, mensagem: "Cor inválida." };
  await prisma.usuario.update({ where: { id: u.id }, data: { paleta: id } });
  revalidatePath("/aparencia");
  return { ok: true, mensagem: id === null ? "Agora você usa a cor padrão da plataforma." : "Cor salva." };
}

/** Cor padrão da plataforma: vale para usuários novos e para quem não escolheu uma cor (quem escolheu mantém a sua). */
export async function salvarPaletaPadrao(id: string): Promise<R> {
  await atorSuperAdmin();
  if (!paletaValida(id)) return { ok: false, mensagem: "Cor inválida." };
  await prisma.configVenda.upsert({ where: { id: "config" }, update: { paletaPadrao: id }, create: { id: "config", paletaPadrao: id } });
  revalidatePath("/aparencia");
  return { ok: true, mensagem: "Cor padrão da plataforma salva." };
}

/** Variação da tela de login (verde ou azul) para todos os usuários. */
export async function salvarLoginVariacao(v: string): Promise<R> {
  await atorSuperAdmin();
  if (!variacaoLoginValida(v)) return { ok: false, mensagem: "Opção inválida." };
  await prisma.configVenda.upsert({ where: { id: "config" }, update: { loginVariacao: v }, create: { id: "config", loginVariacao: v } });
  revalidatePath("/login");
  revalidatePath("/aparencia");
  return { ok: true, mensagem: "Tela de login salva para todos os usuários." };
}
