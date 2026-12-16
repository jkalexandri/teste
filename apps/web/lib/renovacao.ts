// Renovação de pacotes (decisões #36, #40, #42–#44).
import "server-only";
import { randomBytes } from "node:crypto";
import { prisma, Cargo, Modulo, StatusUsuario, saldoDisparos, type Empresa, type Pedido, type Prisma } from "@filapro/db";
import { encerrarAcessoDeUsuarios } from "@/lib/auth/encerrar-acesso";
import { enviarEmail } from "@/lib/email";
import { novoVencimento } from "@/lib/contas";
import { formatarReais } from "@/lib/planos";
import { montarAvisoRenovacao } from "@/lib/aviso-renovacao";
import { enviarPelaPlataforma } from "@/lib/avisos-whatsapp";
import { chamarWorker } from "@/lib/worker";
import { canaisDoAviso } from "@filapro/db/src/avisos-tipos";

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://filaproleads.com.br";

/** Quem renova: o Admin da Empresa (Empresarial) ou o próprio usuário (Individual). */
export async function responsavelDaConta(empresa: Pick<Empresa, "id" | "modulo">) {
  return prisma.usuario.findFirst({
    where: { empresaId: empresa.id, cargo: empresa.modulo === Modulo.EMPRESARIAL ? Cargo.ADMIN_EMPRESA : Cargo.USUARIO },
    orderBy: { criadoEm: "asc" },
  });
}

/** Garante um token de renovação para a conta e devolve o link. */
export async function linkRenovacao(empresaId: string) {
  const e = await prisma.empresa.findUnique({ where: { id: empresaId } });
  if (!e) return null;
  let token = e.tokenRenovacao;
  if (!token) {
    token = randomBytes(24).toString("base64url");
    await prisma.empresa.update({ where: { id: empresaId }, data: { tokenRenovacao: token } });
  }
  return `${SITE}/renovar/${token}`;
}

/** Link público para desligar a cobrança automática (Módulo 3, item M8; decisão #273): funciona mesmo com o plano vencido. */
export async function linkDesligarCobranca(empresaId: string) {
  const l = await linkRenovacao(empresaId);
  return l ? l.replace("/renovar/", "/desligar-cobranca/") : null;
}

export async function enviarAvisoRenovacao(empresa: Empresa, diasRestantes: number) {
  const resp = await responsavelDaConta(empresa);
  if (!resp) return false;
  const link = await linkRenovacao(empresa.id);
  const data = empresa.expiraEm.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const quando = diasRestantes <= 0 ? "vence hoje" : `vence em ${diasRestantes} ${diasRestantes === 1 ? "dia" : "dias"} (${data})`;
  const { texto, html } = montarAvisoRenovacao({ nome: resp.nome, empresa: empresa.nome, pacote: empresa.pacote, quando, link: link ?? "" });
  // Decisão #42: também pelo WhatsApp (número da plataforma), quando o responsável tem WhatsApp cadastrado.
  // Tipo "renovacao" do painel de Avisos (decisão #439): WhatsApp e celular conforme os canais do responsável; o e-mail sai sempre.
  const canais = await canaisDoAviso(resp.id, "renovacao");
  if (canais.whatsapp && resp.whatsapp) await enviarPelaPlataforma(resp.whatsapp, texto);
  // Caminho do link (/renovar/...) sem "new URL", que poderia quebrar o envio do e-mail se o endereço do site estiver mal configurado
  if (canais.celular) await chamarWorker(`/push/${resp.id}/enviar`, { texto: texto.slice(0, 280), url: link?.startsWith(SITE) ? link.slice(SITE.length) || "/dashboard" : "/dashboard", tipo: "renovacao" }).catch(() => undefined);
  return enviarEmail({ para: resp.email, assunto: `Renove seu acesso ao FilaPro Leads — ${quando}`, texto, html });
}

/** Aviso para quem tem cobrança automática no cartão (decisão #124, item g): um só, 3 dias antes, sem o link de renovação. */
export async function enviarAvisoRenovacaoAutomatica(empresa: Empresa) {
  const resp = await responsavelDaConta(empresa);
  if (!resp) return false;
  const data = empresa.expiraEm.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const linkDesligar = await linkDesligarCobranca(empresa.id);
  const texto =
    `Olá, ${resp.nome}.\n\nSeu acesso ao FilaPro Leads (${empresa.nome}, plano ${empresa.pacote}) será renovado automaticamente em ${data}, ` +
    `com cobrança no cartão cadastrado.\n\nSe quiser desligar a cobrança automática, acesse (funciona mesmo depois do vencimento):\n${linkDesligar}`;
  const html =
    `<p>Olá, ${resp.nome}.</p><p>Seu acesso ao <b>FilaPro Leads</b> (${empresa.nome}, plano ${empresa.pacote}) será <b>renovado automaticamente em ${data}</b>, ` +
    `com cobrança no cartão cadastrado.</p><p>Se quiser desligar a cobrança automática, <a href="${linkDesligar}">clique aqui</a> (funciona mesmo depois do vencimento).</p>`;
  // Tipo "cobranca-cartao" do painel de Avisos (decisão #439): WhatsApp e celular conforme os canais do responsável; o e-mail sai sempre.
  const canais = await canaisDoAviso(resp.id, "cobranca-cartao");
  if (canais.whatsapp && resp.whatsapp) await enviarPelaPlataforma(resp.whatsapp, texto);
  if (canais.celular) await chamarWorker(`/push/${resp.id}/enviar`, { texto: texto.slice(0, 280), url: "/dashboard", tipo: "cobranca-cartao" }).catch(() => undefined);
  return enviarEmail({ para: resp.email, assunto: `Seu acesso ao FilaPro Leads será renovado automaticamente em ${data}`, texto, html });
}

/** Aplica um pedido de renovação confirmado: troca o plano (se mudou) e soma o prazo. */
export async function aplicarRenovacao(pedido: Pedido, tx: Prisma.TransactionClient) {
  if (!pedido.empresaId) throw new Error("Pedido de renovação sem conta.");
  const e = await tx.empresa.findUnique({ where: { id: pedido.empresaId } });
  if (!e) throw new Error("Conta da renovação não encontrada.");
  const plano = await tx.plano.findUnique({ where: { id: pedido.planoId } });
  // Upgrade feito pelo dono (decisão #125): vindo do Free, começa hoje (os dias do teste não somam — item d);
  // entre dois planos por disparo, os disparos que sobraram passam para o novo período (item c)
  const anterior = pedido.upgrade && e.planoId ? await tx.plano.findUnique({ where: { id: e.planoId } }) : null;
  const doFree = pedido.upgrade && !!anterior?.gratis;
  const sobra = pedido.upgrade && anterior && !anterior.gratis && e.limiteDisparos != null && plano?.disparosPorPeriodo != null
    ? (await saldoDisparos(tx, e))?.restantes ?? 0
    : 0;
  // Novo período do plano: o contador de materiais da IA zera (decisão #91)
  await tx.fichaEmpresa.updateMany({ where: { empresaId: e.id }, data: { materiaisPeriodo: 0 } });
  // Pacotes de usuários (decisão #113): disparos e leads acompanham a quantidade de pacotes
  const pacotes = e.modulo === Modulo.EMPRESARIAL ? Math.max(1, pedido.pacotes) : 1;
  const mudouLimites = !!plano && (plano.id !== e.planoId || pacotes !== e.pacotes);
  const atualizada = await tx.empresa.update({
    where: { id: e.id },
    data: {
      pacote: pedido.planoNome,
      planoId: pedido.planoId,
      // Individual: sempre 1. Empresarial: usuários do novo plano (existentes continuam — decisão #24).
      limiteUsuarios: e.modulo === Modulo.INDIVIDUAL ? 1 : pedido.usuarios ?? e.limiteUsuarios,
      prazoDias: pedido.prazoDias,
      expiraEm: novoVencimento(doFree ? new Date() : e.expiraEm, pedido.prazoDias),
      // Plano pago não tem limite de disparos do teste grátis.
      limiteDisparos: plano?.gratis ? e.limiteDisparos : plano?.disparosPorPeriodo != null ? plano.disparosPorPeriodo * pacotes : null,
      pacotes,
      // Novo período de disparos: o saldo e os pacotes extras não passam para o período seguinte (decisão #102),
      // exceto no upgrade entre planos por disparo, que leva as sobras (decisão #125)
      inicioPeriodo: new Date(),
      disparosExtras: sobra,
      // Trocou de plano: passa a valer o limite de leads do novo plano (decisão #58).
      // Trocou de plano: também os limites de treinamento da IA (decisão #77).
      // Mudou o plano ou a quantidade de pacotes: leads = plano × pacotes (decisão #113)
      ...(mudouLimites ? { limiteLeads: plano!.limiteLeads == null ? null : plano!.limiteLeads * pacotes, limiteMateriais: plano!.limiteMateriais, limitePaginasMes: plano!.limitePaginasMes } : {}),
      // WhatsApps extras: os da renovação (o cliente pode diminuir — decisões #80 e #95)
      ...(e.modulo === Modulo.INDIVIDUAL ? { whatsappsExtras: pedido.whatsappsExtras } : {}),
      // Leads de anúncios: copiado do plano a cada renovação (decisão #94)
      ...(plano ? { leadsAnuncios: plano.leadsAnuncios, redesSociais: plano.redesSociais, permiteDisparos: plano.permiteDisparos } : {}),
      // Novo ciclo: zera os avisos e o link.
      tokenRenovacao: null,
      avisoRenovacao10Em: null,
      avisoRenovacao3Em: null,
    },
  });
  // Diminuiu os usuários (decisão #113): os mais recentes a mais ficam desativados; o Admin escolhe quais reativar
  if (e.modulo === Modulo.EMPRESARIAL) {
    const ativos = await tx.usuario.findMany({ where: { empresaId: e.id, cargo: Cargo.USUARIO, status: StatusUsuario.ATIVO }, orderBy: { criadoEm: "asc" }, select: { id: true } });
    const sobra = ativos.slice(atualizada.limiteUsuarios).map((u) => u.id);
    if (sobra.length) {
      await tx.usuario.updateMany({ where: { id: { in: sobra } }, data: { status: StatusUsuario.BLOQUEADO } });
      await encerrarAcessoDeUsuarios(sobra, tx as never); // desativados pelo pacote menor: sem sessão nem notificação (decisão #158)
    }
  }
  return atualizada;
}

export async function enviarEmailRenovacaoConfirmada(nome: string, email: string, empresa: Empresa, valor: number) {
  const data = empresa.expiraEm.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const texto =
    `Olá, ${nome}.\n\nRecebemos o pagamento de ${formatarReais(valor)}. O acesso de ${empresa.nome} ` +
    `(plano ${empresa.pacote}) foi renovado até ${data}.\n\nEndereço: ${SITE}`;
  const html =
    `<p>Olá, ${nome}.</p><p>Recebemos o pagamento de <b>${formatarReais(valor)}</b>. O acesso de <b>${empresa.nome}</b> ` +
    `(plano ${empresa.pacote}) foi renovado até <b>${data}</b>.</p><p><a href="${SITE}">${SITE}</a></p>`;
  return enviarEmail({ para: email, assunto: "Renovação confirmada — FilaPro Leads", texto, html });
}

/** E-mail de SDR liberado ou renovado (decisão #257). */
export async function enviarEmailSdrConfirmado(nome: string, email: string, empresaNome: string, sdrAte: Date, valor: number) {
  const data = sdrAte.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const texto = `Olá, ${nome}.\n\nRecebemos o pagamento de ${formatarReais(valor)}. O SDR de ${empresaNome} está liberado até ${data}.\n\nEndereço: ${SITE}`;
  const html = `<p>Olá, ${nome}.</p><p>Recebemos o pagamento de <b>${formatarReais(valor)}</b>. O <b>SDR</b> de <b>${empresaNome}</b> está liberado até <b>${data}</b>.</p><p><a href="${SITE}">${SITE}</a></p>`;
  return enviarEmail({ para: email, assunto: "SDR liberado — FilaPro Leads", texto, html });
}

/** Aviso de que o SDR está para vencer (10 e 3 dias antes — decisão #257). A renovação é feita dentro do sistema, na tela do SDR. */
export async function enviarAvisoSdrVencendo(e: Empresa, dias: number) {
  const resp = await responsavelDaConta(e);
  if (!resp) return false;
  const data = (e.sdrAte ?? new Date()).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const quando = dias <= 0 ? "vence hoje" : dias === 1 ? "vence amanhã" : `vence em ${dias} dias`;
  const texto = `Olá, ${resp.nome}.\n\nO SDR de ${e.nome} ${quando} (${data}). Para renovar, entre em ${SITE}, abra o item SDR do menu e clique em Renovar.\n\nSe não renovar, o SDR é bloqueado; o resto da sua conta continua normal.`;
  const html = `<p>Olá, ${resp.nome}.</p><p>O <b>SDR</b> de <b>${e.nome}</b> ${quando} (<b>${data}</b>). Para renovar, entre em <a href="${SITE}">${SITE}</a>, abra o item <b>SDR</b> do menu e clique em <b>Renovar</b>.</p><p>Se não renovar, o SDR é bloqueado; o resto da sua conta continua normal.</p>`;
  return enviarEmail({ para: resp.email, assunto: `Seu SDR ${quando} — FilaPro Leads`, texto, html });
}
