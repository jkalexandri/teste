// Funções puras do cofre (decisão #214): sem imports, para poderem ser usadas em qualquer lugar sem ciclo.
/** O acesso aos leads dos usuários está liberado nesta sessão? */
export function cofreLiberado(s: { cofreAcessoAte: Date | null } | null | undefined, agora = new Date()) {
  return !!s?.cofreAcessoAte && s.cofreAcessoAte > agora;
}
/** Há uma senha enviada e ainda dentro dos 5 minutos? (a tela mostra o campo de digitar ao recarregar) */
export function senhaPendente(s: { cofreHash: string | null; cofreGeradoEm: Date | null } | null | undefined, agora = new Date()) {
  return !!s?.cofreHash && !!s.cofreGeradoEm && s.cofreGeradoEm.getTime() + 5 * 60_000 > agora.getTime();
}
/** A tela Número da plataforma está liberada nesta sessão? */
export function plataformaLiberada(s: { plataformaAcessoAte: Date | null } | null | undefined, agora = new Date()) {
  return !!s?.plataformaAcessoAte && s.plataformaAcessoAte > agora;
}
