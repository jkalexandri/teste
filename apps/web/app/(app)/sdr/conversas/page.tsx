// Conversas IA do SDR (decisão #361): lista de conversas à esquerda e a conversa à direita, no modelo das Conversas IA do FilaPro.
// Só acompanhamento e "Assumir conversa" (parar a IA); o dono vê todas, o membro da equipe só as dos leads que estão com ele.
import { notFound } from "next/navigation";
import { prisma, type Prisma, type SdrStatusLead } from "@filapro/db";
import { protegerTela } from "@/lib/auth/tela";
import { acessoDaSessao } from "@/lib/auth/acesso";
import { ehDonoDaConta } from "@/lib/upgrade";
import Cabecalho from "@/components/app/Cabecalho";
import { formatarTelefone } from "@/lib/telefone";
import { ROTULO_STATUS_SDR } from "@/lib/sdr-leads-status";
import TelaConversasSdr from "./TelaConversasSdr";

export const dynamic = "force-dynamic";

type Busca = { lead?: string; status?: string; q?: string; ver?: string };

export default async function ConversasSdrPage({ searchParams }: { searchParams: Promise<Busca> }) {
  const sessao = await protegerTela();
  const u = sessao.usuario;
  if (!acessoDaSessao(sessao).sdr || !u.empresaId) notFound();
  const dono = ehDonoDaConta(u);
  const sp = await searchParams;
  const status = Object.keys(ROTULO_STATUS_SDR).includes(sp.status ?? "") ? (sp.status as SdrStatusLead) : null;
  const q = (sp.q ?? "").trim().slice(0, 60);
  const digitos = q.replace(/\D/g, "");
  const ver = sp.ver === "pausadas" ? "pausadas" : "";
  const escopo: Prisma.SdrLeadWhereInput = { empresaId: u.empresaId, ...(dono ? {} : { usuarioId: u.id }) };
  const onde: Prisma.SdrLeadWhereInput = {
    ...escopo,
    conversas: { some: {} },
    ...(status ? { status } : {}),
    ...(ver ? { iaPausada: true } : {}),
    ...(q ? { OR: [{ nome: { contains: q, mode: "insensitive" } }, ...(digitos ? [{ telefone: { contains: digitos } }] : [])] } : {}),
  };
  const leads = await prisma.sdrLead.findMany({
    where: onde, take: 150,
    include: { usuario: { select: { nome: true } }, sdrAcao: { select: { nome: true } }, conversas: { where: { remetente: { not: "SISTEMA" } }, orderBy: { enviadoEm: "desc" }, take: 1 } },
  });
  // Mais recente primeiro (pela última mensagem trocada)
  leads.sort((a, b) => (b.conversas[0]?.enviadoEm.getTime() ?? 0) - (a.conversas[0]?.enviadoEm.getTime() ?? 0));

  const aberto = sp.lead ? await prisma.sdrLead.findFirst({ where: { ...escopo, id: sp.lead }, include: { usuario: { select: { nome: true } }, sdrAcao: { select: { nome: true } } } }) : null;
  const mensagens = aberto ? (await prisma.sdrConversa.findMany({ where: { sdrLeadId: aberto.id }, orderBy: { enviadoEm: "desc" }, take: 300 })).reverse() : [];
  const pausadasTotal = await prisma.sdrLead.count({ where: { ...escopo, conversas: { some: {} }, iaPausada: true } });

  return (
    <section className="flex-1 flex flex-col min-h-0">
      <Cabecalho rotulo="Reativação" titulo="Conversas IA" descricao="Acompanhe as conversas da IA com os leads. Para falar você mesmo, toque em “Assumir conversa”: a IA para e você continua pelo seu WhatsApp." />
      <TelaConversasSdr
        filtros={{ status: status ?? "", q, ver }} pausadasTotal={pausadasTotal} dono={dono}
        lista={leads.map((l) => {
          const m = l.conversas[0];
          return {
            id: l.id, nome: l.nome, telefone: formatarTelefone(l.telefone), status: l.status, iaPausada: l.iaPausada,
            quando: m ? m.enviadoEm.toISOString() : l.atualizadoEm.toISOString(), responsavel: dono ? l.usuario.nome : null,
            ultima: m ? { texto: m.tipo === "audio" ? "" : m.mensagem, tipo: m.tipo, de: m.remetente === "CLIENTE" ? "lead" : "ia", entrega: m.entrega } : null,
          };
        })}
        aberto={aberto ? {
          id: aberto.id, nome: aberto.nome, telefone: formatarTelefone(aberto.telefone), status: aberto.status, iaPausada: aberto.iaPausada, iaPausaMotivo: aberto.iaPausaMotivo,
          acao: aberto.sdrAcao.nome, responsavel: aberto.usuario.nome, whatsapp: aberto.sessaoId?.startsWith("sdr2-") ? 2 : 1,
          transferido: aberto.status === "TRANSFERIDO",
        } : null}
        mensagens={mensagens.map((m) => ({ id: m.id, de: m.remetente === "CLIENTE" ? "lead" : m.remetente === "IA" ? "ia" : "sistema", texto: m.mensagem, tipo: m.tipo, arquivoId: m.arquivoId, voz: m.voz, audioSeg: m.audioSeg, ouvido: !!m.ouvidoEm, entrega: m.entrega, criadoEm: m.enviadoEm.toISOString() }))}
      />
    </section>
  );
}
