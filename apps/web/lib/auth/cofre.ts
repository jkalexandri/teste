// Cofre dos leads dos usuários (decisão #214).
// O Super Admin vê só os próprios leads. Para ver os dos demais usuários ele pede uma senha de uso único:
// ela é gerada na hora, enviada pelo número da plataforma para o WhatsApp de avisos do Super Admin,
// vale 5 minutos, nunca se repete e é descartada logo depois do uso. Acertando, o acesso dura 20 minutos.
// A tela "Número da plataforma" usa outra trava: a senha de login do Super Admin (20 minutos de acesso).
import "server-only";
import { createHash, randomInt } from "node:crypto";
import { prisma, conferirSenha, Cargo } from "@filapro/db";
import { enviarPelaPlataforma } from "@/lib/avisos-whatsapp";
import { avisarSuperAdmins } from "@/lib/alertas-seguranca";
import { registrarLog } from "@/lib/logs";
import { lerLinhas, minutosRestantes, registrarErro, limpar } from "@/lib/auth/tentativas";
import { obterSessao } from "@/lib/auth/session";
import { exigirSuperAdmin } from "@/lib/auth/exigir";
import { cofreLiberado, plataformaLiberada } from "@/lib/auth/cofre-estado";

export const COFRE_ACESSO_MIN = 20;
export const COFRE_SENHA_VALE_MIN = 5;
export const COFRE_INTERVALO_PEDIDO_S = 30;
export const COFRE_MAX_ERROS = 5;
const MARCA_MENSAGEM = "🔐 Senha de acesso aos leads dos usuários";
const MIN = 60_000;

export const chaveCofre = (usuarioId: string) => `cofre:${usuarioId}`;
export const chavePlataforma = (usuarioId: string) => `cofreplat:${usuarioId}`;
const sha = (t: string) => createHash("sha256").update(t).digest("hex");
const hashDaSessao = (sessaoId: string, senha: string) => sha(`cofre:${sessaoId}:${senha}`);

type Quem = { id: string; nome: string; email: string; empresaId: string | null };
export type RespostaCofre = { ok: boolean; mensagem: string; aguardeSeg?: number };

export { cofreLiberado, plataformaLiberada };

/** Para ações do servidor que mexem em dados de outros usuários: só passa com o cofre aberto. */
export async function exigirCofre() {
  const s = await exigirSuperAdmin();
  if (!cofreLiberado(s)) throw new Error("Acesso aos leads dos usuários bloqueado. Peça a senha.");
  return s;
}
export async function exigirPlataforma() {
  const s = await exigirSuperAdmin();
  if (!plataformaLiberada(s)) throw new Error("Acesso bloqueado. Digite a sua senha de login.");
  return s;
}

/** Texto do bloqueio por erros (minutos que faltam), ou null. */
async function bloqueio(chave: string, agora: Date) {
  const m = minutosRestantes((await lerLinhas([chave])).get(chave), agora);
  return m ? `Muitas tentativas erradas. Tente de novo em ${m} minuto${m === 1 ? "" : "s"}.` : null;
}

/** Apaga o texto da senha das mensagens da plataforma (a senha não fica guardada em lugar nenhum). */
async function descartarTexto(senha: string) {
  await prisma.mensagemPlataforma.updateMany({
    where: { texto: { startsWith: MARCA_MENSAGEM, contains: `*${senha}*` } },
    data: { texto: `${MARCA_MENSAGEM}: (descartada)` },
  });
  // Se ainda estava na fila (WhatsApp fora do ar), não sai depois: a senha já não vale
  await prisma.mensagemPlataforma.updateMany({ where: { texto: `${MARCA_MENSAGEM}: (descartada)`, situacao: "PENDENTE" }, data: { situacao: "EXPIRADA", erro: "Senha descartada." } });
}

/** Pede uma senha nova: gera, envia pelo número da plataforma e guarda só o hash na sessão. */
export async function pedirSenhaCofre(sessaoId: string, quem: Quem, agora = new Date()): Promise<RespostaCofre> {
  const bloq = await bloqueio(chaveCofre(quem.id), agora);
  if (bloq) return { ok: false, mensagem: bloq };
  const sessao = await prisma.sessao.findUnique({ where: { id: sessaoId } });
  if (!sessao) return { ok: false, mensagem: "Sessão inválida." };
  if (sessao.cofreGeradoEm) {
    const falta = Math.ceil((sessao.cofreGeradoEm.getTime() + COFRE_INTERVALO_PEDIDO_S * 1000 - agora.getTime()) / 1000);
    if (falta > 0) return { ok: false, mensagem: `Aguarde ${falta} segundos para pedir outra senha.`, aguardeSeg: falta };
  }
  const cfg = await prisma.configVenda.findUnique({ where: { id: "config" } });
  if (!cfg?.numeroAvisos) return { ok: false, mensagem: "Cadastre o WhatsApp de avisos do Super Admin (menu Avisos) para receber a senha." };

  // Senha de 6 dígitos que nunca se repete (confere o histórico de hashes)
  let senha = "";
  for (let i = 0; i < 50; i++) {
    const cand = String(randomInt(0, 1_000_000)).padStart(6, "0");
    if (!(await prisma.senhaCofreUsada.findUnique({ where: { hash: sha(cand) } }))) { senha = cand; break; }
  }
  if (!senha) return { ok: false, mensagem: "Não foi possível gerar a senha agora. Tente de novo." };
  await prisma.senhaCofreUsada.create({ data: { hash: sha(senha) } });

  const texto = `${MARCA_MENSAGEM}: *${senha}*\nVale por ${COFRE_SENHA_VALE_MIN} minutos e só pode ser usada uma vez. Se não foi você que pediu, ignore e troque a sua senha.`;
  const r = await enviarPelaPlataforma(cfg.numeroAvisos, texto, { prioridade: "alta", aguardar: true });
  await descartarTexto(senha); // depois de enviada (ou desistida), o texto some do banco
  if (!r.ok) {
    await registrarLog(quem, "SENHA", "Cofre dos leads: senha não enviada (WhatsApp da plataforma fora do ar)", null);
    return { ok: false, mensagem: "Não foi possível enviar a senha: o WhatsApp da plataforma precisa estar conectado. Conecte-o e tente de novo." };
  }
  await prisma.sessao.update({ where: { id: sessaoId }, data: { cofreHash: hashDaSessao(sessaoId, senha), cofreGeradoEm: agora, cofreAcessoAte: null } });
  await registrarLog(quem, "LEADS", "Cofre dos leads: senha pedida e enviada ao WhatsApp do Super Admin", null);
  return { ok: true, mensagem: `Senha enviada para o seu WhatsApp. Ela vale ${COFRE_SENHA_VALE_MIN} minutos.` };
}

/** Confere a senha digitada. Certa: descarta a senha e libera 20 minutos. Errada: conta o erro (5 erros = 15 minutos bloqueado). */
export async function entrarNoCofre(sessaoId: string, quem: Quem, digitada: string, agora = new Date()): Promise<RespostaCofre> {
  const bloq = await bloqueio(chaveCofre(quem.id), agora);
  if (bloq) return { ok: false, mensagem: bloq };
  const sessao = await prisma.sessao.findUnique({ where: { id: sessaoId } });
  const senha = digitada.replace(/\D/g, "");
  const valida = !!sessao?.cofreHash && !!sessao.cofreGeradoEm && sessao.cofreGeradoEm.getTime() + COFRE_SENHA_VALE_MIN * MIN > agora.getTime();
  if (!sessao || !valida || senha.length !== 6) {
    if (sessao?.cofreHash && !valida) await prisma.sessao.update({ where: { id: sessaoId }, data: { cofreHash: null } }); // venceu: descarta
    return { ok: false, mensagem: sessao?.cofreHash && !valida ? "A senha venceu. Peça uma nova." : senha.length !== 6 ? "Digite os 6 números da senha." : "Peça uma senha nova primeiro." };
  }
  if (hashDaSessao(sessaoId, senha) !== sessao.cofreHash) {
    const bloqueou = await registrarErro(chaveCofre(quem.id), COFRE_MAX_ERROS, agora);
    await registrarLog(quem, "SENHA", "Cofre dos leads: senha errada", null);
    if (bloqueou) {
      await registrarLog(quem, "SENHA", "Cofre dos leads: bloqueado por 5 senhas erradas", null);
      await prisma.sessao.update({ where: { id: sessaoId }, data: { cofreHash: null } });
      await avisarSuperAdmins("🔐 Alerta: o acesso aos leads dos usuários foi bloqueado por 5 senhas erradas. Se não foi você, troque a sua senha.").catch(() => undefined);
      return { ok: false, mensagem: "Senha errada. Acesso bloqueado por 15 minutos." };
    }
    return { ok: false, mensagem: "Senha errada." };
  }
  // Certa: a senha é descartada (uso único) e o acesso fica aberto por 20 minutos
  await prisma.sessao.update({ where: { id: sessaoId }, data: { cofreHash: null, cofreGeradoEm: null, cofreAcessoAte: new Date(agora.getTime() + COFRE_ACESSO_MIN * MIN) } });
  await limpar([chaveCofre(quem.id)]);
  await registrarLog(quem, "LEADS", `Cofre dos leads: acesso liberado por ${COFRE_ACESSO_MIN} minutos`, null);
  return { ok: true, mensagem: `Acesso liberado por ${COFRE_ACESSO_MIN} minutos.` };
}

/** Fecha o acesso antes dos 20 minutos. */
export async function fecharCofre(sessaoId: string, quem: Quem) {
  await prisma.sessao.update({ where: { id: sessaoId }, data: { cofreAcessoAte: null, cofreHash: null } });
  await registrarLog(quem, "LEADS", "Cofre dos leads: acesso fechado", null);
}

/** Libera a tela Número da plataforma com a senha de login do Super Admin (20 minutos). */
export async function entrarNaPlataforma(sessaoId: string, quem: Quem, senhaLogin: string, agora = new Date()): Promise<RespostaCofre> {
  const bloq = await bloqueio(chavePlataforma(quem.id), agora);
  if (bloq) return { ok: false, mensagem: bloq };
  const u = await prisma.usuario.findUnique({ where: { id: quem.id }, select: { senhaHash: true, cargo: true } });
  const certa = !!u && u.cargo === Cargo.SUPERADMIN && (await conferirSenha(senhaLogin, u.senhaHash));
  if (!certa) {
    const bloqueou = await registrarErro(chavePlataforma(quem.id), COFRE_MAX_ERROS, agora);
    await registrarLog(quem, "SENHA", "Número da plataforma: senha errada", null);
    if (bloqueou) {
      await registrarLog(quem, "SENHA", "Número da plataforma: bloqueado por 5 senhas erradas", null);
      await avisarSuperAdmins("🔐 Alerta: a tela Número da plataforma foi bloqueada por 5 senhas erradas. Se não foi você, troque a sua senha.").catch(() => undefined);
      return { ok: false, mensagem: "Senha errada. Acesso bloqueado por 15 minutos." };
    }
    return { ok: false, mensagem: "Senha errada." };
  }
  await prisma.sessao.update({ where: { id: sessaoId }, data: { plataformaAcessoAte: new Date(agora.getTime() + COFRE_ACESSO_MIN * MIN) } });
  await limpar([chavePlataforma(quem.id)]);
  await registrarLog(quem, "ENTRADA", `Número da plataforma: acesso liberado por ${COFRE_ACESSO_MIN} minutos`, null);
  return { ok: true, mensagem: `Acesso liberado por ${COFRE_ACESSO_MIN} minutos.` };
}

/** Limpeza: hashes de senhas com mais de 90 dias. */
export async function limparSenhasVelhas(agora = new Date()) {
  await prisma.senhaCofreUsada.deleteMany({ where: { criadoEm: { lt: new Date(agora.getTime() - 90 * 24 * 3600_000) } } });
}

/** Estado do cofre da sessão atual (para as telas). */
export async function estadoCofre() {
  const s = await obterSessao();
  if (!s || s.usuario.cargo !== Cargo.SUPERADMIN) return null;
  const agora = new Date();
  return { sessaoId: s.id, liberado: cofreLiberado(s, agora), ate: s.cofreAcessoAte, plataforma: plataformaLiberada(s, agora), plataformaAte: s.plataformaAcessoAte, quem: s.usuario };
}
