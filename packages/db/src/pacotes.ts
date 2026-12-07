// Pacotes de leads (Módulo 5, decisão #355) — compartilhado entre o site e o serviço 24/7.
// Todo lead pertence a um pacote do próprio dono; o nome é único por dono, sem diferenciar maiúsculas.
import { prisma } from "./cliente";
import type { Prisma } from "@prisma/client";

type Db = Prisma.TransactionClient | typeof prisma;

/** Pacote onde caem os leads antigos e os que entram sem pacote escolhido (o banco também usa este nome). */
export const PACOTE_PADRAO = "Leads antigos";
/** Pacotes automáticos dos leads que entram sozinhos (formulário de anúncio e SDR). */
export const PACOTE_ANUNCIOS = "Anúncios";
export const PACOTE_SDR = "SDR";
export const MAX_NOME_PACOTE = 60;
/** Teto técnico de pacotes por dono */
export const MAX_PACOTES_POR_DONO = 200;

/** Limpa o nome: espaços repetidos viram um só e corta no tamanho máximo. */
export const nomeDePacote = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_NOME_PACOTE);

/** Acha o pacote do dono pelo nome (sem diferenciar maiúsculas). */
export async function acharPacote(db: Db, usuarioId: string, nome: string) {
  return db.pacoteLeads.findFirst({ where: { usuarioId, nome: { equals: nome, mode: "insensitive" } } });
}

/** Acha o pacote pelo nome ou cria (usado nos pacotes automáticos). Seguro contra criação simultânea. */
export async function pacoteAutomatico(db: Db, dono: { id: string; empresaId: string | null }, nome: string) {
  const existente = await acharPacote(db, dono.id, nome);
  if (existente) return existente;
  try {
    return await db.pacoteLeads.create({ data: { nome, usuarioId: dono.id, empresaId: dono.empresaId } });
  } catch {
    // Outro processo criou ao mesmo tempo (índice único): usa o dele
    const criado = await acharPacote(db, dono.id, nome);
    if (criado) return criado;
    throw new Error("Não foi possível criar o pacote de leads.");
  }
}
