// Envio de e-mail pelo Resend (decisão #9).
// Sem RESEND_API_KEY (desenvolvimento), o e-mail é apenas mostrado no console do servidor.
import "server-only";
import { IS_PRODUCTION } from "@/lib/env";

type Email = { para: string; assunto: string; html: string; texto: string };

export async function enviarEmail({ para, assunto, html, texto }: Email): Promise<boolean> {
  const chave = process.env.RESEND_API_KEY;
  const de = process.env.EMAIL_FROM || "FilaPro Leads <nao-responda@filaproleads.com.br>";

  if (!chave) {
    if (IS_PRODUCTION) {
      console.error("[email] RESEND_API_KEY não configurada — e-mail NÃO enviado para", para);
      return false;
    }
    console.log(`\n[email de desenvolvimento]\nPara: ${para}\nAssunto: ${assunto}\n${texto}\n`);
    return true;
  }

  const resp = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: de, to: [para], subject: assunto, html, text: texto }),
  });
  if (!resp.ok) {
    console.error("[email] falha no Resend:", resp.status, await resp.text().catch(() => ""));
    return false;
  }
  return true;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Link de uso único para criar uma nova senha (decisão #164 — S9 do Módulo 1): nunca leva senha. */
export function emailLinkRecuperacao(nome: string, link: string, minutos: number) {
  const texto =
    `Olá, ${nome}.\n\nPara criar uma nova senha no FilaPro Leads, abra o link abaixo (vale por ${minutos} minutos e só pode ser usado uma vez):\n\n${link}\n\n` +
    `Se você não pediu, ignore este e-mail: sua senha atual continua valendo.`;
  const html =
    `<p>Olá, ${esc(nome)}.</p><p>Para criar uma nova senha no <b>FilaPro Leads</b>, use o botão abaixo. O link vale por <b>${minutos} minutos</b> e só pode ser usado <b>uma vez</b>.</p>` +
    `<p><a href="${link}" style="display:inline-block;background:#16a34a;color:#fff;font-weight:bold;padding:12px 20px;border-radius:10px;text-decoration:none">Criar nova senha</a></p>` +
    `<p style="font-size:12px;color:#5b6b62">Se o botão não abrir, copie este endereço no navegador:<br>${link}</p>` +
    `<p style="color:#5b6b62">Se você não pediu, ignore este e-mail: sua senha atual continua valendo.</p>`;
  return { texto, html };
}

export function emailSenhaAlterada(nome: string, quando: string, ip: string) {
  const texto =
    `Olá, ${nome}.\n\nA senha da sua conta no FilaPro Leads foi definida em ${quando} (endereço de internet: ${ip}).\n\n` +
    `Foi você? Então não precisa fazer nada. Os outros aparelhos conectados foram desconectados por segurança.\n\n` +
    `Não reconhece? Use "Esqueci minha senha" na tela de login agora mesmo e avise o suporte.`;
  const html =
    `<p>Olá, ${esc(nome)}.</p><p>A senha da sua conta no <b>FilaPro Leads</b> foi definida em <b>${esc(quando)}</b> (endereço de internet: ${esc(ip)}).</p>` +
    `<p>Foi você? Então não precisa fazer nada. Os outros aparelhos conectados foram desconectados por segurança.</p>` +
    `<p style="color:#b42318"><b>Não reconhece?</b> Use “Esqueci minha senha” na tela de login agora mesmo e avise o suporte.</p>`;
  return { texto, html };
}

/** Aviso ao dono quando a conta entra em proteção por muitas tentativas de vários endereços (decisão #160). */
export function emailContaProtegida(nome: string) {
  const texto =
    `Olá, ${nome}.\n\nDetectamos muitas tentativas erradas de entrar na sua conta do FilaPro Leads, vindas de vários endereços de internet. ` +
    `Por segurança, a entrada pela senha ficou bloqueada por 15 minutos.\n\n` +
    `Foi você? Espere 15 minutos, ou use "Esqueci minha senha" na tela de login: o link enviado para este e-mail cria uma nova senha e libera a entrada.\n\n` +
    `Não foi você? Pode ignorar: sua senha continua segura. Se quiser, troque-a depois de entrar.`;
  const html =
    `<p>Olá, ${esc(nome)}.</p><p>Detectamos <b>muitas tentativas erradas</b> de entrar na sua conta do <b>FilaPro Leads</b>, vindas de vários endereços de internet. Por segurança, a entrada pela senha ficou bloqueada por 15 minutos.</p>` +
    `<p><b>Foi você?</b> Espere 15 minutos, ou use “Esqueci minha senha” na tela de login: o link enviado para este e-mail cria uma nova senha e libera a entrada.</p>` +
    `<p style="color:#5b6b62"><b>Não foi você?</b> Pode ignorar: sua senha continua segura. Se quiser, troque-a depois de entrar.</p>`;
  return { texto, html };
}

/** Aviso à pessoa quando a verificação por código dela é congelada por 10 erros (decisão #166; o Super Admin segue no alerta do WhatsApp). */
export function emailVerificacaoBloqueada(nome: string, ip: string) {
  const texto =
    `Olá, ${nome}.\n\nDetectamos 10 códigos errados da verificação em duas etapas da sua conta do FilaPro Leads em 15 minutos (último endereço de internet: ${ip}). ` +
    `Por segurança, a verificação por código ficou bloqueada por 15 minutos; os códigos de recuperação continuam funcionando.\n\n` +
    `Não foi você? Alguém pode ter descoberto a sua senha: troque-a (Esqueci minha senha, na tela de login) e avise o suporte.`;
  const html =
    `<p>Olá, ${esc(nome)}.</p><p>Detectamos <b>10 códigos errados</b> da verificação em duas etapas da sua conta do <b>FilaPro Leads</b> em 15 minutos (último endereço de internet: ${esc(ip)}). Por segurança, a verificação por código ficou bloqueada por 15 minutos; os códigos de recuperação continuam funcionando.</p>` +
    `<p style="color:#b42318"><b>Não foi você?</b> Alguém pode ter descoberto a sua senha: troque-a (“Esqueci minha senha”, na tela de login) e avise o suporte.</p>`;
  return { texto, html };
}

/** Aviso à pessoa quando alguém redefine a verificação em duas etapas dela (decisão #166). */
export function emailVerificacaoRedefinida(nome: string, quem: string, quando: string) {
  const texto =
    `Olá, ${nome}.\n\nA verificação em duas etapas da sua conta do FilaPro Leads foi redefinida por ${quem} em ${quando}. ` +
    `Você entra só com a senha e pode ativá-la de novo no menu Segurança.\n\n` +
    `Você não pediu isso? Avise o suporte e troque a sua senha.`;
  const html =
    `<p>Olá, ${esc(nome)}.</p><p>A <b>verificação em duas etapas</b> da sua conta do <b>FilaPro Leads</b> foi redefinida por <b>${esc(quem)}</b> em ${esc(quando)}. Você entra só com a senha e pode ativá-la de novo no menu <b>Segurança</b>.</p>` +
    `<p style="color:#b42318"><b>Você não pediu isso?</b> Avise o suporte e troque a sua senha.</p>`;
  return { texto, html };
}

/** Aviso ao e-mail ANTIGO quando o e-mail da conta é trocado por um administrador. */
export function emailEmailAlterado(nome: string, novo: string, quem: string, quando: string) {
  const texto =
    `Olá, ${nome}.\n\nO e-mail da sua conta no FilaPro Leads foi alterado por ${quem} em ${quando}. O novo e-mail de acesso é ${novo}. ` +
    `Sua senha continua a mesma e as sessões abertas foram encerradas.\n\nVocê não esperava essa troca? Avise o suporte.`;
  const html =
    `<p>Olá, ${esc(nome)}.</p><p>O e-mail da sua conta no <b>FilaPro Leads</b> foi alterado por <b>${esc(quem)}</b> em ${esc(quando)}. O novo e-mail de acesso é <b>${esc(novo)}</b>. Sua senha continua a mesma e as sessões abertas foram encerradas.</p>` +
    `<p style="color:#b42318"><b>Você não esperava essa troca?</b> Avise o suporte.</p>`;
  return { texto, html };
}

/** Senha provisória enviada por um administrador: vale por poucas horas e a pessoa troca no primeiro acesso. */
export function emailSenhaProvisoria(nome: string, senha: string, quem: string, horas: number) {
  const site = process.env.NEXT_PUBLIC_SITE_URL || "https://filaproleads.com.br";
  const texto =
    `Olá, ${nome}.\n\n${quem} gerou uma senha provisória para você entrar no FilaPro Leads:\n\n${senha}\n\n` +
    `Ela vale por ${horas} horas e, ao entrar em ${site}, você será levado(a) a criar a sua senha definitiva. A senha anterior deixou de valer.\n\n` +
    `Você não esperava este e-mail? Avise o suporte.`;
  const html =
    `<p>Olá, ${esc(nome)}.</p><p>${esc(quem)} gerou uma <b>senha provisória</b> para você entrar no <b>FilaPro Leads</b>:</p>` +
    `<p style="font-size:20px;font-family:monospace;font-weight:bold;background:#f1f5f3;padding:10px 14px;border-radius:8px;display:inline-block">${esc(senha)}</p>` +
    `<p>Ela vale por <b>${horas} horas</b>. Ao entrar em <a href="${site}">${site}</a>, você criará a sua senha definitiva. A senha anterior deixou de valer.</p>` +
    `<p style="color:#b42318"><b>Não esperava este e-mail?</b> Avise o suporte.</p>`;
  return { texto, html };
}
