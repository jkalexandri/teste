// Arquivos que a IA do Conversas IA pode enviar ao lead (decisão #250).
// Regras puras (sem banco): os números abaixo ficam num lugar só para o dono poder ajustar.
import { regraAnexo } from "./envio";

/** O lead precisa ter escrito pelo menos esta quantidade de mensagens antes de a IA enviar um arquivo (exceto se ele pedir). */
export const MIN_MENSAGENS_LEAD = 4;
/** Qualificações (Lead.qualificacao) que liberam o envio; o status QUALIFICADO também libera. */
export const QUALIFICACOES_OK = ["MORNO", "QUENTE"] as const;
/** Máximo de arquivos enviados pela IA, por conversa, por dia (dia de São Paulo). */
export const MAX_ARQUIVOS_DIA = 2;
/** Tipos que a IA pode enviar: imagem, PDF e vídeo (áudio e outros não). */
const ROTULOS_OK = ["Imagem (JPG/PNG)", "PDF", "Vídeo (MP4)"];

/** Este tipo de arquivo (MIME) pode ser enviado pela IA? */
export function tipoAceitoPelaIA(tipo: string) {
  const r = regraAnexo(tipo);
  return !!r && ROTULOS_OK.includes(r.rotulo);
}

export type EntradaEnvioArquivo = {
  /** Quantas mensagens o lead já escreveu nesta conversa */
  mensagensDoLead: number;
  /** Qualificação da IA (QUENTE | MORNO | FRIO), a desta resposta ou a já gravada */
  qualificacao: string | null | undefined;
  /** Status do lead (QUALIFICADO libera) */
  status: string | null | undefined;
  /** Arquivos que a IA já enviou nesta conversa hoje */
  enviadosHoje: number;
  /** O lead pediu o material de forma clara (a IA marca) */
  pedidoDoLead: boolean;
};

/** A trava do sistema (não só do texto dado à IA): decide se o arquivo pode sair agora e, se não, por quê. */
export function podeEnviarArquivo(e: EntradaEnvioArquivo): { pode: boolean; motivo: string } {
  if (e.enviadosHoje >= MAX_ARQUIVOS_DIA) return { pode: false, motivo: `Limite de ${MAX_ARQUIVOS_DIA} arquivos por conversa por dia já atingido.` };
  // Quando o lead pede o material, a IA envia sem esperar a qualificação
  if (e.pedidoDoLead) return { pode: true, motivo: "O lead pediu o material." };
  if (e.mensagensDoLead < MIN_MENSAGENS_LEAD) return { pode: false, motivo: `O lead escreveu só ${e.mensagensDoLead} mensagem(ns); são necessárias ${MIN_MENSAGENS_LEAD} para a IA oferecer o arquivo.` };
  const qualificado = e.status === "QUALIFICADO" || (QUALIFICACOES_OK as readonly string[]).includes(String(e.qualificacao ?? "").toUpperCase());
  if (!qualificado) return { pode: false, motivo: "O lead ainda não está Morno, Quente ou Qualificado." };
  return { pode: true, motivo: "Lead qualificado aceitou a oferta." };
}
