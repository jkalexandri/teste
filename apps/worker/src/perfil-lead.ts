// Perfil do WhatsApp do lead (decisão #283): foto e nome.
// - Foto: baixada do WhatsApp e guardada na VPS (o link do WhatsApp expira). Renova a cada 7 dias.
// - Nome: o que a pessoa colocou no próprio perfil. Só preenche quando o lead está SEM nome; nunca troca um nome existente.
import { writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { Logger } from "pino";
import { prisma } from "@filapro/db";

/** De quanto em quanto tempo tenta buscar a foto de novo (inclui quem não tem foto ou a deixou privada) */
export const RENOVAR_FOTO_MS = 7 * 24 * 60 * 60_000;
/** Foto maior que isto é descartada (as de perfil têm poucas dezenas de KB) */
export const MAX_FOTO_BYTES = 2 * 1024 * 1024;

/** Nome do arquivo da foto na pasta de arquivos da VPS */
export const fotoIdDoLead = (leadId: string) => `foto-${leadId}`;

/** Nome do perfil pronto para gravar, ou "" se não serve (vazio, só números/símbolos, parece telefone). */
export function nomeDoPerfil(bruto: string | null | undefined): string {
  const n = (bruto ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  return /\p{L}/u.test(n) ? n : "";
}

export type PerfilRecebido = {
  /** Nome que veio na mensagem (pushName do WhatsApp) */
  nomePerfil?: string;
  /** Baixa a foto do perfil; devolve null se a pessoa não tem foto ou a deixou privada */
  buscarFoto?: () => Promise<Buffer | null>;
};

type LeadPerfil = { id: string; nome: string; fotoVerificadaEm: Date | null };

/**
 * Atualiza o lead com o perfil do WhatsApp. Nunca lança erro: falha aqui não pode atrapalhar o atendimento.
 * Devolve o que mudou (para teste e logs).
 */
export async function atualizarPerfilDoLead(
  lead: LeadPerfil,
  perfil: PerfilRecebido,
  opcoes: { pastaArquivos: string; log: Logger; agora?: () => Date },
): Promise<{ nome: boolean; foto: boolean }> {
  const feito = { nome: false, foto: false };
  const agora = opcoes.agora?.() ?? new Date();
  try {
    const dados: { nome?: string; fotoId?: string; fotoVerificadaEm?: Date } = {};
    // Nome: só quando o lead está sem nome (nunca sobrescreve — decisão #283)
    const nome = nomeDoPerfil(perfil.nomePerfil);
    if (!lead.nome.trim() && nome) { dados.nome = nome; feito.nome = true; }
    // Foto: busca na 1ª vez e renova a cada 7 dias
    const vencida = !lead.fotoVerificadaEm || agora.getTime() - lead.fotoVerificadaEm.getTime() >= RENOVAR_FOTO_MS;
    if (perfil.buscarFoto && vencida) {
      dados.fotoVerificadaEm = agora;
      let foto: Buffer | null = null;
      try { foto = await perfil.buscarFoto(); }
      catch (e) { opcoes.log.info({ leadId: lead.id, e: String((e as Error)?.message ?? e) }, "foto do perfil indisponível"); }
      if (foto && foto.length > 0 && foto.length <= MAX_FOTO_BYTES) {
        const id = fotoIdDoLead(lead.id);
        await mkdir(opcoes.pastaArquivos, { recursive: true });
        await writeFile(join(opcoes.pastaArquivos, id), foto);
        dados.fotoId = id; feito.foto = true;
      }
      // Sem foto agora (ou privada): mantém a anterior, se houver, e só adia a próxima tentativa
    }
    if (Object.keys(dados).length) await prisma.lead.update({ where: { id: lead.id }, data: dados });
  } catch (e) {
    opcoes.log.warn({ leadId: lead.id, e }, "falha ao atualizar o perfil do lead");
  }
  return feito;
}
