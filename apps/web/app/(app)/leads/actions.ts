"use server";

// Ações da tela Leads (etapa 7 — decisões #53 a #59). Todas conferem a sessão e
// o que o perfil pode fazer (decisão #56) no servidor.
import { revalidatePath } from "next/cache";
import { logDaSessao } from "@/lib/logs";
import { readSheet } from "read-excel-file/node";
import { prisma, Cargo, StatusLead, StatusWhatsapp, enviarLeadsAoSdr } from "@filapro/db";
import { chamarWorker } from "@/lib/worker";
import { obterSessao } from "@/lib/auth/session";
import { motivoSemAcesso } from "@/lib/auth/acesso";
import { adicionarLeads, permissoesLeads, podeVerLead, textoResumo, type Ator, type ResumoImportacao } from "@/lib/leads";
import { decodificarTexto, lerCsv, lerTabela, lerTextoColado, type LinhaLead } from "@/lib/planilha";
import { normalizarTelefone } from "@/lib/telefone";
import { LISTA_STATUS } from "@/lib/leads-status";
import { cofreLiberado } from "@/lib/auth/cofre";

/** Super Admin mexendo em dado de outro usuário: só com o cofre aberto (decisão #214). */
async function exigirCofreSeOutro(a: Ator, donoId: string) {
  if (a.cargo !== Cargo.SUPERADMIN || donoId === a.id) return;
  if (!cofreLiberado(await obterSessao())) throw new Error("Acesso aos leads dos usuários bloqueado. Peça a senha.");
}

/** `importacaoId`: o cadastro virou uma importação com teste de WhatsApp (decisão #213); a tela acompanha o progresso e mostra o relatório. */
type R = { ok: boolean; mensagem: string; resumo?: ResumoImportacao; importacaoId?: string };
const MAX_LINHAS = 2_000; // por importação (cada número é testado no WhatsApp, aos poucos — decisão #213)
const MAX_ARQUIVO = 10 * 1024 * 1024; // 10 MB

/** Sessão válida com acesso à tela Leads (Usuário precisa da permissão "leads" — decisão #47). */
async function ator(): Promise<Ator> {
  const s = await obterSessao();
  if (!s || s.precisaTrocar || motivoSemAcesso(s)) throw new Error("Acesso negado.");
  const u = s.usuario;
  if (u.cargo === Cargo.USUARIO && !u.permissoes.includes("leads")) throw new Error("Acesso negado.");
  return { id: u.id, cargo: u.cargo, empresaId: u.empresaId, empresa: u.empresa ? { modulo: u.empresa.modulo } : null };
}

/**
 * Todo cadastro de leads passa pelo teste de WhatsApp (decisão #213): grava o pedido e o serviço 24/7 testa os números aos poucos,
 * salva só os que têm WhatsApp e deixa o relatório pronto. A tela acompanha pelo `importacaoId`.
 */
async function salvar(a: Ator, donoId: string, linhas: LinhaLead[], invalidos = 0, origem = "colados"): Promise<R> {
  const alvoId = donoId || a.id;
  const dono = await prisma.usuario.findUnique({ where: { id: alvoId }, include: { empresa: true } });
  if (!dono) return { ok: false, mensagem: "Usuário não encontrado." };
  const permitido =
    a.cargo === Cargo.SUPERADMIN ? dono.cargo === Cargo.USUARIO || dono.id === a.id
    : a.cargo === Cargo.ADMIN_EMPRESA ? dono.cargo === Cargo.USUARIO && dono.empresaId === a.empresaId
    : dono.id === a.id;
  if (!permitido) return { ok: false, mensagem: "Você não pode cadastrar leads para este usuário." };
  await exigirCofreSeOutro(a, dono.id);
  const unicas = [...new Map(linhas.map((l) => [l.telefone, l])).values()];
  if (unicas.length > MAX_LINHAS) return { ok: false, mensagem: `Máximo de ${MAX_LINHAS.toLocaleString("pt-BR")} leads por importação (cada número é testado no WhatsApp). Divida em partes.` };
  if (!unicas.length) return { ok: false, mensagem: "Nenhum lead para importar." };
  // O teste usa o WhatsApp de quem vai receber os leads: precisa estar conectado (a não ser que todos os números já tenham sido testados há pouco)
  const testados = await prisma.numeroWhatsapp.count({ where: { telefone: { in: unicas.map((l) => l.telefone) }, verificadoEm: { gte: new Date(Date.now() - 30 * 24 * 3600_000) } } });
  if (testados < unicas.length) {
    const conectado = await prisma.whatsappSessao.count({ where: { OR: [{ id: dono.id }, { usuarioId: dono.id }], sdr: false, status: StatusWhatsapp.CONECTADO, bloqueada: false } });
    if (!conectado) {
      const proprio = dono.id === a.id;
      return { ok: false, mensagem: proprio ? "Conecte o seu WhatsApp (menu WhatsApp) para importar leads: o sistema testa se cada número tem WhatsApp." : `O WhatsApp de ${dono.nome} precisa estar conectado para importar os leads dele: o sistema testa se cada número tem WhatsApp.` };
    }
  }
  const job = await prisma.importacaoLeads.create({ data: { atorId: a.id, donoId: dono.id, origem, linhas: linhas as unknown as object, total: unicas.length, invalidos } });
  void chamarWorker(`/importacoes/${job.id}/processar`); // se o serviço não responder agora, ele pega o pedido sozinho em até 30 s
  return { ok: true, mensagem: `Verificando o WhatsApp de ${unicas.length.toLocaleString("pt-BR")} ${unicas.length === 1 ? "número" : "números"}…`, importacaoId: job.id };
}

/** Adicionar um lead (nome pode ficar em branco). */
export async function adicionarUm(form: FormData): Promise<R> {
  const a = await ator();
  const telefone = normalizarTelefone(form.get("telefone"));
  if (!telefone) return { ok: false, mensagem: "Telefone inválido. Use DDD + número, ou + e o código do país para números de fora do Brasil." };
  const nome = String(form.get("nome") ?? "").trim().slice(0, 80);
  return salvar(a, String(form.get("donoId") ?? ""), [{ nome, telefone }], 0, "um");
}

/** Colar vários: um por linha, "Nome; telefone". */
export async function salvarColados(texto: string, donoId: string, origem: "colados" | "contatos" = "colados"): Promise<R> {
  const a = await ator();
  const r = lerTextoColado(String(texto).slice(0, 2_000_000));
  if (!r.linhas.length) return { ok: false, mensagem: r.invalidos.length ? `Nenhum telefone válido (${r.invalidos.length} linhas com número inválido).` : "Cole pelo menos um lead." };
  return salvar(a, donoId, r.linhas, r.invalidos.length, origem === "contatos" ? "contatos" : "colados");
}

export type Analise = {
  ok: boolean;
  mensagem: string;
  linhas: LinhaLead[];
  invalidos: { linha: number; nome: string; telefone: string }[];
  totalInvalidos: number;
  temCabecalho: boolean;
  colunas: string;
};

/** 1º passo da importação: lê o arquivo e devolve o resumo para o usuário conferir antes de salvar. */
export async function analisarArquivo(form: FormData): Promise<Analise> {
  await ator();
  const vazio: Analise = { ok: false, mensagem: "", linhas: [], invalidos: [], totalInvalidos: 0, temCabecalho: false, colunas: "" };
  const arquivo = form.get("arquivo");
  if (!(arquivo instanceof File) || arquivo.size === 0) return { ...vazio, mensagem: "Escolha um arquivo .xlsx ou .csv." };
  if (arquivo.size > MAX_ARQUIVO) return { ...vazio, mensagem: "Arquivo muito grande (máximo 10 MB)." };
  const nome = arquivo.name.toLowerCase();
  let tabela: unknown[][];
  try {
    const buf = Buffer.from(await arquivo.arrayBuffer());
    if (nome.endsWith(".xlsx")) tabela = (await readSheet(buf)) as unknown[][];
    else if (nome.endsWith(".csv") || nome.endsWith(".txt")) tabela = lerCsv(decodificarTexto(buf)); // UTF-8, Windows-1252 ou UTF-16 (Módulo 5, M3)
    else return { ...vazio, mensagem: "Formato não aceito. Use planilha Excel (.xlsx) ou CSV." };
  } catch {
    return { ...vazio, mensagem: "Não foi possível ler o arquivo. Confira se é uma planilha .xlsx ou .csv válida." };
  }
  if (tabela.length > MAX_LINHAS + 1) return { ...vazio, mensagem: `O arquivo tem ${(tabela.length - 1).toLocaleString("pt-BR")} linhas. O máximo é ${MAX_LINHAS.toLocaleString("pt-BR")} por importação (cada número é testado no WhatsApp): divida o arquivo em partes.` };
  const r = lerTabela(tabela);
  if (r.colunaTelefone == null) return { ...vazio, mensagem: "Não encontramos uma coluna de telefone no arquivo." };
  const letra = (i: number) => String.fromCharCode(65 + i);
  const colunas = `Telefone na coluna ${letra(r.colunaTelefone)}` + (r.colunaNome == null ? " • sem coluna de nome (nome em branco)" : ` • Nome na coluna ${letra(r.colunaNome)}`);
  return {
    ok: r.linhas.length > 0,
    mensagem: r.linhas.length ? "" : "Nenhum telefone válido no arquivo.",
    linhas: r.linhas,
    invalidos: r.invalidos.slice(0, 50),
    totalInvalidos: r.invalidos.length,
    temCabecalho: r.temCabecalho,
    colunas,
  };
}

/** 2º passo: salva as linhas conferidas (normaliza de novo no servidor). */
export async function salvarImportacao(linhas: LinhaLead[], donoId: string, invalidos: number): Promise<R> {
  const a = await ator();
  const limpas = (Array.isArray(linhas) ? linhas : [])
    // O telefone já vem normalizado (só dígitos com o código do país): confere de novo com o "+".
    .map((l) => ({ nome: String(l?.nome ?? "").trim().slice(0, 80), telefone: normalizarTelefone("+" + String(l?.telefone ?? "").replace(/\D/g, "")) }))
    .filter((l) => l.telefone);
  if (!limpas.length) return { ok: false, mensagem: "Nada para salvar." };
  return salvar(a, donoId, limpas, invalidos, "arquivo");
}

async function leadPermitido(id: string) {
  const a = await ator();
  const lead = await prisma.lead.findUnique({ where: { id } });
  if (lead) await exigirCofreSeOutro(a, lead.usuarioId);
  return lead && podeVerLead(a, lead) ? { a, lead, pode: permissoesLeads(a) } : null;
}

/** Editar: nome (todos); telefone só Admin da Empresa, usuário Individual e Super Admin (decisão #56). */
export async function editarLead(id: string, form: FormData): Promise<R> {
  const x = await leadPermitido(id);
  if (!x) return { ok: false, mensagem: "Lead não encontrado." };
  const nome = String(form.get("nome") ?? "").trim().slice(0, 80);
  const dados: { nome: string; telefone?: string } = { nome };
  const telEnviado = form.get("telefone");
  if (telEnviado != null && x.pode.editarTelefone) {
    const telefone = normalizarTelefone(telEnviado);
    if (!telefone) return { ok: false, mensagem: "Telefone inválido." };
    if (telefone !== x.lead.telefone) {
      const conflito = await prisma.lead.findFirst({
        where: x.lead.empresaId ? { empresaId: x.lead.empresaId, telefone } : { usuarioId: x.lead.usuarioId, telefone },
      });
      if (conflito) return { ok: false, mensagem: conflito.usuarioId === x.lead.usuarioId ? "Este número já está na lista." : "Este número já foi cadastrado por outro usuário da empresa." };
      dados.telefone = telefone;
    }
  }
  await prisma.lead.update({ where: { id }, data: dados });
  revalidatePath("/leads");
  await logDaSessao("LEADS", `Lead ${x.lead.codigo} alterado`, x.lead.empresaId);
  return { ok: true, mensagem: `Lead ${x.lead.codigo} atualizado.` };
}

/** Inativar / reativar: lead inativo não recebe campanhas (decisão #56). */
export async function alternarAtivoLead(id: string): Promise<R> {
  const x = await leadPermitido(id);
  if (!x) return { ok: false, mensagem: "Lead não encontrado." };
  await prisma.lead.update({ where: { id }, data: { ativo: !x.lead.ativo } });
  revalidatePath("/leads");
  await logDaSessao("LEADS", `Lead ${x.lead.codigo} ${x.lead.ativo ? "inativado" : "reativado"}`, x.lead.empresaId);
  return { ok: true, mensagem: `Lead ${x.lead.codigo} ${x.lead.ativo ? "inativado" : "reativado"}.` };
}

/** Status manual (decisão #59). "Pediu para sair" registra a data do bloqueio de 45 dias (decisão #57). */
export async function mudarStatusLead(id: string, status: string, confirmarSaida = false): Promise<R> {
  const x = await leadPermitido(id);
  if (!x) return { ok: false, mensagem: "Lead não encontrado." };
  if (!LISTA_STATUS.includes(status as never)) return { ok: false, mensagem: "Status inválido." };
  const novo = status as StatusLead;
  // Reativar quem pediu para sair (Módulo 5, M1): só Admin da Empresa, Individual e Super Admin, com confirmação, e fica no Log
  const desfazendo = x.lead.status === StatusLead.PEDIU_SAIR && novo !== StatusLead.PEDIU_SAIR;
  if (desfazendo) {
    if (!x.pode.desfazerSaida) return { ok: false, mensagem: "Este lead pediu para sair. Só o Admin da Empresa ou o usuário Individual pode reativá-lo." };
    if (confirmarSaida !== true) return { ok: false, mensagem: "Confirme que este lead pode voltar a receber mensagens." };
  }
  await prisma.lead.update({
    where: { id },
    data: {
      status: novo,
      pediuSairEm: novo === StatusLead.PEDIU_SAIR ? (x.lead.status === StatusLead.PEDIU_SAIR ? x.lead.pediuSairEm : new Date()) : null,
    },
  });
  revalidatePath("/leads");
  await logDaSessao("LEADS", desfazendo ? `Lead ${x.lead.codigo} reativado (tinha pedido para sair; novo status ${status})` : `Status do lead ${x.lead.codigo} alterado para ${status}`, x.lead.empresaId);
  return { ok: true, mensagem: `Status do lead ${x.lead.codigo} alterado.` };
}

/** Enviar ao SDR (decisão #307): o lead frio sai do FilaPro Leads com todo o histórico e vai para a Ação padrão do SDR. Qualquer usuário, a qualquer momento. */
export async function enviarLeadAoSdr(id: string): Promise<R> {
  const x = await leadPermitido(id);
  if (!x) return { ok: false, mensagem: "Lead não encontrado." };
  if (!x.lead.empresaId) return { ok: false, mensagem: "O SDR não está disponível nesta conta." };
  const r = await enviarLeadsAoSdr(x.lead.empresaId, [x.lead.id]);
  if (r.ok) { revalidatePath("/leads"); await logDaSessao("LEADS", `Lead ${x.lead.codigo} enviado ao SDR`, x.lead.empresaId); }
  return { ok: r.ok, mensagem: r.ok ? `Lead ${x.lead.codigo} enviado ao SDR com o histórico.` : r.mensagem };
}

/** Excluir: só o Super Admin (decisão #56). */
export async function excluirLead(id: string): Promise<R> {
  const x = await leadPermitido(id);
  if (!x) return { ok: false, mensagem: "Lead não encontrado." };
  if (!x.pode.excluir) return { ok: false, mensagem: "Só o Super Admin exclui leads." };
  await prisma.lead.delete({ where: { id } });
  revalidatePath("/leads");
  await logDaSessao("LEADS", `Lead ${x.lead.codigo} excluído`, x.lead.empresaId);
  return { ok: true, mensagem: `Lead ${x.lead.codigo} excluído.` };
}
