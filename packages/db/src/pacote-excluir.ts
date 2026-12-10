// Excluir um pacote de leads COM TUDO DENTRO, sem guardar nada dele (pedido do dono). Apaga, para sempre:
// os leads do pacote (e, em cascata, as conversas/mensagens e conversas compartilhadas deles), as entradas de lead de anúncio ligadas,
// os testes de WhatsApp guardados desses números, as importações do pacote (inclusive a lista dos "sem WhatsApp") e o próprio pacote.
// O que o plano precisa para contar disparos já feitos (envios ENVIADOS) fica SEM nome, telefone ou ligação com o lead.
import { prisma } from "./cliente";

export type ResumoExclusaoPacote = { leads: number; mensagens: number; importacoes: number };

/** O que será apagado (mostrado na confirmação). */
export async function resumoExclusaoPacote(pacoteId: string): Promise<ResumoExclusaoPacote> {
  const [leads, mensagens, importacoes] = await Promise.all([
    prisma.lead.count({ where: { pacoteId } }),
    prisma.mensagem.count({ where: { lead: { pacoteId } } }),
    prisma.importacaoLeads.count({ where: { pacoteId, status: "VERIFICANDO" } }),
  ]);
  return { leads, mensagens, importacoes };
}

/** Apaga o pacote e todo o conteúdo. Tudo na mesma transação: ou apaga tudo, ou nada. */
export async function excluirPacoteComConteudo(pacoteId: string): Promise<{ leads: number }> {
  return prisma.$transaction(async (tx) => {
    // 1) Importações do pacote primeiro (a em andamento é cancelada; o relatório antigo guarda nomes e telefones)
    await tx.importacaoLeads.deleteMany({ where: { pacoteId } });
    const ids = (await tx.lead.findMany({ where: { pacoteId }, select: { id: true, telefone: true } }));
    const idLeads = ids.map((l) => l.id);
    for (let i = 0; i < idLeads.length; i += 1000) {
      const parte = idLeads.slice(i, i + 1000);
      const fones = ids.slice(i, i + 1000).map((l) => l.telefone);
      // 2) Envios: os que não foram enviados somem (nem entram na contagem do plano); os ENVIADOS ficam só como número da contagem, sem dados do lead
      await tx.envio.deleteMany({ where: { leadId: { in: parte }, status: { not: "ENVIADO" } } });
      await tx.$executeRaw`UPDATE "Envio" SET "nome" = '', "telefone" = 'removido-' || "id", "leadId" = NULL WHERE "leadId" = ANY(${parte})`;
      // 3) Entradas de lead de anúncio ligadas a esses leads e o teste de WhatsApp guardado desses números
      await tx.leadAnuncio.deleteMany({ where: { leadId: { in: parte } } });
      await tx.numeroWhatsapp.deleteMany({ where: { telefone: { in: fones } } });
      // 4) Os leads (mensagens e conversas compartilhadas saem junto, em cascata)
      await tx.lead.deleteMany({ where: { id: { in: parte } } });
    }
    await tx.pacoteLeads.delete({ where: { id: pacoteId } });
    return { leads: idLeads.length };
  }, { timeout: 120_000, maxWait: 30_000 });
}
