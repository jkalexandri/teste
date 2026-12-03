// Confere quem está comprando o SDR fora do login (decisão #257): e-mail + senha (+ código da verificação em duas etapas).
// Usa as mesmas regras e limites de tentativas do login; não cria sessão. Só o dono da conta pode comprar.
import "server-only";
import { prisma, Modulo } from "@filapro/db";
import { tentarLogin } from "./login";
import { ehDonoDaConta } from "@/lib/upgrade";
import { consumirPassoTotp, lerSegredo, passoDoCodigo, usarCodigoRecuperacao } from "./dois-fatores";
import { erroDeCodigo, limparErrosDeCodigo, minutosCongelado } from "./tentativas";

export type ResultadoComprador =
  | { ok: true; empresaId: string; modulo: Modulo; nome: string; email: string; whatsapp: string | null; empresaNome: string }
  | { ok: false; erro: string; status: number; pede2fa?: boolean };

export async function conferirComprador(emailBruto: string, senha: string, codigo: string, recuperacao: boolean, ip: string): Promise<ResultadoComprador> {
  const email = emailBruto.trim().toLowerCase();
  const u = await prisma.usuario.findUnique({ where: { email }, include: { empresa: true } });
  // Conta de outro módulo ou inexistente: a conferência de senha usa o módulo da conta (ou Individual, que cai no erro genérico)
  const r = await tentarLogin(email, senha, u?.empresa?.modulo ?? Modulo.INDIVIDUAL, ip, { soConferir: true });
  if (!r.ok) return { ok: false, erro: r.erro, status: 401 };
  if (!u || !u.empresa || !ehDonoDaConta({ cargo: u.cargo, empresa: u.empresa })) {
    return { ok: false, erro: "Só o dono da conta contrata o SDR. Peça ao administrador da sua empresa.", status: 403 };
  }
  if (u.doisFatoresAtivo) {
    if (!codigo.trim()) return { ok: false, erro: "Informe o código da verificação em duas etapas.", status: 401, pede2fa: true };
    let ok = false;
    if (recuperacao) ok = (await usarCodigoRecuperacao(u.id, codigo)) !== null;
    else if (u.doisFatoresSegredo) {
      const congelado = await minutosCongelado(u.id);
      if (congelado > 0) return { ok: false, erro: `Muitos códigos errados. Tente em ${congelado} ${congelado === 1 ? "minuto" : "minutos"} ou use um código de recuperação.`, status: 401, pede2fa: true };
      let passo: number | null = null;
      try { passo = passoDoCodigo(lerSegredo(u.doisFatoresSegredo), codigo); } catch { passo = null; }
      if (passo !== null) ok = await consumirPassoTotp(u.id, passo);
      if (ok) await limparErrosDeCodigo(u.id); else await erroDeCodigo(u.id);
    }
    if (!ok) return { ok: false, erro: "Código incorreto.", status: 401, pede2fa: true };
  }
  return { ok: true, empresaId: u.empresa.id, modulo: u.empresa.modulo, nome: u.nome, email: u.email, whatsapp: u.whatsapp, empresaNome: u.empresa.nome };
}
