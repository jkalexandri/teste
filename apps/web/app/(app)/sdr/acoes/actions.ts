"use server";

// Ações do SDR (decisão #261): assistente de 4 passos. Tudo é salvo no banco a cada passo (a Ação nasce RASCUNHO),
// então dá para voltar, sair e continuar sem perder nada. "Iniciar" deixa a Ação ATIVA e os leads AGUARDANDO;
// o envio das mensagens só começa na Etapa 4.
import { MAX_MENSAGEM_CONSULTOR, MENSAGEM_CONSULTOR_PADRAO } from "@/lib/sdr-mensagem-consultor";
import { revalidatePath } from "next/cache";
import { readSheet } from "read-excel-file/node";
import { prisma } from "@filapro/db";
import { exigirDonoSdr } from "@/lib/sdr-scripts";
import { registrarLog } from "@/lib/logs";
import { lerCsv, lerTextoColado } from "@/lib/planilha";
import { lerData, lerLeadsSdr } from "@/lib/sdr-importar";
import { gravarLeads, type RLeads } from "@/lib/sdr-leads";
import { normalizarTelefone } from "@/lib/telefone";

type R = { ok: boolean; mensagem: string; id?: string };
const OBJETIVOS = ["REATIVAR", "QUALIFICAR", "AGENDAR_VISITA"] as const;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Ação do dono que ainda é rascunho (só rascunho pode ser editado). */
async function rascunho(id: string, empresaId: string) {
  const a = await prisma.sdrAcao.findFirst({ where: { id: String(id), empresaId } });
  if (!a) return { erro: "Ação não encontrada." as const };
  if (a.status !== "RASCUNHO") return { erro: "Esta Ação já foi iniciada e não pode mais ser editada." as const };
  return { acao: a };
}

/** Passo 1: cria (ou atualiza) o rascunho com script, produto e nome. */
export async function salvarPasso1(d: { acaoId?: string; nome: string; scriptId: string; produtoOrigem: string }): Promise<R> {
  const { usuario, empresaId } = await exigirDonoSdr();
  const nome = String(d.nome ?? "").trim().slice(0, 120);
  const produto = String(d.produtoOrigem ?? "").trim().slice(0, 120);
  if (!nome) return { ok: false, mensagem: "Informe o nome da Ação." };
  if (!produto) return { ok: false, mensagem: "Defina o produto de origem antes de iniciar." };
  const script = await prisma.sdrScript.findFirst({ where: { id: String(d.scriptId), empresaId, status: "ATIVO" } });
  if (!script) return { ok: false, mensagem: "Escolha um script ATIVO (aprove um script no Simulador)." };
  if (!d.acaoId) {
    const a = await prisma.sdrAcao.create({ data: { empresaId, usuarioId: usuario.id, nome, sdrScriptId: script.id, produtoOrigem: produto, nomeAtendenteIA: usuario.nome.split(" ")[0] ?? "" } });
    await registrarLog(usuario, "SDR", `Ação criada (rascunho): ${nome}`);
    revalidatePath("/sdr/acoes");
    return { ok: true, id: a.id, mensagem: "Passo 1 salvo." };
  }
  const r = await rascunho(d.acaoId, empresaId);
  if (r.erro) return { ok: false, mensagem: r.erro };
  await prisma.sdrAcao.update({ where: { id: r.acao.id }, data: { nome, sdrScriptId: script.id, produtoOrigem: produto } });
  return { ok: true, id: r.acao.id, mensagem: "Passo 1 salvo." };
}

/** Passo 2 — planilha .xlsx ou .csv. */
export async function importarPlanilha(formData: FormData): Promise<RLeads> {
  const { usuario, empresaId } = await exigirDonoSdr();
  const r = await rascunho(String(formData.get("acaoId") ?? ""), empresaId);
  if (r.erro) return { ok: false, mensagem: r.erro };
  const arq = formData.get("arquivo");
  if (!(arq instanceof File) || arq.size === 0) return { ok: false, mensagem: "Escolha um arquivo .xlsx ou .csv." };
  if (arq.size > 5_000_000) return { ok: false, mensagem: "Arquivo grande demais (máximo 5 MB)." };
  const nome = arq.name.toLowerCase();
  let tabela: unknown[][];
  try {
    const buf = Buffer.from(await arq.arrayBuffer());
    if (nome.endsWith(".xlsx")) tabela = (await readSheet(buf)) as unknown[][];
    else if (nome.endsWith(".csv")) tabela = lerCsv(buf.toString("utf8"));
    else return { ok: false, mensagem: "Formato não aceito. Use planilha Excel (.xlsx) ou CSV." };
  } catch {
    return { ok: false, mensagem: "Não foi possível ler o arquivo. Confira se é uma planilha .xlsx ou .csv válida." };
  }
  const lido = lerLeadsSdr(tabela);
  const g = await gravarLeads(r.acao, lido.leads, "PLANILHA", lido.erros);
  if (g.ok) await registrarLog(usuario, "SDR", `Ação ${r.acao.nome}: ${g.adicionados} lead(s) importado(s) da planilha`);
  return g;
}

/** Passo 2 — seleção manual: um lead digitado ou vários colados ("Nome; telefone"). */
export async function adicionarManual(acaoId: string, d: { nome: string; telefone: string; produtoOrigem?: string; dataEntrada?: string; motivoNaoFechamento?: string } | { colado: string }): Promise<RLeads> {
  const { empresaId } = await exigirDonoSdr();
  const r = await rascunho(acaoId, empresaId);
  if (r.erro) return { ok: false, mensagem: r.erro };
  if ("colado" in d) {
    const l = lerTextoColado(String(d.colado ?? "").slice(0, 200_000));
    const erros = l.invalidos.map((i) => ({ linha: i.linha, nome: i.nome, telefone: i.telefone, motivo: "Telefone inválido (use DDD + número)" }));
    return gravarLeads(r.acao, l.linhas.map((x) => ({ nome: x.nome || "Cliente", telefone: x.telefone, produtoOrigem: "", dataEntrada: null, motivoNaoFechamento: "" })), "MANUAL", erros);
  }
  const telefone = normalizarTelefone(d.telefone);
  if (!telefone) return { ok: false, mensagem: "Telefone inválido: use apenas números, com DDD.", erros: [{ linha: 1, nome: String(d.nome ?? ""), telefone: String(d.telefone ?? ""), motivo: "Telefone inválido (use DDD + número)" }] };
  return gravarLeads(r.acao, [{ nome: String(d.nome ?? "").trim().slice(0, 80) || "Cliente", telefone, produtoOrigem: String(d.produtoOrigem ?? "").trim().slice(0, 120), dataEntrada: lerData(d.dataEntrada), motivoNaoFechamento: String(d.motivoNaoFechamento ?? "").trim().slice(0, 120) }], "MANUAL");
}

export async function removerLead(acaoId: string, leadId: string): Promise<R> {
  const { empresaId } = await exigirDonoSdr();
  const r = await rascunho(acaoId, empresaId);
  if (r.erro) return { ok: false, mensagem: r.erro };
  // Lead que veio do FilaPro volta para lá se for removido do rascunho
  const l = await prisma.sdrLead.findFirst({ where: { id: String(leadId), sdrAcaoId: r.acao.id } });
  if (!l) return { ok: false, mensagem: "Lead não encontrado." };
  if (l.leadOrigemId) await prisma.lead.updateMany({ where: { id: l.leadOrigemId, empresaId }, data: { ativo: true } });
  await prisma.sdrLead.delete({ where: { id: l.id } });
  revalidatePath("/sdr/acoes/nova");
  return { ok: true, mensagem: "Lead removido." };
}

/** Passo 3: grava as opções (de 1 a 5; para avançar, ao menos 1 completa — decisão #311). */
export async function salvarOpcoes(acaoId: string, opcoes: { nomeEmpreendimento: string; valor: string; regiao: string; metragem?: string; tipologia?: string; finalidade?: string; diferencial: string; link?: string }[], avancar: boolean): Promise<R> {
  const { empresaId } = await exigirDonoSdr();
  const r = await rascunho(acaoId, empresaId);
  if (r.erro) return { ok: false, mensagem: r.erro };
  const lista = (Array.isArray(opcoes) ? opcoes : []).slice(0, 5).map((o) => ({
    nomeEmpreendimento: String(o?.nomeEmpreendimento ?? "").trim().slice(0, 120), valor: String(o?.valor ?? "").trim().slice(0, 60),
    regiao: String(o?.regiao ?? "").trim().slice(0, 120), metragem: String(o?.metragem ?? "").trim().slice(0, 60) || null,
    tipologia: String(o?.tipologia ?? "").trim().slice(0, 60) || null, finalidade: String(o?.finalidade ?? "").trim().slice(0, 40) || null,
    diferencial: String(o?.diferencial ?? "").trim().slice(0, 200), link: String(o?.link ?? "").trim().slice(0, 300) || null,
  }));
  if (avancar) {
    // Opção em branco é ignorada; a que tem algum dado precisa de nome e valor
    const comDados = lista.filter((o) => o.nomeEmpreendimento || o.valor || o.regiao || o.metragem || o.tipologia || o.finalidade || o.diferencial || o.link);
    if (!comDados.length) return { ok: false, mensagem: "Cadastre de 1 a 5 opções (a Opção 1 é obrigatória)." };
    if (comDados.some((o) => !o.nomeEmpreendimento || !o.valor)) return { ok: false, mensagem: "Nome e valor são obrigatórios em cada opção preenchida (ou deixe a opção toda em branco)." };
    const semLink = lista.find((o) => o.link && !/^https?:\/\//i.test(o.link));
    if (semLink) return { ok: false, mensagem: `O link da opção "${semLink.nomeEmpreendimento}" precisa começar com http:// ou https://.` };
  }
  await prisma.$transaction([
    prisma.sdrOpcao.deleteMany({ where: { sdrAcaoId: r.acao.id, sdrLeadId: null } }),
    prisma.sdrOpcao.createMany({ data: lista.filter((o) => o.nomeEmpreendimento).map((o, i) => ({ ...o, sdrAcaoId: r.acao.id, ordem: i + 1 })) }),
  ]);
  return { ok: true, mensagem: avancar ? "Passo 3 salvo." : "Rascunho das opções salvo." };
}

type Config = { mensagemConsultor?: string; nomeAtendenteIA: string; objetivo: string; horarioInicio: string; horarioFim: string; intervaloMinSeg: number; intervaloMaxSeg: number };

/** Passo 4: salva a configuração. Com `iniciar`, confere tudo e deixa a Ação ATIVA. */
export async function salvarConfig(acaoId: string, c: Config, iniciar: boolean): Promise<R> {
  const { usuario, empresaId } = await exigirDonoSdr();
  const r = await rascunho(acaoId, empresaId);
  if (r.erro) return { ok: false, mensagem: r.erro };
  const modelo = String(c.mensagemConsultor ?? "").trim().slice(0, MAX_MENSAGEM_CONSULTOR);
  const cfg = {
    // Igual ao texto padrão (ou vazio): guarda vazio, e o worker usa o padrão
    mensagemConsultor: modelo === MENSAGEM_CONSULTOR_PADRAO ? "" : modelo,
    nomeAtendenteIA: String(c.nomeAtendenteIA ?? "").trim().slice(0, 60),
    objetivo: (OBJETIVOS as readonly string[]).includes(c.objetivo) ? (c.objetivo as (typeof OBJETIVOS)[number]) : "REATIVAR",
    horarioInicio: String(c.horarioInicio ?? ""), horarioFim: String(c.horarioFim ?? ""),
    intervaloMinSeg: Math.floor(Number(c.intervaloMinSeg)), intervaloMaxSeg: Math.floor(Number(c.intervaloMaxSeg)),
  };
  if (!HORA.test(cfg.horarioInicio) || !HORA.test(cfg.horarioFim)) return { ok: false, mensagem: "Informe o horário no formato HH:MM." };
  if (cfg.horarioInicio >= cfg.horarioFim) return { ok: false, mensagem: "O horário de início deve ser antes do fim." };
  if (!(cfg.intervaloMinSeg >= 10) || !(cfg.intervaloMaxSeg >= cfg.intervaloMinSeg) || cfg.intervaloMaxSeg > 3600) return { ok: false, mensagem: "Intervalo entre envios: mínimo de 10 segundos, máximo de 3600, e o máximo não pode ser menor que o mínimo." };
  if (iniciar && !cfg.nomeAtendenteIA) return { ok: false, mensagem: "Informe o nome do atendente da IA." };

  if (!iniciar) {
    await prisma.sdrAcao.update({ where: { id: r.acao.id }, data: cfg });
    return { ok: true, id: r.acao.id, mensagem: "Rascunho salvo." };
  }
  // Conferência final: script ativo, leads, de 1 a 5 opções
  const [script, leads, opcoes, outrosTels] = await Promise.all([
    prisma.sdrScript.findFirst({ where: { id: r.acao.sdrScriptId, empresaId, status: "ATIVO" } }),
    prisma.sdrLead.findMany({ where: { sdrAcaoId: r.acao.id }, select: { id: true, telefone: true, produtoOrigem: true } }),
    prisma.sdrOpcao.count({ where: { sdrAcaoId: r.acao.id, sdrLeadId: null } }),
    prisma.sdrLead.findMany({ where: { empresaId, sdrAcaoId: { not: r.acao.id }, sdrAcao: { status: { in: ["ATIVA", "PAUSADA"] } } }, select: { telefone: true } }),
  ]);
  if (!script) return { ok: false, mensagem: "O script desta Ação não está mais ATIVO. Volte ao passo 1." };
  if (!leads.length) return { ok: false, mensagem: "Adicione pelo menos 1 lead (passo 2)." };
  if (leads.some((l) => !l.produtoOrigem.trim())) return { ok: false, mensagem: "Defina o produto de origem antes de iniciar." };
  if (opcoes < 1 || opcoes > 5) return { ok: false, mensagem: "A Ação precisa ter de 1 a 5 opções (passo 3)." };
  const usados = new Set(outrosTels.map((o) => o.telefone));
  const repetidos = leads.filter((l) => usados.has(l.telefone));
  if (repetidos.length) return { ok: false, mensagem: `${repetidos.length} lead(s) já estão em outra Ação ativa. Remova-os no passo 2.` };
  await prisma.sdrAcao.update({ where: { id: r.acao.id }, data: { ...cfg, status: "ATIVA" } });
  await registrarLog(usuario, "SDR", `Ação iniciada: ${r.acao.nome} (${leads.length} leads)`);
  revalidatePath("/sdr/acoes");
  return { ok: true, id: r.acao.id, mensagem: "Ação iniciada. Os leads ficam aguardando; o envio começa quando o WhatsApp do SDR for ligado (próxima etapa)." };
}

/** Exclui um rascunho; leads vindos do FilaPro voltam para lá. */
export async function excluirRascunho(acaoId: string): Promise<R> {
  const { usuario, empresaId } = await exigirDonoSdr();
  const r = await rascunho(acaoId, empresaId);
  if (r.erro) return { ok: false, mensagem: r.erro };
  const origem = (await prisma.sdrLead.findMany({ where: { sdrAcaoId: r.acao.id, leadOrigemId: { not: null } }, select: { leadOrigemId: true } })).map((l) => l.leadOrigemId!);
  if (origem.length) await prisma.lead.updateMany({ where: { id: { in: origem }, empresaId }, data: { ativo: true } });
  await prisma.sdrAcao.delete({ where: { id: r.acao.id } });
  await registrarLog(usuario, "SDR", `Rascunho de Ação excluído: ${r.acao.nome}`);
  revalidatePath("/sdr/acoes");
  return { ok: true, mensagem: "Rascunho excluído." };
}
