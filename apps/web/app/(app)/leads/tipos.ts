// Tipos e rótulos compartilhados pelas telas de Leads (Lista e Funil) — decisão #366.
import type { StatusLeadId } from "@/lib/leads-status";

export type LinhaTabela = {
  id: string; codigo: string; nome: string; telefone: string; telefoneFmt: string;
  status: StatusLeadId; ativo: boolean; pediuSairEm: string | null;
  origem: string | null; temFoto: boolean; qualificacao: string | null; qualificacaoMotivo: string | null; qualificacaoEm: string | null;
  usuario: string; conta: string;
  /** Nome do pacote de leads (Módulo 5, #355) */
  pacote: string;
};
export type Opcao = { id: string; rotulo: string; grupo?: string };
export type Pode = { editarNome: boolean; editarTelefone: boolean; inativar: boolean; mudarStatus: boolean; /** Reativar quem pediu para sair (Módulo 5, M1) */ desfazerSaida: boolean; excluir: boolean };
export type Perfil = "SUPERADMIN" | "ADMIN_EMPRESA" | "USUARIO";

/** Cores da qualificação da IA (Quente / Morno / Frio) */
export const TEMPERATURA: Record<string, { rotulo: string; cor: string; fundo: string }> = {
  QUENTE: { rotulo: "Quente", cor: "#b42318", fundo: "#fde8e6" },
  MORNO: { rotulo: "Morno", cor: "#8a5a00", fundo: "#fff2d6" },
  FRIO: { rotulo: "Frio", cor: "#1d4ed8", fundo: "#e6efff" },
};
/** Cor do ponto de cada status (faixa de status e colunas do Funil) */
export const PONTO_STATUS: Record<string, string> = {
  NOVO: "#6366f1", EM_CONVERSA: "#d99a00", QUALIFICADO: "#12a35e", OBJECAO: "#d4364b", VENDA_CONCLUIDA: "#0f8a4f", BLOQUEADO_24H: "#8a978f", PEDIU_SAIR: "#98a2b3",
};
export const data = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
