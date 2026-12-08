// Conversas IA do SDR: acompanhar as conversas da IA com os leads e parar/retomar a IA. Mesmo modelo da tela Conversas IA do FilaPro Leads,
// mas só leitura (sem caixa de escrever). O dono vê a conta toda; o membro só os leads dele.
import { notFound } from "next/navigation";
import { prisma, type Prisma } from "@filapro/db";
import { protegerTela } from "@/lib/auth/tela";
import { acessoDaSessao } from "@/lib/auth/acesso";
import { ehDonoDaConta } from "@/lib/upgrade";
import Cabecalho from "@/components/app/Cabecalho";
import { formatarTelefone } from "@/lib/telefone";
import { ROTULO_STATUS_SDR } from "@/lib/sdr-leads-status";
import TelaConversasSdr from "./TelaConversasSdr";

export const dynamic = "force-dynamic";

export default async function ConversasSdr({ searchParams }: { searchParams: Promise<{ lead?: string; status?: string; q?: string }> }) {
  const sessao = await protegerTela();
  const u = sessao.usuario;
  if (!acessoDaSessao(sessao).sdr || !u.empresaId) notFound();
  const dono = ehDonoDaConta(u);
  const sp = await searchParams;
  const status = Object.keys(ROTULO_STATUS_SDR).includes(sp.status ?? "") ? sp.status! : "";
  const q = (sp.q ?? "").trim().slice(0, 60);
  const digitos = q.replace(/\D/g, "");
  const escopo: Prisma.SdrLeadWhereInput = { empresaId: u.empresaId, ...(dono ? {} : { usuarioId: u.id }) };
  const lista = await prisma.sdrLead.findMany({
    where: {
      ...escopo, conversas: { some: {} }, ...(status ? { status: status as never } : {}),
      ...(q ? { OR: [{ nome: { contains: q, mode: "insensitive" } }, ...(digitos ? [{ telefone: { contains: digitos } }] : [])] } : {}),
    },
    take: 150,
    include: { usuario: { select: { nome: true } }, sdrAcao: { select: { nome: true } }, conversas: { orderBy: { enviadoEm: "desc" }, take: 1, select: { mensagem: true, remetente: true, enviadoEm: true } } },
  });
  lista.sort((a, b) => b.conversas[0]!.enviadoEm.getTime() - a.conversas[0]!.enviadoEm.getTime());
  const aberto = sp.lead ? await prisma.sdrLead.findFirst({ where: { ...escopo, id: sp.lead }, include: { usuario: { select: { nome: true } }, sdrAcao: { select: { nome: true } } } }) : null;
  const mensagens = aberto ? (await prisma.sdrConversa.findMany({ where: { sdrLeadId: aberto.id }, orderBy: { enviadoEm: "desc" }, take: 300 })).reverse() : [];
  const tel = (t: string) => (/^\d{10,15}$/.test(t) ? formatarTelefone(t) : t);
  return (
    <section className="flex-1 flex flex-col min-h-0">
      <Cabecalho rotulo="Reativação" titulo="Conversas IA" descricao="Acompanhe as conversas da IA com os leads. Se precisar, pare a IA em um lead; ela só volta quando você retomar." />
      <TelaConversasSdr
        filtros={{ status, q }}
        lista={lista.map((l) => ({
          id: l.id, nome: l.nome, telefone: tel(l.telefone), status: l.status, iaPausada: l.iaPausada, acao: l.sdrAcao.nome, dono: dono ? l.usuario.nome : null,
          quando: l.conversas[0]!.enviadoEm.toISOString(), ultima: { texto: l.conversas[0]!.mensagem, remetente: l.conversas[0]!.remetente },
        }))}
        aberto={aberto ? { id: aberto.id, nome: aberto.nome, telefone: tel(aberto.telefone), status: aberto.status, iaPausada: aberto.iaPausada, iaPausaMotivo: aberto.iaPausaMotivo, acao: aberto.sdrAcao.nome, dono: aberto.usuario.nome } : null}
        mensagens={mensagens.map((m) => ({ id: m.id, remetente: m.remetente, texto: m.mensagem, criadoEm: m.enviadoEm.toISOString() }))}
      />
    </section>
  );
}
