// Troca de e-mail e senha provisória feitas por quem administra a conta (Super Admin e Admin da Empresa).
// - Senha provisória: gerada aqui, vai SÓ por e-mail (quem pediu não a vê), vale 24 h e obriga a criar a definitiva no 1º acesso.
// - Trocar o e-mail derruba as sessões e avisa o e-mail ANTIGO (a senha continua a mesma).
import "server-only";
import { randomInt } from "node:crypto";
import { prisma, gerarHash } from "@filapro/db";
import { encerrarAcessoDeUsuarios } from "@/lib/auth/encerrar-acesso";
import { enviarEmail, emailEmailAlterado, emailSenhaProvisoria } from "@/lib/email";

export const VALIDADE_SENHA_PROVISORIA_H = 24;
const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 120;

/** Senha de 12 caracteres sem letras/números parecidos (0/O, 1/l/I), com maiúscula, minúscula, número e símbolo. */
export function gerarSenhaProvisoria() {
  const grupos = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnpqrstuvwxyz", "23456789", "@#%&*+?"];
  const todos = grupos.join("");
  const c = grupos.map((g) => g[randomInt(g.length)]!);
  while (c.length < 12) c.push(todos[randomInt(todos.length)]!);
  for (let i = c.length - 1; i > 0; i--) { const j = randomInt(i + 1); [c[i], c[j]] = [c[j]!, c[i]!]; }
  return c.join("");
}

/** Troca o e-mail do usuário. Devolve mensagem de erro, ou null se deu certo. */
export async function trocarEmailDoUsuario(usuarioId: string, novo: string, quem: string): Promise<string | null> {
  const email = novo.trim().toLowerCase();
  if (!emailOk(email)) return "Informe um e-mail válido.";
  const u = await prisma.usuario.findUnique({ where: { id: usuarioId } });
  if (!u) return "Usuário não encontrado.";
  if (email === u.email) return "Esse já é o e-mail atual.";
  if (await prisma.usuario.findUnique({ where: { email } })) return `O e-mail ${email} já está em uso.`;
  await prisma.usuario.update({ where: { id: usuarioId }, data: { email } });
  await encerrarAcessoDeUsuarios([usuarioId]);
  const quando = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
  const { texto, html } = emailEmailAlterado(u.nome, email, quem, quando);
  await enviarEmail({ para: u.email, assunto: "O e-mail da sua conta foi alterado — FilaPro Leads", texto, html }).catch(() => undefined);
  return null;
}

/** Gera a senha provisória, invalida a anterior e os links, derruba as sessões e envia por e-mail. Devolve true se o e-mail saiu. */
export async function enviarSenhaProvisoria(usuarioId: string, quem: string): Promise<boolean | null> {
  const u = await prisma.usuario.findUnique({ where: { id: usuarioId } });
  if (!u) return null;
  const senha = gerarSenhaProvisoria();
  await prisma.usuario.update({
    where: { id: usuarioId },
    data: {
      senhaHash: null, linkSenhaHash: null, linkSenhaExpiraEm: null,
      senhaTempHash: await gerarHash(senha), senhaTempExpiraEm: new Date(Date.now() + VALIDADE_SENHA_PROVISORIA_H * 3600_000),
      tentativasFalhas: 0, bloqueadoAte: null,
    },
  });
  await encerrarAcessoDeUsuarios([usuarioId]);
  const { texto, html } = emailSenhaProvisoria(u.nome, senha, quem, VALIDADE_SENHA_PROVISORIA_H);
  return enviarEmail({ para: u.email, assunto: "Sua senha provisória — FilaPro Leads", texto, html }).catch(() => false);
}
