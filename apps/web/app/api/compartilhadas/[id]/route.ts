// Conversa de um lead compartilhado com o Admin da Empresa (somente leitura, decisão #371). 410 = o tempo acabou ou o usuário parou.
import { NextResponse } from "next/server";
import { prisma } from "@filapro/db";
import { adminDasCompartilhadas, ativoAgora } from "@/lib/compartilhadas";
import { formatarTelefone } from "@/lib/telefone";

export const dynamic = "force-dynamic";

export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const a = await adminDasCompartilhadas();
  if (!a) return NextResponse.json({ erro: "Acesso negado." }, { status: 403 });
  const { id } = await ctx.params;
  const c = await prisma.conversaCompartilhada.findFirst({
    where: { id, empresaId: a.empresaId },
    include: { lead: { select: { id: true, nome: true, telefone: true, codigo: true } }, usuario: { select: { nome: true } } },
  });
  if (!c) return NextResponse.json({ erro: "Não encontrada." }, { status: 404 });
  // Só vale depois de aparecer na lista (é ali que o tempo começa) e enquanto não expirar
  if (!c.expiraEm || !ativoAgora(c)) return NextResponse.json({ erro: "Compartilhamento encerrado." }, { status: 410 });
  const mensagens = (await prisma.mensagem.findMany({ where: { leadId: c.leadId }, orderBy: { criadoEm: "desc" }, take: 300 })).reverse();
  return NextResponse.json({
    lead: { nome: c.lead.nome || c.lead.telefone, telefone: formatarTelefone(c.lead.telefone), codigo: c.lead.codigo },
    usuarioNome: c.usuario.nome,
    restanteSeg: Math.max(0, Math.floor((c.expiraEm.getTime() - Date.now()) / 1000)),
    mensagens: mensagens.map((m) => ({ id: m.id, autor: m.autor, texto: m.texto, tipo: m.tipo, arquivoNome: m.arquivoNome, criadoEm: m.criadoEm.toISOString() })),
  });
}
