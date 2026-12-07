"use server";

// Super Admin → Empresas (decisões #22–#24, #30, #40).
import { trocarEmailDoUsuario, enviarSenhaProvisoria } from "@/lib/auth/conta-acesso";
import { revalidatePath } from "next/cache";
import { prisma, Cargo, Modulo, StatusUsuario } from "@filapro/db";
import { encerrarAcessoDaEmpresa } from "@/lib/auth/encerrar-acesso";
import { exigirSuperAdmin } from "@/lib/auth/exigir";
import { redefinirDoisFatores } from "@/lib/auth/dois-fatores";
import { enviarEmail, emailVerificacaoRedefinida } from "@/lib/email";
import { registrarLog } from "@/lib/logs";
import { lerLimite } from "@/lib/limite";
import { PERMISSOES } from "@/lib/menu";
import { criarConta, criarUsuarioNaEmpresa, enviarEmailBoasVindas, novoVencimento, validarComprador } from "@/lib/contas";
import { novoSdrAte } from "@filapro/db";
import { desligarAssinatura, sincronizarAssinatura } from "@/lib/assinatura";

type R = { ok: boolean; mensagem: string };
const t = (f: FormData, k: string, max = 120) => String(f.get(k) ?? "").trim().slice(0, max);
const n = (f: FormData, k: string) => {
  const v = parseInt(String(f.get(k) ?? ""), 10);
  return Number.isFinite(v) && v > 0 ? v : null;
};

/** Limite do pacote: do plano; no Personalizado, o informado pelo Super Admin. */
async function limiteDoPlano(planoId: string, limiteInformado: number | null) {
  const plano = await prisma.plano.findUnique({ where: { id: planoId } });
  if (!plano || plano.modulo !== Modulo.EMPRESARIAL) return { erro: "Escolha um pacote empresarial." } as const;
  const limite = plano.personalizado ? limiteInformado : plano.usuarios;
  if (!limite || limite < 1) return { erro: "Informe a quantidade de usuários do pacote Personalizado." } as const;
  return { plano, limite } as const;
}

export async function criarEmpresa(form: FormData): Promise<R> {
  await exigirSuperAdmin();
  const nomeEmpresa = t(form, "nomeEmpresa", 80);
  if (nomeEmpresa.length < 2) return { ok: false, mensagem: "Informe o nome da empresa." };
  const r = await limiteDoPlano(t(form, "planoId"), n(form, "limite"));
  if ("erro" in r) return { ok: false, mensagem: r.erro! };

  const admin = { nome: t(form, "adminNome", 80), email: t(form, "adminEmail").toLowerCase(), whatsapp: t(form, "adminWhatsapp", 30) };
  const erro = validarComprador({ ...admin, whatsapp: admin.whatsapp || "0000000000" }, false);
  if (erro) return { ok: false, mensagem: erro };
  if (await prisma.usuario.findUnique({ where: { email: admin.email } })) {
    return { ok: false, mensagem: `O e-mail ${admin.email} já tem acesso ao FilaPro Leads.` };
  }

  const prazoDias = n(form, "prazoDias") ?? r.plano.prazoDias;
  const conta = await criarConta({
    modulo: Modulo.EMPRESARIAL,
    nomeConta: nomeEmpresa,
    pacote: r.plano.nome,
    planoId: r.plano.id,
    limiteUsuarios: r.limite,
    prazoDias,
    limiteLeads: r.plano.limiteLeads,
    usuario: admin,
  });
  // Caixinha "Liberar SDR": já cria a empresa com o SDR liberado por 30 dias (decisão #297)
  if (form.get("liberarSdr") === "on") {
    await prisma.empresa.update({ where: { id: conta.empresa.id }, data: { sdrAte: novoSdrAte(null) } });
    await registrarLog(null, "PAGAMENTOS", `SDR liberado na criação de ${nomeEmpresa}`);
  }
  const enviado = await enviarEmailBoasVindas(admin.nome, admin.email, conta.linkSenha, r.plano.nome, Modulo.EMPRESARIAL);
  revalidatePath("/empresas");
  return {
    ok: true,
    mensagem: enviado
      ? `Empresa ${nomeEmpresa} criada. Acesso do Admin enviado para ${admin.email}.`
      : `Empresa criada, mas o e-mail não foi enviado. Use “Esqueci minha senha” para ${admin.email}.`,
  };
}

/** Troca o pacote. Ao diminuir, os usuários existentes continuam (decisão #24). */
export async function alterarPacote(empresaId: string, form: FormData): Promise<R> {
  await exigirSuperAdmin();
  const r = await limiteDoPlano(t(form, "planoId"), n(form, "limite"));
  if ("erro" in r) return { ok: false, mensagem: r.erro! };
  // Quantidade de pacotes (decisão #113): usuários, disparos e leads do plano × pacotes
  const pacotes = r.plano.personalizado ? 1 : Math.max(1, Math.min(Math.max(1, r.plano.maxPacotes), n(form, "pacotes") ?? 1));
  const limite = r.plano.personalizado ? r.limite : r.limite * pacotes;
  const e = await prisma.empresa.update({
    where: { id: empresaId },
    data: {
      pacote: r.plano.nome, planoId: r.plano.id, limiteUsuarios: limite, pacotes,
      ...(r.plano.personalizado ? {} : {
        limiteDisparos: r.plano.disparosPorPeriodo != null ? r.plano.disparosPorPeriodo * pacotes : null,
        limiteLeads: r.plano.limiteLeads != null ? r.plano.limiteLeads * pacotes : null,
      }),
    },
  });
  // Cobrança automática (decisão #124, item d): o valor do próximo período acompanha o pacote
  await sincronizarAssinatura(empresaId);
  const usuarios = await prisma.usuario.count({ where: { empresaId, cargo: Cargo.USUARIO } });
  revalidatePath("/empresas");
  return {
    ok: true,
    mensagem:
      usuarios > limite
        ? `${e.nome}: pacote ${r.plano.nome} (${limite} usuários). Os ${usuarios} usuários atuais continuam; novos ficam bloqueados até ficar dentro do limite.`
        : `${e.nome}: pacote alterado para ${r.plano.nome} (${limite} usuários).`,
  };
}

export async function prorrogarEmpresa(empresaId: string): Promise<R> {
  await exigirSuperAdmin();
  const e = await prisma.empresa.findUnique({ where: { id: empresaId } });
  if (!e) return { ok: false, mensagem: "Empresa não encontrada." };
  const plano = e.planoId ? await prisma.plano.findUnique({ where: { id: e.planoId } }) : null;
  const dias = plano?.prazoDias ?? e.prazoDias;
  const nova = novoVencimento(e.expiraEm, dias);
  await prisma.empresa.update({
    where: { id: empresaId },
    data: { expiraEm: nova, tokenRenovacao: null, avisoRenovacao10Em: null, avisoRenovacao3Em: null },
  });
  // Cobrança automática (decisão #124, item b): a próxima cobrança passa para o novo vencimento
  await sincronizarAssinatura(empresaId);
  revalidatePath("/empresas");
  revalidatePath("/usuarios-individuais");
  return { ok: true, mensagem: `${e.nome}: prorrogado por ${dias} dias, até ${nova.toLocaleDateString("pt-BR")}.` };
}

/** Libera o SDR por mais 30 dias (decisão #257): cortesia ou PIX manual. Vale para empresa e conta individual; não mexe no plano principal. */
export async function liberarSdr(empresaId: string): Promise<R> {
  await exigirSuperAdmin();
  const e = await prisma.empresa.findUnique({ where: { id: empresaId } });
  if (!e) return { ok: false, mensagem: "Empresa não encontrada." };
  const nova = novoSdrAte(e.sdrAte);
  await prisma.empresa.update({ where: { id: empresaId }, data: { sdrAte: nova, sdrAviso10Em: null, sdrAviso3Em: null } });
  await registrarLog(null, "PAGAMENTOS", `SDR liberado manualmente por 30 dias para ${e.nome} (até ${nova.toLocaleDateString("pt-BR")})`);
  revalidatePath("/empresas");
  revalidatePath("/usuarios-individuais");
  return { ok: true, mensagem: `${e.nome}: SDR liberado até ${nova.toLocaleDateString("pt-BR")}.` };
}

/** Tira o SDR da conta (encerra agora). */
export async function tirarSdr(empresaId: string): Promise<R> {
  await exigirSuperAdmin();
  const e = await prisma.empresa.findUnique({ where: { id: empresaId } });
  if (!e) return { ok: false, mensagem: "Empresa não encontrada." };
  await prisma.empresa.update({ where: { id: empresaId }, data: { sdrAte: null, sdrAviso10Em: null, sdrAviso3Em: null } });
  await registrarLog(null, "PAGAMENTOS", `SDR retirado manualmente de ${e.nome}`);
  revalidatePath("/empresas");
  revalidatePath("/usuarios-individuais");
  return { ok: true, mensagem: `${e.nome}: SDR retirado.` };
}

export async function alternarEmpresaAtiva(empresaId: string): Promise<R> {
  await exigirSuperAdmin();
  const e = await prisma.empresa.findUnique({ where: { id: empresaId } });
  if (!e) return { ok: false, mensagem: "Empresa não encontrada." };
  await prisma.empresa.update({ where: { id: empresaId }, data: { ativa: !e.ativa } });
  if (e.ativa) await encerrarAcessoDaEmpresa(empresaId); // inativada: derruba as sessões e as notificações (decisão #158)
  revalidatePath("/empresas");
  return { ok: true, mensagem: `${e.nome} ${e.ativa ? "inativada: os usuários não entram mais" : "ativada"}.` };
}

/** Limite de leads da conta (decisão #58): vazio = ilimitado. Vale para empresas e contas individuais. */
export async function definirLimiteLeads(empresaId: string, form: FormData): Promise<R> {
  await exigirSuperAdmin();
  const e = await prisma.empresa.findUnique({ where: { id: empresaId } });
  if (!e) return { ok: false, mensagem: "Conta não encontrada." };
  const limite = lerLimite(form);
  if (limite === "erro") return { ok: false, mensagem: "Informe o máximo de leads ou marque “Ilimitado”." };
  await prisma.empresa.update({ where: { id: empresaId }, data: { limiteLeads: limite } });
  revalidatePath("/empresas");
  revalidatePath("/usuarios-individuais");
  return { ok: true, mensagem: `${e.nome}: limite de leads ${limite == null ? "ilimitado" : `de ${limite.toLocaleString("pt-BR")}`}.` };
}

/** Treinamento da IA da conta (decisão #77): liga/desliga, limites e liberação das páginas do mês. Empresas e individuais. */
export async function definirTreinoIA(empresaId: string, form: FormData): Promise<R> {
  await exigirSuperAdmin();
  const e = await prisma.empresa.findUnique({ where: { id: empresaId } });
  if (!e) return { ok: false, mensagem: "Conta não encontrada." };
  const limiteMateriais = lerLimite(form, "limiteMateriais");
  if (limiteMateriais === "erro") return { ok: false, mensagem: "Informe o máximo de materiais ou marque “Ilimitado”." };
  const limitePaginasMes = lerLimite(form, "limitePaginasMes");
  if (limitePaginasMes === "erro") return { ok: false, mensagem: "Informe o máximo de páginas por mês ou marque “Ilimitado”." };
  const treinarIA = form.get("treinarIA") === "on";
  await prisma.empresa.update({ where: { id: empresaId }, data: { treinarIA, limiteMateriais, limitePaginasMes } });
  // "Liberar": zera as páginas do mês e os materiais do período (decisões #77 e #91 — liberação pelo Super Admin)
  if (form.get("zerarMes") === "on") await prisma.fichaEmpresa.updateMany({ where: { empresaId }, data: { paginasMes: 0, materiaisPeriodo: 0 } });
  revalidatePath("/empresas");
  revalidatePath("/usuarios-individuais");
  return { ok: true, mensagem: `${e.nome}: treinamento da IA ${treinarIA ? "ligado" : "desligado"}.` };
}

/** Leads de anúncios da conta (decisão #94): o Super Admin liga/desliga. Empresas e individuais. */
export async function alternarLeadsAnuncios(empresaId: string): Promise<R> {
  await exigirSuperAdmin();
  const e = await prisma.empresa.findUnique({ where: { id: empresaId } });
  if (!e) return { ok: false, mensagem: "Conta não encontrada." };
  await prisma.empresa.update({ where: { id: empresaId }, data: { leadsAnuncios: !e.leadsAnuncios } });
  revalidatePath("/empresas");
  revalidatePath("/usuarios-individuais");
  return { ok: true, mensagem: `${e.nome}: leads de anúncios ${e.leadsAnuncios ? "desligado" : "ligado"}.` };
}

/** WhatsApps extras dados pelo Super Admin sem pedido (Individual — decisão #95, item 5). */
export async function definirExtras(empresaId: string, quantidade: number): Promise<R> {
  await exigirSuperAdmin();
  const e = await prisma.empresa.findUnique({ where: { id: empresaId } });
  if (!e || e.modulo !== Modulo.INDIVIDUAL) return { ok: false, mensagem: "Só contas do plano Individual têm WhatsApp extra." };
  const n = Math.floor(Number(quantidade));
  if (!Number.isFinite(n) || n < 0 || n > 9) return { ok: false, mensagem: "Informe de 0 a 9 extras." };
  await prisma.empresa.update({ where: { id: empresaId }, data: { whatsappsExtras: n } });
  // Diminuiu: saem os mais recentes; aumentou: os números aparecem na tela WhatsApp do usuário
  const { sincronizarExtrasDaConta } = await import("@/lib/whatsapp-extra");
  await sincronizarExtrasDaConta(empresaId);
  // Cobrança automática (decisão #124, item k da #125): os extras entram no valor do próximo período
  await sincronizarAssinatura(empresaId);
  revalidatePath("/usuarios-individuais");
  return { ok: true, mensagem: `${e.nome}: ${1 + n} WhatsApp${n ? "s" : ""} (${n} extra${n === 1 ? "" : "s"}).` };
}

/** Desliga a cobrança automática no cartão da conta (decisão #124, itens e e i): empresas e contas individuais. */
export async function desligarCobrancaAutomaticaSA(empresaId: string): Promise<R> {
  const s = await exigirSuperAdmin();
  const r = await desligarAssinatura(empresaId, s.usuario);
  revalidatePath("/empresas");
  revalidatePath("/usuarios-individuais");
  return r;
}

/** Decisão #166: o Super Admin redefine a verificação em duas etapas do Admin de uma empresa que perdeu o celular e os códigos. */
export async function redefinirVerificacaoAdmin(usuarioId: string): Promise<R> {
  const s = await exigirSuperAdmin();
  const u = await prisma.usuario.findUnique({ where: { id: usuarioId } });
  if (!u || u.cargo !== Cargo.ADMIN_EMPRESA) return { ok: false, mensagem: "Usuário não encontrado." };
  if (!u.doisFatoresAtivo) return { ok: false, mensagem: `${u.nome} não usa a verificação em duas etapas.` };
  await redefinirDoisFatores(u.id);
  await registrarLog(s.usuario, "USUARIOS", `Verificação em duas etapas redefinida para ${u.nome} (${u.email})`, u.empresaId);
  const quando = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
  const { texto, html } = emailVerificacaoRedefinida(u.nome, "o suporte do FilaPro Leads", quando);
  await enviarEmail({ para: u.email, assunto: "Sua verificação em duas etapas foi redefinida — FilaPro Leads", texto, html }).catch(() => undefined);
  revalidatePath("/empresas");
  return { ok: true, mensagem: `Verificação de ${u.nome} redefinida: entra só com a senha e pode ativá-la de novo em Segurança.` };
}

/** Super Admin cria um usuário da equipe dentro de qualquer empresa, respeitando o limite do pacote (decisão #297). */
export async function criarUsuarioDaEmpresa(empresaId: string, form: FormData): Promise<R> {
  await exigirSuperAdmin();
  const empresa = await prisma.empresa.findUnique({ where: { id: empresaId } });
  if (!empresa || empresa.modulo !== Modulo.EMPRESARIAL) return { ok: false, mensagem: "Empresa não encontrada." };
  const dados = { nome: t(form, "nome", 80), email: t(form, "email").toLowerCase(), whatsapp: t(form, "whatsapp", 30) };
  const erro = validarComprador(dados, false);
  if (erro) return { ok: false, mensagem: erro };
  // Só usuários ATIVOS ocupam vaga; o Admin não conta (decisões #23 e #50)
  const ativos = await prisma.usuario.count({ where: { empresaId, cargo: Cargo.USUARIO, status: StatusUsuario.ATIVO } });
  if (ativos >= empresa.limiteUsuarios) {
    return { ok: false, mensagem: `Limite do pacote atingido (${ativos} / ${empresa.limiteUsuarios}). Aumente o pacote em “Alterar pacote”.` };
  }
  if (await prisma.usuario.findUnique({ where: { email: dados.email } })) {
    return { ok: false, mensagem: `O e-mail ${dados.email} já tem acesso ao FilaPro Leads.` };
  }
  const limiteLeads = lerLimite(form);
  if (limiteLeads === "erro") return { ok: false, mensagem: "Informe o máximo de leads do usuário ou marque “Ilimitado”." };
  const validas = PERMISSOES.map((p) => p.id) as string[];
  const permissoes = form.getAll("permissoes").map(String).filter((p) => validas.includes(p));
  const { usuario, linkSenha } = await criarUsuarioNaEmpresa(empresaId, { ...dados, permissoes, limiteLeads });
  const enviado = await enviarEmailBoasVindas(usuario.nome, usuario.email, linkSenha, empresa.pacote, Modulo.EMPRESARIAL);
  await registrarLog(null, "USUARIOS", `Usuário criado pelo Super Admin em ${empresa.nome}: ${usuario.nome} (${usuario.email})`);
  revalidatePath("/empresas");
  return {
    ok: true,
    mensagem: enviado ? `Usuário ${usuario.nome} criado em ${empresa.nome}. Link para criar a senha enviado para ${usuario.email}.` : `Usuário criado, mas o e-mail não foi enviado. Use “Esqueci minha senha” para ${usuario.email}.`,
  };
}

/** O Super Admin troca o e-mail do Admin ou de um usuário da equipe de uma empresa: sessões caem e o e-mail antigo é avisado. */
export async function trocarEmailAdmin(usuarioId: string, novoEmail: string): Promise<R> {
  const s = await exigirSuperAdmin();
  const u = await prisma.usuario.findFirst({ where: { id: usuarioId, cargo: { in: [Cargo.ADMIN_EMPRESA, Cargo.USUARIO] }, empresa: { modulo: Modulo.EMPRESARIAL } } });
  if (!u) return { ok: false, mensagem: "Usuário não encontrado." };
  const erro = await trocarEmailDoUsuario(usuarioId, novoEmail, "o suporte do FilaPro Leads");
  if (erro) return { ok: false, mensagem: erro };
  await registrarLog(s.usuario, "USUARIOS", `E-mail de ${u.nome} alterado: ${u.email} → ${novoEmail.trim().toLowerCase()}`, u.empresaId);
  revalidatePath("/empresas");
  return { ok: true, mensagem: `E-mail de ${u.nome} alterado para ${novoEmail.trim().toLowerCase()}. O e-mail antigo foi avisado.` };
}

/** O Super Admin envia senha provisória ao Admin ou a um usuário da equipe de uma empresa (só por e-mail, 24 h, troca obrigatória). */
export async function enviarSenhaProvisoriaAdmin(usuarioId: string): Promise<R> {
  const s = await exigirSuperAdmin();
  const u = await prisma.usuario.findFirst({ where: { id: usuarioId, cargo: { in: [Cargo.ADMIN_EMPRESA, Cargo.USUARIO] }, empresa: { modulo: Modulo.EMPRESARIAL } } });
  if (!u) return { ok: false, mensagem: "Usuário não encontrado." };
  const enviado = await enviarSenhaProvisoria(usuarioId, "o suporte do FilaPro Leads");
  await registrarLog(s.usuario, "USUARIOS", `Senha provisória enviada para ${u.nome} (${u.email})`, u.empresaId);
  revalidatePath("/empresas");
  return enviado ? { ok: true, mensagem: `Senha provisória enviada para ${u.email}. Vale 24 horas e a pessoa cria a definitiva ao entrar.` } : { ok: false, mensagem: "A senha foi gerada, mas o e-mail não saiu. Tente de novo." };
}
