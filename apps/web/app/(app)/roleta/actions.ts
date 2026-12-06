"use server";

// Roleta de leads das redes sociais (decisão #198) — só o Admin da Empresa: endereço de recebimento e participantes.
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { prisma, Cargo } from "@filapro/db";
import { obterSessao } from "@/lib/auth/session";
import { motivoSemAcesso } from "@/lib/auth/acesso";
import { chamarWorker } from "@/lib/worker";

type R = { ok: boolean; mensagem: string };

async function admin() {
  const s = await obterSessao();
  if (!s || s.precisaTrocar || motivoSemAcesso(s)) throw new Error("Acesso negado.");
  const u = s.usuario;
  if (u.cargo !== Cargo.ADMIN_EMPRESA || !u.empresaId || !u.empresa) throw new Error("Acesso negado.");
  return { u, empresa: u.empresa };
}

/** Gera (ou troca) o endereço da empresa. O endereço antigo para de funcionar na hora. */
export async function gerarEnderecoRoleta(): Promise<R> {
  const { u, empresa } = await admin();
  if (!(empresa.redesSociais || empresa.sdrAte)) return { ok: false, mensagem: "A roleta não está incluída no plano da empresa (Business com Redes Sociais ou SDR)." };
  await prisma.usuario.update({ where: { id: u.id }, data: { tokenAnuncios: randomBytes(24).toString("base64url") } });
  revalidatePath("/roleta");
  return { ok: true, mensagem: u.tokenAnuncios ? "Endereço novo gerado. Atualize-o no Google Ads e no Make/Zapier." : "Endereço gerado." };
}

/** Quem participa da roleta. Quem ENTRA agora vai para o final da fila (conta como já tendo recebido nesta rodada). */
export async function salvarParticipantes(ids: string[]): Promise<R> {
  const { empresa } = await admin();
  if (!(empresa.redesSociais || empresa.sdrAte)) return { ok: false, mensagem: "A roleta não está incluída no plano da empresa." };
  const escolhidos = new Set(ids.map(String));
  const usuarios = await prisma.usuario.findMany({ where: { empresaId: empresa.id, cargo: Cargo.USUARIO, status: "ATIVO" } });
  const agora = new Date();
  let entraram = 0;
  for (const x of usuarios) {
    const quer = escolhidos.has(x.id);
    if (quer && !x.naRoleta) { await prisma.usuario.update({ where: { id: x.id }, data: { naRoleta: true, roletaRodada: empresa.roletaRodada, roletaRecebeuEm: agora } }); entraram++; }
    else if (!quer && x.naRoleta) await prisma.usuario.update({ where: { id: x.id }, data: { naRoleta: false } });
  }
  revalidatePath("/roleta");
  void chamarWorker("/roleta/processar");
  return { ok: true, mensagem: `Participantes salvos${entraram ? `. Quem entrou agora vai para o final da fila.` : "."}` };
}
