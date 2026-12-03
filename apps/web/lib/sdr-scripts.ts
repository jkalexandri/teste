// Regras comuns de Scripts/Simulador do SDR (decisão #260): só o dono da conta, com o SDR ativo.
import "server-only";
import { exigirUsuario } from "@/lib/auth/exigir";
import { acessoDaSessao } from "@/lib/auth/acesso";
import { ehDonoDaConta } from "@/lib/upgrade";

/** Dono da conta (Admin da Empresa ou Usuário Individual) com o SDR vigente. Lança erro se não for. */
export async function exigirDonoSdr() {
  const s = await exigirUsuario();
  if (!acessoDaSessao(s).sdr || !ehDonoDaConta(s.usuario) || !s.usuario.empresaId) throw new Error("Acesso negado.");
  return { sessao: s, usuario: s.usuario, empresaId: s.usuario.empresaId };
}
