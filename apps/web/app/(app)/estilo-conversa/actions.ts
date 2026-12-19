"use server";
// Estilo de conversa (decisão #271): salva como a IA do Conversas IA deve soar. Só quem edita a ficha (administrador, conta individual).
import { revalidatePath } from "next/cache";
import { prisma } from "@filapro/db";
import { atorEmpresaIA } from "@/lib/empresa-ia";
import { lerTamanhoEstilo, listarProibidas, MAX_EXEMPLOS_ESTILO, MAX_PROIBIDAS_ESTILO } from "@filapro/ia/src/estilo";

type R = { ok: boolean; mensagem: string };

/** Salva exemplos, frases proibidas e tamanho. Campos vazios desligam o estilo. */
export async function salvarEstilo(d: { exemplos: string; proibidas: string; tamanho: string }): Promise<R> {
  let a;
  try { a = await atorEmpresaIA(); } catch { return { ok: false, mensagem: "Acesso negado." }; }
  if (!a.podeEditar) return { ok: false, mensagem: "Só o administrador da conta pode alterar o estilo de conversa." };
  // O Super Admin também tem o estilo dele (decisão #296); só quem não é Super Admin precisa de empresa
  if (!a.u.empresaId && a.u.cargo !== "SUPERADMIN") return { ok: false, mensagem: "Acesso negado." };
  const exemplos = String(d.exemplos ?? "").trim().slice(0, MAX_EXEMPLOS_ESTILO);
  const proibidas = listarProibidas(String(d.proibidas ?? "").slice(0, MAX_PROIBIDAS_ESTILO)).join("\n");
  await prisma.fichaEmpresa.update({ where: { id: a.ficha.id }, data: { estiloExemplos: exemplos, estiloProibidas: proibidas, estiloTamanho: lerTamanhoEstilo(d.tamanho) } });
  revalidatePath("/atendimento-ia/estilo");
  return { ok: true, mensagem: "Estilo salvo. A IA já usa o novo estilo nas próximas respostas." };
}
