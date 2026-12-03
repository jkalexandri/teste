// Acesso da conta ao FilaPro e ao módulo SDR (decisão #256).
// O plano principal (expiraEm) e o SDR (sdrAte, 30 dias a partir da compra) vencem separados:
//  - plano principal em dia: todos os menus do FilaPro liberados;
//  - plano principal vencido (ou conta criada só com o SDR, que nasce com expiraEm já vencido) e SDR em dia: entra, mas só o SDR (e Segurança/Ajuda) fica liberado;
//  - SDR vencido com o plano principal em dia: o SDR volta a ficar bloqueado e o resto continua normal;
//  - os dois vencidos: sem acesso (como sempre foi).
// Conta inativa (ativa=false) nunca entra, em nenhum dos casos.

export const DIAS_SDR = 30;

export type DadosAcesso = { ativa: boolean; expiraEm: Date; sdrAte?: Date | null };
export type AcessoConta = {
  /** Menus do FilaPro (disparos, leads, conversas…) liberados */
  principal: boolean;
  /** Módulo SDR liberado */
  sdr: boolean;
  /** Pode entrar no sistema */
  entra: boolean;
};

export function acessoDaConta(e: DadosAcesso, agora: Date = new Date()): AcessoConta {
  const principal = e.ativa && e.expiraEm >= agora;
  const sdr = e.ativa && !!e.sdrAte && e.sdrAte >= agora;
  return { principal, sdr, entra: principal || sdr };
}

/** Vencimento do SDR comprado agora: 30 dias a partir de hoje, ou da data atual do SDR se ele ainda estiver valendo (renovação soma). */
export function novoSdrAte(sdrAteAtual: Date | null | undefined, agora: Date = new Date()) {
  const base = sdrAteAtual && sdrAteAtual > agora ? new Date(sdrAteAtual) : new Date(agora);
  base.setHours(23, 59, 59, 999);
  base.setDate(base.getDate() + DIAS_SDR);
  return base;
}
