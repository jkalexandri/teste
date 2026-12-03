// Confere se a sessão atual ainda dá acesso ao sistema (pacote, empresa, status).
import "server-only";
import { Cargo, Modulo, StatusUsuario, acessoDaConta } from "@filapro/db";
import type { obterSessao } from "./session";

type Sessao = NonNullable<Awaited<ReturnType<typeof obterSessao>>>;

export const MOTIVOS = {
  expirado: "Acesso expirado. Fale com o administrador.",
  inativa: "Empresa inativa. Fale com o administrador.",
  bloqueado: "Acesso bloqueado. Fale com o administrador.",
} as const;
export type Motivo = keyof typeof MOTIVOS;

/** Retorna o motivo do bloqueio, ou null se o acesso continua válido. */
export function motivoSemAcesso(sessao: Sessao): Motivo | null {
  const u = sessao.usuario;
  if (u.status === StatusUsuario.BLOQUEADO) return "bloqueado";
  if (u.cargo === Cargo.SUPERADMIN) return null;
  if (!u.empresa) return "bloqueado";
  // Plano principal e SDR vencem separados (decisão #256): só barra quando nenhum dos dois está em dia
  if (!acessoDaConta({ ...u.empresa, ativa: true }).entra) return "expirado";
  if (!u.empresa.ativa) return "inativa";
  return null;
}

/** O que a conta pode usar agora (menus do FilaPro e/ou SDR). Super Admin: tudo do FilaPro, sem SDR. */
export function acessoDaSessao(sessao: Sessao) {
  const u = sessao.usuario;
  if (u.cargo === Cargo.SUPERADMIN || !u.empresa) return { principal: true, sdr: false, entra: true };
  return acessoDaConta(u.empresa);
}

/** Dias restantes do pacote (iguais para todos da empresa). Super Admin: null. */
export function diasRestantes(sessao: Sessao): number | null {
  const e = sessao.usuario.empresa;
  if (!e || sessao.usuario.cargo === Cargo.SUPERADMIN) return null;
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const fim = new Date(e.expiraEm < new Date() && e.sdrAte && e.sdrAte >= new Date() ? e.sdrAte : e.expiraEm);
  fim.setHours(0, 0, 0, 0);
  return Math.round((fim.getTime() - hoje.getTime()) / 86400000);
}

/**
 * Permissões que valem para o menu: só o Usuário tem lista. O Usuário Individual é o dono da própria conta,
 * então a permissão "sdr" (que o Admin libera para a equipe) não se aplica a ele: o acesso vem do plano SDR (decisão #262).
 */
export function permissoesEfetivas(u: { cargo: Cargo; permissoes: string[]; empresa: { modulo: Modulo } | null }): string[] | undefined {
  if (u.cargo !== Cargo.USUARIO) return undefined;
  return u.empresa?.modulo === Modulo.INDIVIDUAL && !u.permissoes.includes("sdr") ? [...u.permissoes, "sdr"] : u.permissoes;
}
