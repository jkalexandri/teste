// Cadastro de leads com repetidos, limites e códigos (decisões #53 a #59, #63 e #213) — compartilhado entre o site e o serviço 24/7.
import { prisma } from "./cliente";
import { reservarCodigos } from "./codigos";
import { Cargo, Modulo, type Prisma } from "@prisma/client";

type Db = Prisma.TransactionClient;

/** Quem está agindo (vem da sessão). */
export type Ator = {
  id: string;
  cargo: Cargo;
  empresaId: string | null;
  empresa: { modulo: Modulo } | null;
};
export type LinhaLead = { nome: string; telefone: string };

export type ResumoImportacao = {
  salvos: number;
  repetidosNaLista: number; // o mesmo número apareceu mais de uma vez no que foi enviado
  jaEram: number; // o dono já tinha esse número
  deOutroUsuario: number; // já pertence a outro usuário da empresa (decisão #54)
  acimaDoLimite: number; // não couberam no limite (decisão #58)
  limite: string | null; // texto do limite que barrou
  /** Ids dos leads criados nesta chamada (decisão #220: a criação de campanha inclui os novos leads sem sair da tela) */
  idsNovos: string[];
};

/** Quantos leads ainda cabem para o dono (menor folga entre o limite do usuário e o da conta). */
async function vagasDeLeads(db: Db, dono: { id: string; limiteLeads: number | null; empresaId: string | null; cargo: Cargo }) {
  let vagas = Infinity;
  let motivo: string | null = null;
  if (dono.cargo === Cargo.SUPERADMIN || !dono.empresaId) return { vagas, motivo };
  const empresa = await db.empresa.findUniqueOrThrow({ where: { id: dono.empresaId } });
  if (empresa.limiteLeads != null) {
    const total = await db.lead.count({ where: { empresaId: empresa.id } });
    vagas = empresa.limiteLeads - total;
    motivo = empresa.modulo === Modulo.EMPRESARIAL ? `limite da empresa: ${empresa.limiteLeads.toLocaleString("pt-BR")} leads` : `limite do plano: ${empresa.limiteLeads.toLocaleString("pt-BR")} leads`;
  }
  if (empresa.modulo === Modulo.EMPRESARIAL && dono.limiteLeads != null) {
    const meus = await db.lead.count({ where: { usuarioId: dono.id } });
    if (dono.limiteLeads - meus < vagas) {
      vagas = dono.limiteLeads - meus;
      motivo = `limite do usuário: ${dono.limiteLeads.toLocaleString("pt-BR")} leads`;
    }
  }
  return { vagas: Math.max(0, vagas), motivo };
}

/**
 * Cadastra leads para um dono, aplicando: repetidos (#54), limites (#58) e códigos (#63).
 * Retorna o resumo do que foi salvo e do que ficou de fora.
 */
export async function adicionarLeads(a: Ator, donoId: string, entrada: LinhaLead[], opcoes: { whatsappVerificadoEm?: Date; origem?: string; /** Pacote que recebe os leads (Módulo 5, #355) */ pacoteId: string | null }): Promise<ResumoImportacao | { erro: string }> {
  const dono = await prisma.usuario.findUnique({ where: { id: donoId }, include: { empresa: true } });
  if (!dono) return { erro: "Usuário não encontrado." };
  const permitido =
    a.cargo === Cargo.SUPERADMIN ? dono.cargo === Cargo.USUARIO || dono.id === a.id
    : a.cargo === Cargo.ADMIN_EMPRESA ? dono.cargo === Cargo.USUARIO && dono.empresaId === a.empresaId
    : dono.id === a.id;
  if (!permitido) return { erro: "Você não pode cadastrar leads para este usuário." };

  // Conta as vagas e grava na MESMA transação, com uma trava por conta: duas importações juntas (ou uma importação e um cadastro) não enxergam
  // as mesmas vagas e não passam do limite (Módulo 5, M2). Quem chega depois espera a primeira terminar.
  // O pacote precisa ser do próprio dono (o banco corrige se não for, mas aqui avisamos). Sem pacote (importação antiga), vale o padrão do banco.
  if (opcoes.pacoteId) {
    const pacote = await prisma.pacoteLeads.findFirst({ where: { id: opcoes.pacoteId, usuarioId: dono.id }, select: { id: true } });
    if (!pacote) return { erro: "Pacote de leads não encontrado." };
  }
  const chave = `leads:${dono.empresaId ?? dono.id}`;
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${chave}))`;
    return gravarLeads(tx, dono, entrada, opcoes);
  }, { timeout: 120_000, maxWait: 120_000 });
}

async function gravarLeads(
  tx: Db,
  dono: NonNullable<Awaited<ReturnType<typeof prisma.usuario.findUnique<{ where: { id: string }; include: { empresa: true } }>>>>,
  entrada: LinhaLead[],
  opcoes: { whatsappVerificadoEm?: Date; origem?: string; pacoteId: string | null },
): Promise<ResumoImportacao> {
  // 1) Repetidos dentro do próprio envio
  const unicos = new Map<string, LinhaLead>();
  for (const l of entrada) if (!unicos.has(l.telefone)) unicos.set(l.telefone, l);
  const resumo: ResumoImportacao = { salvos: 0, repetidosNaLista: entrada.length - unicos.size, jaEram: 0, deOutroUsuario: 0, acimaDoLimite: 0, limite: null, idsNovos: [] };

  // 2) Já cadastrados na conta (empresa/conta individual) ou, no Super Admin, nos leads dele
  const telefones = [...unicos.keys()];
  const existentes: { telefone: string; usuarioId: string }[] = [];
  for (let i = 0; i < telefones.length; i += 5000) {
    const parte = telefones.slice(i, i + 5000);
    existentes.push(
      ...(await tx.lead.findMany({
        where: dono.empresaId ? { empresaId: dono.empresaId, telefone: { in: parte } } : { usuarioId: dono.id, telefone: { in: parte } },
        select: { telefone: true, usuarioId: true },
      })),
    );
  }
  for (const e of existentes) {
    unicos.delete(e.telefone);
    if (e.usuarioId === dono.id) resumo.jaEram++;
    else resumo.deOutroUsuario++;
  }

  // 3) Limite de leads
  let novos = [...unicos.values()];
  const { vagas, motivo } = await vagasDeLeads(tx, dono);
  if (novos.length > vagas) {
    resumo.acimaDoLimite = novos.length - vagas;
    resumo.limite = motivo;
    novos = novos.slice(0, vagas);
  }
  if (!novos.length) return resumo;

  // 4) Grava com códigos: "EL…" em empresa, "L…" em conta individual e nos leads do Super Admin
  const empresarial = dono.empresa?.modulo === Modulo.EMPRESARIAL;
  for (let i = 0; i < novos.length; i += 1000) {
    const parte = novos.slice(i, i + 1000);
    resumo.salvos += await (async () => {
      const codigos = await reservarCodigos(tx, empresarial ? "lead_empresa" : "lead_individual", parte.length);
      const r = await tx.lead.createMany({
        data: parte.map((l, j) => ({
          codigo: codigos[j]!,
          nome: l.nome,
          telefone: l.telefone,
          usuarioId: dono.id,
          empresaId: dono.empresaId,
          codigoUsuario: dono.codigo ?? "",
          codigoEmpresa: dono.empresa?.codigo ?? null,
          whatsappVerificadoEm: opcoes.whatsappVerificadoEm ?? null,
          origem: opcoes.origem ?? null,
          pacoteId: opcoes.pacoteId,
        })),
        skipDuplicates: true, // outro cadastro simultâneo do mesmo número
      });
      // Ids dos que acabaram de ser criados (pelos códigos reservados nesta transação)
      const criados = await tx.lead.findMany({ where: { codigo: { in: codigos } }, select: { id: true } });
      for (const c of criados) resumo.idsNovos.push(c.id);
      return r.count;
    })();
  }
  return resumo;
}

