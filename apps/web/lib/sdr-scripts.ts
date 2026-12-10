// Regras comuns de Scripts/Simulador do SDR (decisão #260): só o dono da conta, com o SDR ativo.
import "server-only";
import { exigirUsuario } from "@/lib/auth/exigir";
import { acessoDaSessao } from "@/lib/auth/acesso";
import { Cargo } from "@filapro/db";
import { ehDonoDaConta } from "@/lib/upgrade";
import { MSG_MANUTENCAO, emManutencao } from "@/lib/manutencao";

/** Dono da conta (Admin da Empresa ou Usuário Individual) com o SDR vigente. Lança erro se não for. */
export async function exigirDonoSdr() {
  const s = await exigirUsuario();
  // Durante a manutenção só o Super Admin age (as ações de importação do SDR ficam fora do middleware)
  if (s.usuario.cargo !== Cargo.SUPERADMIN && (await emManutencao())) throw new Error(MSG_MANUTENCAO);
  if (!acessoDaSessao(s).sdr || !ehDonoDaConta(s.usuario) || !s.usuario.empresaId) throw new Error("Acesso negado.");
  return { sessao: s, usuario: s.usuario, empresaId: s.usuario.empresaId };
}
