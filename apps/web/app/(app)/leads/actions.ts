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
import { decodificarTexto, lerCsv, lerTabelaInteligente, lerTextoColado, type LinhaLead } from "@/lib/planilha";
import { dddValido } from "@/lib/telefone";
import { normalizarTelefone } from "@/lib/telefone";
import { LISTA_STATUS } from "@/lib/leads-status";
import { cofreLiberado } from "@/lib/auth/cofre";
import { MSG_MANUTENCAO, emManutencao } from "@/lib/manutencao";
import { excluirPacoteComConteudo, resumoExclusaoPacote } from "@filapro/db/src/pacote-excluir";
import { podeVerPacote, resolverPacote, type EscolhaPacote } from "@/lib/pacotes";
import { acharPacote, nomeDePacote } from "@filapro/db";

/** Super Admin mexendo em dado de outro usuário: só com o cofre aberto (decisão #214). */
async function exigirCofreSeOutro(a: Ator, donoId: string) {
  if (a.cargo !== Cargo.SUPERADMIN || donoId === a.id) return;
  if (!cofreLiberado(await obterSessao())) throw new Error("Acesso aos leads dos usuários bloqueado. Peça a senha.");
}

/** `importacaoId`: o cadastro virou uma importação com teste de WhatsApp (decisão #213); a tela acompanha o progresso e mostra o relatório. */
type R = { ok: boolean; mensagem: string; resumo?: ResumoImportacao; importacaoId?: string; /** Sem WhatsApp conectado agora: a importação entrou na fila, pausada, e continua sozinha quando conectar */ semConexao?: boolean; /** pacote que recebeu a importação (a tela passa a mostrá-lo como escolhido) */ pacoteId?: string };
const MAX_LINHAS = 2_000; // por importação (cada número é testado no WhatsApp, aos poucos — decisão #213)
const MAX_ARQUIVO = 10 * 1024 * 1024; // 10 MB
/** Arquivo que chegou com 0 bytes: vazio de verdade ou ainda em nuvem (Drive/OneDrive) sem ter sido baixado para o aparelho */
const MSG_ARQUIVO_VAZIO = "O arquivo chegou vazio (0 bytes). Se ele tem dados, ele provavelmente ainda não foi baixado (Google Drive, OneDrive) ou estava aberto em outro programa. Baixe o arquivo para o aparelho, salve e escolha de novo.";

/** Sessão válida com acesso à tela Leads (Usuário precisa da permissão "leads" — decisão #47). */
async function ator(): Promise<Ator> {
  const s = await obterSessao();
  if (!s || s.precisaTrocar || motivoSemAcesso(s)) throw new Error("Acesso negado.");
  const u = s.usuario;
  // As ações de /leads não passam pelo middleware (a cópia do corpo falhava com planilhas e listas grandes): a manutenção é conferida aqui
  if (u.cargo !== Cargo.SUPERADMIN && (await emManutencao())) throw new Error(MSG_MANUTENCAO);
  if (u.cargo === Cargo.USUARIO && !u.permissoes.includes("leads")) throw new Error("Acesso negado.");
  return { id: u.id, cargo: u.cargo, empresaId: u.empresaId, empresa: u.empresa ? { modulo: u.empresa.modulo } : null };
}

/**
 * Todo cadastro de leads passa pelo teste de WhatsApp (decisão #213): grava o pedido e o serviço 24/7 testa os números aos poucos,
 * salva só os que têm WhatsApp e deixa o relatório pronto. A tela acompanha pelo `importacaoId`.
 */
async function salvar(a: Ator, donoId: string, pacote: EscolhaPacote, linhas: LinhaLead[], invalidos = 0, origem = "colados"): Promise<R> {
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
  let semConexao = false;
  if (testados < unicas.length) {
    const conectado = await prisma.whatsappSessao.count({ where: { OR: [{ id: dono.id }, { usuarioId: dono.id }], sdr: false, status: StatusWhatsapp.CONECTADO, bloqueada: false } });
    // Sem WhatsApp conectado a importação NÃO é recusada: entra na fila de validação, pausada, e a tela avisa (popup com OK)
    if (!conectado) semConexao = true;
  }
  // Toda importação vai para um pacote de leads (Módulo 5, #355): sem escolha, não importa. O pacote novo só é criado aqui, depois de todas as conferências.
  const pac = await resolverPacote(dono, pacote);
  if ("erro" in pac) return { ok: false, mensagem: pac.erro };
  const job = await prisma.importacaoLeads.create({ data: { atorId: a.id, donoId: dono.id, pacoteId: pac.id, origem, linhas: linhas as unknown as object, total: unicas.length, invalidos, ...(semConexao ? { pausada: true, aviso: "Aguardando a conexão do WhatsApp: a validação começa sozinha assim que ele conectar." } : {}) } });
  if (!semConexao) void chamarWorker(`/importacoes/${job.id}/processar`); // se o serviço não responder agora, ele pega o pedido sozinho em até 30 s
  if (semConexao) {
    const proprio = dono.id === a.id;
    return { ok: true, semConexao: true, mensagem: proprio ? "O seu WhatsApp não está conectado." : `O WhatsApp de ${dono.nome} não está conectado.`, importacaoId: job.id, pacoteId: pac.id };
  }
  return { ok: true, mensagem: `Verificando o WhatsApp de ${unicas.length.toLocaleString("pt-BR")} ${unicas.length === 1 ? "número" : "números"}…`, importacaoId: job.id, pacoteId: pac.id };
}

/** Adicionar um lead (nome pode ficar em branco). */
export async function adicionarUm(form: FormData): Promise<R> {
  const a = await ator();
  const telefone = normalizarTelefone(form.get("telefone"));
  if (!telefone) return { ok: false, mensagem: "Telefone inválido. Use DDD + número, ou + e o código do país para números de fora do Brasil." };
  const nome = String(form.get("nome") ?? "").trim().slice(0, 80);
  return salvar(a, String(form.get("donoId") ?? ""), { pacoteId: String(form.get("pacoteId") ?? ""), novoNome: String(form.get("pacoteNovo") ?? "") }, [{ nome, telefone }], 0, "um");
}

/** Colar vários: um por linha, "Nome; telefone". */
export async function salvarColados(texto: string, donoId: string, pacote: EscolhaPacote, origem: "colados" | "contatos" = "colados"): Promise<R> {
  const a = await ator();
  const r = lerTextoColado(String(texto).slice(0, 2_000_000));
  if (!r.linhas.length) return { ok: false, mensagem: r.invalidos.length ? `Nenhum telefone válido (${r.invalidos.length} linhas com número inválido).` : "Cole pelo menos um lead." };
  return salvar(a, donoId, pacote, r.linhas, r.invalidos.length, origem === "contatos" ? "contatos" : "colados");
}

export type Analise = {
  ok: boolean;
  mensagem: string;
  linhas: LinhaLead[];
  invalidos: { linha: number; nome: string; telefone: string; motivo?: string }[];
  totalInvalidos: number;
  temCabecalho: boolean;
  colunas: string;
  /** Leitura inteligente (decisão #369): números do resumo, as primeiras linhas lidas e o DDD aplicado */
  contagem?: { linhasLidas: number; semNome: number; comVariosTelefones: number; semTelefone: number; semDdd: number; fixos: number; invalidos: number; dddAplicado: number };
  amostra?: { linha: number; nome: string; telefone: string }[];
  ddd?: string;
};

/** 1º passo da importação: lê o arquivo e devolve o resumo para o usuário conferir antes de salvar. */
export async function analisarArquivo(form: FormData): Promise<Analise> {
  await ator();
  const vazio: Analise = { ok: false, mensagem: "", linhas: [], invalidos: [], totalInvalidos: 0, temCabecalho: false, colunas: "" };
  const arquivo = form.get("arquivo");
  // Três situações diferentes, cada uma com a sua mensagem (para o usuário saber o que fazer)
  if (!(arquivo instanceof File)) return { ...vazio, mensagem: "O arquivo não chegou ao sistema. Escolha o arquivo de novo e tente outra vez." };
  if (arquivo.size === 0) return { ...vazio, mensagem: MSG_ARQUIVO_VAZIO };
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
  // DDD informado pelo usuário (opcional): vale para TODOS os números que estão sem DDD
  const dddInformado = String(form.get("ddd") ?? "").trim();
  if (dddInformado && !dddValido(dddInformado)) return { ...vazio, mensagem: "DDD inválido. Informe 2 números, de 11 a 99." };
  // Leitura inteligente (decisão #369): acha nome e telefone em qualquer coluna, sem depender da posição
  const r = lerTabelaInteligente(tabela, dddInformado || undefined);
  const c = r.contagem;
  const naoEntram = r.descartados.length;
  const temAlgo = r.linhas.length > 0 || c.semDdd > 0; // só sem DDD: o resumo abre para o usuário informar o DDD
  return {
    ok: temAlgo,
    mensagem: temAlgo ? "" : "Nenhum telefone válido no arquivo.",
    linhas: r.linhas,
    invalidos: r.descartados.slice(0, 200),
    totalInvalidos: naoEntram,
    temCabecalho: r.temCabecalho,
    colunas: "Nome e telefone são encontrados em qualquer coluna",
    contagem: c,
    amostra: r.linhas.slice(0, 10).map((l, i) => ({ linha: r.origem[i]!, nome: l.nome, telefone: l.telefone })),
    ddd: dddInformado || undefined,
  };
}

/** 2º passo: salva as linhas conferidas (normaliza de novo no servidor). */
export async function salvarImportacao(linhas: LinhaLead[], donoId: string, pacote: EscolhaPacote, invalidos: number): Promise<R> {
  const a = await ator();
  const limpas = (Array.isArray(linhas) ? linhas : [])
    // O telefone já vem normalizado (só dígitos com o código do país): confere de novo com o "+".
    .map((l) => ({ nome: String(l?.nome ?? "").trim().slice(0, 80), telefone: normalizarTelefone("+" + String(l?.telefone ?? "").replace(/\D/g, "")) }))
    .filter((l) => l.telefone);
  if (!limpas.length) return { ok: false, mensagem: "Nada para salvar." };
  return salvar(a, donoId, pacote, limpas, invalidos, "arquivo");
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

/** Excluir: Super Admin, Admin da Empresa e Individual (Módulo 5, M4); o usuário da equipe só inativa. Pede confirmação na tela e fica no Log. */
export async function excluirLead(id: string): Promise<R> {
  const x = await leadPermitido(id);
  if (!x) return { ok: false, mensagem: "Lead não encontrado." };
  if (!x.pode.excluir) return { ok: false, mensagem: "O seu perfil não exclui leads: use Inativar. Peça ao Admin da Empresa." };
  await prisma.lead.delete({ where: { id } });
  revalidatePath("/leads");
  await logDaSessao("LEADS", `Lead ${x.lead.codigo} excluído`, x.lead.empresaId);
  return { ok: true, mensagem: `Lead ${x.lead.codigo} excluído.` };
}


// ===== Ações em lote (Módulo 5, M5) =====
const MAX_LOTE = 200;

/** Leads do lote que o ator pode mexer (mesmas regras de uma ação isolada: escopo e cofre do Super Admin). */
async function leadsDoLote(ids: string[]) {
  const a = await ator();
  const lista = [...new Set((Array.isArray(ids) ? ids : []).map(String))].slice(0, MAX_LOTE);
  const leads = lista.length ? await prisma.lead.findMany({ where: { id: { in: lista } } }) : [];
  const visiveis = leads.filter((l) => podeVerLead(a, l));
  // Super Admin mexendo em lead de outro usuário: cofre aberto (decisão #214)
  if (visiveis.some((l) => a.cargo === Cargo.SUPERADMIN && l.usuarioId !== a.id)) await exigirCofreSeOutro(a, "outro");
  return { a, leads: visiveis, pode: permissoesLeads(a), pedidos: lista.length };
}

/** Inativar ou reativar vários leads de uma vez. */
export async function ativoEmLote(ids: string[], ativo: boolean): Promise<R> {
  const x = await leadsDoLote(ids);
  const alvo = x.leads.filter((l) => l.ativo !== !!ativo);
  if (!x.leads.length) return { ok: false, mensagem: "Nenhum lead encontrado." };
  if (!alvo.length) return { ok: false, mensagem: ativo ? "Os leads escolhidos já estão ativos." : "Os leads escolhidos já estão inativos." };
  await prisma.lead.updateMany({ where: { id: { in: alvo.map((l) => l.id) } }, data: { ativo: !!ativo } });
  revalidatePath("/leads");
  await logDaSessao("LEADS", `${alvo.length} leads ${ativo ? "reativados" : "inativados"} em lote`, alvo[0]?.empresaId ?? null);
  return { ok: true, mensagem: `${alvo.length} ${alvo.length === 1 ? "lead" : "leads"} ${ativo ? "reativado" : "inativado"}${alvo.length === 1 ? "" : "s"}.` };
}

/**
 * Mudar o status de vários leads. Quem pediu para sair só é reativado por quem pode (e com confirmação), como na ação isolada;
 * os que não puderem mudar ficam como estão e entram na contagem de "mantidos".
 */
export async function statusEmLote(ids: string[], status: string, confirmarSaida = false): Promise<R> {
  const x = await leadsDoLote(ids);
  if (!LISTA_STATUS.includes(status as never)) return { ok: false, mensagem: "Status inválido." };
  const novo = status as StatusLead;
  if (!x.leads.length) return { ok: false, mensagem: "Nenhum lead encontrado." };
  const desfazendo = x.leads.filter((l) => l.status === StatusLead.PEDIU_SAIR && novo !== StatusLead.PEDIU_SAIR);
  if (desfazendo.length && x.pode.desfazerSaida && confirmarSaida !== true) return { ok: false, mensagem: "Confirme que os leads que pediram para sair podem voltar a receber mensagens." };
  const mantidos = x.pode.desfazerSaida ? [] : desfazendo;
  const alvo = x.leads.filter((l) => l.status !== novo && !mantidos.includes(l));
  if (!alvo.length) return { ok: false, mensagem: mantidos.length ? "Os leads que pediram para sair só podem ser reativados pelo Admin da Empresa ou pelo usuário Individual." : "Os leads escolhidos já têm esse status." };
  // "Pediu para sair" registra a data do bloqueio (quem já estava assim mantém a data original); qualquer outro status limpa
  const agora = new Date();
  if (novo === StatusLead.PEDIU_SAIR) {
    const semData = alvo.filter((l) => l.status !== StatusLead.PEDIU_SAIR).map((l) => l.id);
    if (semData.length) await prisma.lead.updateMany({ where: { id: { in: semData } }, data: { status: novo, pediuSairEm: agora } });
  } else {
    await prisma.lead.updateMany({ where: { id: { in: alvo.map((l) => l.id) } }, data: { status: novo, pediuSairEm: null } });
  }
  revalidatePath("/leads");
  await logDaSessao("LEADS", `Status de ${alvo.length} leads alterado para ${status} em lote${desfazendo.length && x.pode.desfazerSaida ? ` (${desfazendo.length} tinham pedido para sair e foram reativados)` : ""}`, alvo[0]?.empresaId ?? null);
  return { ok: true, mensagem: `Status de ${alvo.length} ${alvo.length === 1 ? "lead alterado" : "leads alterados"}${mantidos.length ? `; ${mantidos.length} que pediram para sair foram mantidos` : ""}.` };
}


// ===== Pacotes de leads (Módulo 5, #355) =====

/** Pacote que o ator pode mexer (escopo + cofre do Super Admin em pacote de outro usuário). */
async function pacotePermitido(id: string) {
  const a = await ator();
  const p = await prisma.pacoteLeads.findUnique({ where: { id: String(id) } });
  if (!p || !podeVerPacote(a, p)) return null;
  await exigirCofreSeOutro(a, p.usuarioId);
  return { a, p };
}

/** Renomear (o nome não pode repetir entre os pacotes do mesmo dono). */
export async function renomearPacote(id: string, nome: string): Promise<R> {
  const x = await pacotePermitido(id);
  if (!x) return { ok: false, mensagem: "Pacote não encontrado." };
  const novo = nomeDePacote(nome);
  if (!novo) return { ok: false, mensagem: "Dê um nome ao pacote." };
  if (novo === x.p.nome) return { ok: true, mensagem: "O nome já é esse." };
  const outro = await acharPacote(prisma, x.p.usuarioId, novo);
  if (outro && outro.id !== x.p.id) return { ok: false, mensagem: `Já existe um pacote chamado “${novo}”.` };
  try { await prisma.pacoteLeads.update({ where: { id: x.p.id }, data: { nome: novo } }); } catch { return { ok: false, mensagem: `Já existe um pacote chamado “${novo}”.` }; }
  revalidatePath("/leads");
  await logDaSessao("LEADS", `Pacote de leads “${x.p.nome}” renomeado para “${novo}”`, x.p.empresaId);
  return { ok: true, mensagem: "Pacote renomeado." };
}

/** Excluir: só pacote vazio. Com leads, o usuário primeiro move os leads para outro pacote. */
/** Quem pode apagar o pacote com os leads: o mesmo perfil que exclui leads (Super Admin, Admin da Empresa e Individual). */
async function podeExcluirComLeads(a: Ator, leads: number) {
  return leads === 0 || permissoesLeads(a).excluir;
}

/** O que será apagado: mostrado no aviso antes de pedir a confirmação. */
export async function prepararExclusaoPacote(id: string): Promise<R & { leads?: number; mensagens?: number; importacoes?: number }> {
  const x = await pacotePermitido(id);
  if (!x) return { ok: false, mensagem: "Pacote não encontrado." };
  const r = await resumoExclusaoPacote(x.p.id);
  if (!(await podeExcluirComLeads(x.a, r.leads))) return { ok: false, mensagem: "O seu perfil não exclui leads: peça ao Admin da Empresa para excluir este pacote." };
  return { ok: true, mensagem: "", ...r };
}

/**
 * Excluir o pacote COM TODO O CONTEÚDO, para sempre e sem guardar nada dele (pedido do dono). A tela mostra o aviso e pede a confirmação
 * antes de chamar esta ação. Importação em andamento do pacote é cancelada.
 */
export async function excluirPacote(id: string): Promise<R> {
  const x = await pacotePermitido(id);
  if (!x) return { ok: false, mensagem: "Pacote não encontrado." };
  const r = await resumoExclusaoPacote(x.p.id);
  if (!(await podeExcluirComLeads(x.a, r.leads))) return { ok: false, mensagem: "O seu perfil não exclui leads: peça ao Admin da Empresa para excluir este pacote." };
  const apagado = await excluirPacoteComConteudo(x.p.id);
  revalidatePath("/leads");
  // O Log não guarda o nome do pacote nem dados dos leads: só que houve exclusão e quantos leads saíram
  await logDaSessao("LEADS", `Pacote de leads excluído com ${apagado.leads} ${apagado.leads === 1 ? "lead" : "leads"}`, x.p.empresaId);
  return { ok: true, mensagem: apagado.leads ? `Pacote excluído com ${apagado.leads.toLocaleString("pt-BR")} ${apagado.leads === 1 ? "lead" : "leads"}.` : "Pacote excluído." };
}

/**
 * Mover leads para outro pacote (os escolhidos na lista). O pacote é sempre do dono do lead: com um pacote que já existe,
 * só se movem os leads do mesmo dono dele (os outros ficam onde estão e entram na contagem); com um pacote novo, todos os
 * leads escolhidos precisam ser do mesmo dono. Não muda status, dono nem telefone.
 */
export async function moverParaPacote(ids: string[], destino: EscolhaPacote): Promise<R> {
  const x = await leadsDoLote(ids);
  if (!x.leads.length) return { ok: false, mensagem: "Nenhum lead encontrado." };
  let pacote: { id: string; nome: string; usuarioId: string };
  if (destino?.pacoteId) {
    const p = await prisma.pacoteLeads.findUnique({ where: { id: String(destino.pacoteId) } });
    if (!p || !podeVerPacote(x.a, p)) return { ok: false, mensagem: "Pacote não encontrado." };
    await exigirCofreSeOutro(x.a, p.usuarioId);
    pacote = p;
  } else {
    const donos = new Set(x.leads.map((l) => l.usuarioId));
    if (donos.size > 1) return { ok: false, mensagem: "Os leads escolhidos são de usuários diferentes: para criar um pacote novo, escolha leads de um só usuário." };
    const dono = await prisma.usuario.findUnique({ where: { id: x.leads[0]!.usuarioId }, select: { id: true, empresaId: true } });
    if (!dono) return { ok: false, mensagem: "Usuário não encontrado." };
    const r = await resolverPacote(dono, { novoNome: destino?.novoNome });
    if ("erro" in r) return { ok: false, mensagem: r.erro };
    const p = await prisma.pacoteLeads.findUniqueOrThrow({ where: { id: r.id } });
    pacote = p;
  }
  const doDono = x.leads.filter((l) => l.usuarioId === pacote.usuarioId);
  const foraDoDono = x.leads.length - doDono.length;
  const alvo = doDono.filter((l) => l.pacoteId !== pacote.id);
  if (!alvo.length) return { ok: false, mensagem: foraDoDono ? "Esse pacote é de outro usuário: os leads escolhidos não podem ir para ele." : "Os leads escolhidos já estão neste pacote." };
  await prisma.lead.updateMany({ where: { id: { in: alvo.map((l) => l.id) } }, data: { pacoteId: pacote.id } });
  revalidatePath("/leads");
  await logDaSessao("LEADS", `${alvo.length} leads movidos para o pacote “${pacote.nome}”`, alvo[0]?.empresaId ?? null);
  return { ok: true, mensagem: `${alvo.length} ${alvo.length === 1 ? "lead movido" : "leads movidos"} para “${pacote.nome}”${foraDoDono ? `; ${foraDoDono} de outro usuário ficaram onde estavam` : ""}.` };
}
