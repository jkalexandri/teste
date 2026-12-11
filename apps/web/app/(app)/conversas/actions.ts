"use server";

// Ações da tela Conversas IA (etapa 10 — decisão #92). O envio sai pelo serviço 24/7 (WhatsApp do usuário).
import { revalidatePath } from "next/cache";
import { prisma, Cargo, regraAnexo, StatusLead } from "@filapro/db";
import { atorConversas } from "@/lib/conversas";
import { LISTA_STATUS } from "@/lib/leads-status";
import { chamarWorker, guardarArquivoNoWorker } from "@/lib/worker";
import { atorEmpresaIA } from "@/lib/empresa-ia";
import { MAX_SCRIPT_ATENDIMENTO } from "@/lib/script-atendimento";
import { MINUTOS_PERMITIDOS, ativoAgora } from "@/lib/compartilhadas";

type R = { ok: boolean; mensagem: string };

/** Maior gravação do microfone aceita (≈ 20 min de voz) */
const MAX_GRAVACAO_MB = 16;

/** Lead que o usuário pode responder/alterar (só o dono). */
async function minhaConversa(leadId: string) {
  const a = await atorConversas();
  const lead = await prisma.lead.findUnique({ where: { id: leadId } });
  return lead && a.podeResponder(lead) ? { a, lead } : null;
}

/** Mensagem escrita pelo usuário (texto e/ou arquivo dos Arquivos ou do computador). Escrever NÃO pausa a IA (decisão #359): só "Assumir conversa" pausa. */
export async function enviarMensagem(leadId: string, form: FormData): Promise<R> {
  const x = await minhaConversa(leadId);
  if (!x) return { ok: false, mensagem: "Você não pode responder esta conversa." };
  const texto = String(form.get("texto") ?? "").trim().slice(0, 4000);
  let arquivoId = String(form.get("arquivoId") ?? "") || null;
  if (arquivoId) {
    const a = await prisma.arquivo.findUnique({ where: { id: arquivoId } });
    if (!a || a.usuarioId !== x.a.u.id) return { ok: false, mensagem: "Arquivo não encontrado." };
  }
  // Áudio gravado no microfone (v1.125.0): não vai para a biblioteca; é um arquivo da conversa, apagado depois de 30 dias
  const gravacao = form.get("gravacao");
  let gravado = false;
  if (gravacao instanceof File && gravacao.size > 0) {
    if (!gravacao.type.startsWith("audio/")) return { ok: false, mensagem: "Gravação inválida." };
    if (gravacao.size > MAX_GRAVACAO_MB * 1024 * 1024) return { ok: false, mensagem: `Gravação grande demais (máximo ${MAX_GRAVACAO_MB} MB).` };
    // Diagnóstico (v1.130.4): tamanho/formato que o navegador gravou x o que chegou ao servidor
    console.warn("[gravacao] navegador:", String(form.get("gravacaoInfo") ?? "?"), "| recebido:", gravacao.size, "bytes", gravacao.type);
    const novo = await prisma.arquivo.create({ data: { usuarioId: x.a.u.id, nome: "voz.webm", tipo: gravacao.type.split(";")[0], tamanho: gravacao.size, efemero: true } });
    const g = await guardarArquivoNoWorker(novo.id, await gravacao.arrayBuffer());
    if (!g.ok) {
      await prisma.arquivo.delete({ where: { id: novo.id } });
      return { ok: false, mensagem: g.mensagem };
    }
    arquivoId = novo.id;
    gravado = true;
  }
  // Arquivo do computador: vai para os Arquivos do usuário (fica na VPS — decisão #67)
  const f = form.get("arquivo");
  if (f instanceof File && f.size > 0) {
    const regra = regraAnexo(f.type);
    if (!regra) return { ok: false, mensagem: "Tipo não aceito. Use imagem JPG/PNG, PDF, vídeo MP4 ou áudio MP3/OGG/M4A." };
    if (f.size > regra.maxMB * 1024 * 1024) return { ok: false, mensagem: `${regra.rotulo}: máximo de ${regra.maxMB} MB.` };
    const novo = await prisma.arquivo.create({ data: { usuarioId: x.a.u.id, nome: f.name.slice(0, 120), tipo: f.type, tamanho: f.size } });
    const g = await guardarArquivoNoWorker(novo.id, await f.arrayBuffer());
    if (!g.ok) {
      await prisma.arquivo.delete({ where: { id: novo.id } });
      return { ok: false, mensagem: g.mensagem };
    }
    arquivoId = novo.id;
  }
  if (!texto && !arquivoId) return { ok: false, mensagem: "Escreva a mensagem ou escolha um arquivo." };
  const audioSeg = Math.min(3600, Math.max(0, Math.round(Number(form.get("gravacaoSeg") ?? 0)) || 0));
  const r = await chamarWorker(`/conversas/${leadId}/enviar`, { usuarioId: x.a.u.id, texto, arquivoId, gravado, audioSeg });
  revalidatePath("/conversas");
  return r;
}

/** "Assumir conversa": pausa a IA nesta conversa. */
export async function assumirConversa(leadId: string): Promise<R> {
  const x = await minhaConversa(leadId);
  if (!x) return { ok: false, mensagem: "Conversa não encontrada." };
  await prisma.lead.update({ where: { id: leadId }, data: { iaPausada: true, iaPausaMotivo: "Conversa assumida pelo usuário." } });
  revalidatePath("/conversas");
  return { ok: true, mensagem: "Conversa assumida: a IA não responde este lead até você devolver." };
}

/** "Devolver para a IA": a IA volta a responder (a partir da próxima mensagem do lead). */
export async function devolverParaIA(leadId: string): Promise<R> {
  const x = await minhaConversa(leadId);
  if (!x) return { ok: false, mensagem: "Conversa não encontrada." };
  await prisma.lead.update({ where: { id: leadId }, data: { iaPausada: false, iaPausaMotivo: null } });
  revalidatePath("/conversas");
  return { ok: true, mensagem: "Conversa devolvida: a IA responde a próxima mensagem do lead." };
}

/** Status manual (decisão #59; venda concluída só o usuário marca — #92). */
export async function mudarStatusConversa(leadId: string, status: string): Promise<R> {
  const x = await minhaConversa(leadId);
  if (!x) return { ok: false, mensagem: "Conversa não encontrada." };
  if (!LISTA_STATUS.includes(status as never)) return { ok: false, mensagem: "Status inválido." };
  const novo = status as StatusLead;
  await prisma.lead.update({
    where: { id: leadId },
    data: { status: novo, pediuSairEm: novo === StatusLead.PEDIU_SAIR ? x.lead.pediuSairEm ?? new Date() : null },
  });
  revalidatePath("/conversas");
  return { ok: true, mensagem: "Status alterado." };
}

/** Temperatura manual (Quente/Morno/Frio) — a IA pode mudar de novo nas próximas respostas. */
export async function mudarTemperatura(leadId: string, temperatura: string): Promise<R> {
  const x = await minhaConversa(leadId);
  if (!x) return { ok: false, mensagem: "Conversa não encontrada." };
  if (!["QUENTE", "MORNO", "FRIO", ""].includes(temperatura)) return { ok: false, mensagem: "Temperatura inválida." };
  await prisma.lead.update({ where: { id: leadId }, data: { qualificacao: temperatura || null, qualificacaoMotivo: temperatura ? "Definido pelo usuário" : null, qualificacaoEm: new Date() } });
  revalidatePath("/conversas");
  return { ok: true, mensagem: "Temperatura alterada." };
}

/** Liga/desliga geral: a IA responde sozinha os leads deste usuário. */
export async function ligarIAConversas(ligar: boolean): Promise<R> {
  const a = await atorConversas();
  if (!a.temIA) return { ok: false, mensagem: "O Admin da Empresa não envia mensagens." };
  await prisma.usuario.update({ where: { id: a.u.id }, data: { iaConversas: !!ligar } });
  revalidatePath("/conversas");
  return { ok: true, mensagem: ligar ? "IA ligada: ela responde os seus leads." : "IA desligada: ninguém responde sozinho; responda pela tela." };
}

/** Abrir a conversa zera as não lidas (só o dono). */
export async function marcarLida(leadId: string) {
  const x = await minhaConversa(leadId);
  if (x && x.lead.naoLidas > 0) await prisma.lead.update({ where: { id: leadId }, data: { naoLidas: 0 } });
}

/** Máximo de conversas fixadas no topo (por usuário) */
const MAX_FIXADAS = 5;
export type AcaoLote = "fixar" | "desafixar" | "favoritar" | "desfavoritar" | "naolida" | "lida" | "ocultar" | "mostrar";

/**
 * Ações em uma ou várias conversas da lista do celular (estilo WhatsApp). Só vale para os leads do PRÓPRIO usuário
 * (cada um mexe apenas nos seus). "ocultar" só tira a conversa da lista: lead, mensagens e histórico continuam
 * guardados (o SDR e os relatórios usam); ela volta sozinha se o lead escrever depois.
 */
export async function acaoNasConversas(ids: string[], acao: AcaoLote): Promise<R> {
  let a;
  try { a = await atorConversas(); } catch { return { ok: false, mensagem: "Acesso negado." }; }
  const lista = [...new Set(ids)].slice(0, 200);
  if (!lista.length) return { ok: false, mensagem: "Escolha ao menos uma conversa." };
  // Só os leads do próprio usuário (Admin da Empresa nunca chega aqui: não responde conversas)
  const meus = a.u.cargo === Cargo.ADMIN_EMPRESA ? [] : (await prisma.lead.findMany({ where: { id: { in: lista }, usuarioId: a.u.id }, select: { id: true, fixadaEm: true } }));
  if (!meus.length) return { ok: false, mensagem: "Você só altera as conversas dos seus leads." };
  const alvo = { id: { in: meus.map((l) => l.id) }, usuarioId: a.u.id };
  let mensagem = "Pronto.";
  if (acao === "fixar") {
    const jaFixadas = await prisma.lead.count({ where: { usuarioId: a.u.id, fixadaEm: { not: null } } });
    const novas = meus.filter((l) => !l.fixadaEm).length;
    if (jaFixadas + novas > MAX_FIXADAS) return { ok: false, mensagem: `Você pode fixar até ${MAX_FIXADAS} conversas. Solte alguma antes de fixar outra.` };
    await prisma.lead.updateMany({ where: { ...alvo, fixadaEm: null }, data: { fixadaEm: new Date() } });
    mensagem = novas > 1 ? "Conversas fixadas no topo." : "Conversa fixada no topo.";
  } else if (acao === "desafixar") {
    await prisma.lead.updateMany({ where: alvo, data: { fixadaEm: null } });
    mensagem = "Conversa solta do topo.";
  } else if (acao === "favoritar" || acao === "desfavoritar") {
    await prisma.lead.updateMany({ where: alvo, data: { favorita: acao === "favoritar" } });
    mensagem = acao === "favoritar" ? "Marcada como favorita." : "Tirada das favoritas.";
  } else if (acao === "naolida") {
    // "Marcar como não lida" = volta a bolinha de não lida (abrir a conversa zera de novo)
    await prisma.lead.updateMany({ where: { ...alvo, naoLidas: 0 }, data: { naoLidas: 1 } });
    mensagem = "Marcada como não lida.";
  } else if (acao === "lida") {
    await prisma.lead.updateMany({ where: alvo, data: { naoLidas: 0 } });
    mensagem = "Marcada como lida.";
  } else if (acao === "ocultar") {
    // Sai da lista (e do topo); o histórico fica guardado
    await prisma.lead.updateMany({ where: alvo, data: { ocultaEm: new Date(), fixadaEm: null } });
    mensagem = meus.length > 1 ? "Conversas tiradas da lista. O histórico fica guardado." : "Conversa tirada da lista. O histórico fica guardado.";
  } else if (acao === "mostrar") {
    await prisma.lead.updateMany({ where: alvo, data: { ocultaEm: null } });
    mensagem = "Conversa de volta na lista.";
  } else return { ok: false, mensagem: "Ação inválida." };
  revalidatePath("/conversas");
  return { ok: true, mensagem };
}

/** "Marcar tudo como lido": zera as não lidas dos leads do próprio usuário */
export async function marcarTudoLido(): Promise<R> {
  let a;
  try { a = await atorConversas(); } catch { return { ok: false, mensagem: "Acesso negado." }; }
  if (a.u.cargo === Cargo.ADMIN_EMPRESA) return { ok: false, mensagem: "Somente leitura." };
  await prisma.lead.updateMany({ where: { usuarioId: a.u.id, naoLidas: { gt: 0 } }, data: { naoLidas: 0 } });
  revalidatePath("/conversas");
  return { ok: true, mensagem: "Tudo marcado como lido." };
}

/**
 * Script de atendimento dos leads (decisão #243): texto lido pela IA do Conversas IA para atender. Pertence à conta (a mesma ficha do
 * Empresa | IA) e só quem pode editar a ficha (administrador da conta, conta individual e Super Admin) altera. Texto vazio apaga o script.
 */
export async function salvarScriptAtendimento(texto: string): Promise<R & { texto?: string }> {
  let a;
  try { a = await atorEmpresaIA(); } catch { return { ok: false, mensagem: "Acesso negado." }; }
  if (!a.podeEditar) return { ok: false, mensagem: "Só o administrador da conta pode alterar o script de atendimento." };
  const limpo = String(texto ?? "").trim().slice(0, MAX_SCRIPT_ATENDIMENTO);
  await prisma.fichaEmpresa.update({ where: { id: a.ficha.id }, data: { scriptAtendimento: limpo } });
  revalidatePath("/conversas");
  return { ok: true, texto: limpo, mensagem: limpo ? "Script de atendimento salvo. A IA já usa o novo texto nas próximas respostas." : "Script de atendimento apagado. A IA volta a atender só com a ficha." };
}

/**
 * Script padrão do Conversas IA (decisão #279): só o Super Admin define, para todos os clientes. Campo EXCLUSIVO do Conversas IA
 * (`ConfigVenda.scriptPadraoAtendimento`), separado do "Como qualificar", do suporte e do Fale conosco. Texto vazio remove o script padrão.
 */
export async function salvarScriptPadraoConversas(texto: string): Promise<R & { texto?: string }> {
  let a;
  try { a = await atorEmpresaIA(); } catch { return { ok: false, mensagem: "Acesso negado." }; }
  if (a.u.cargo !== Cargo.SUPERADMIN) return { ok: false, mensagem: "Só o Super Admin define o script padrão." };
  const limpo = String(texto ?? "").replace(/\r\n/g, "\n").trim().slice(0, MAX_SCRIPT_ATENDIMENTO);
  await prisma.configVenda.upsert({ where: { id: "config" }, update: { scriptPadraoAtendimento: limpo || null }, create: { id: "config", scriptPadraoAtendimento: limpo || null } });
  revalidatePath("/conversas");
  return { ok: true, texto: limpo, mensagem: limpo ? "Script padrão definido para todos os clientes. O botão \"Script padrão\" já o oferece." : "Script padrão removido: o botão fica desativado para os clientes." };
}

/** O usuário tocou o áudio recebido: a bolinha passa de verde para azul (v1.125.0). */
export async function marcarAudioOuvido(mensagemId: string): Promise<R> {
  const m = await prisma.mensagem.findUnique({ where: { id: mensagemId }, select: { leadId: true, ouvidoEm: true, autor: true } });
  if (!m) return { ok: false, mensagem: "Mensagem não encontrada." };
  const x = await minhaConversa(m.leadId);
  if (!x) return { ok: false, mensagem: "Sem permissão." };
  if (!m.ouvidoEm && m.autor === "LEAD") await prisma.mensagem.update({ where: { id: mensagemId }, data: { ouvidoEm: new Date() } });
  return { ok: true, mensagem: "Ok." };
}

/** Compartilha a conversa com o Admin da Empresa por 5, 10 ou 30 minutos (decisão #371). O tempo só começa quando aparecer para o Admin. */
export async function compartilharConversa(leadId: string, minutos: number): Promise<R> {
  const x = await minhaConversa(leadId);
  if (!x) return { ok: false, mensagem: "Você não pode compartilhar esta conversa." };
  if (!(MINUTOS_PERMITIDOS as readonly number[]).includes(minutos)) return { ok: false, mensagem: "Escolha 5, 10 ou 30 minutos." };
  const u = x.a.u;
  if (u.cargo !== Cargo.USUARIO || !u.empresaId || u.empresa?.modulo !== "EMPRESARIAL") return { ok: false, mensagem: "Só usuários de uma empresa compartilham com o Admin." };
  const atuais = await prisma.conversaCompartilhada.findMany({ where: { leadId, encerradaEm: null } });
  if (atuais.some((c) => ativoAgora(c))) return { ok: false, mensagem: "Esta conversa já está compartilhada." };
  await prisma.conversaCompartilhada.create({ data: { leadId, usuarioId: u.id, empresaId: u.empresaId, minutos } });
  revalidatePath("/conversas");
  return { ok: true, mensagem: `Compartilhada com o Admin por ${minutos} min (o tempo começa quando ele abrir a lista).` };
}

/** O usuário para de compartilhar antes do fim */
export async function pararCompartilhamento(leadId: string): Promise<R> {
  const x = await minhaConversa(leadId);
  if (!x) return { ok: false, mensagem: "Você não pode alterar esta conversa." };
  await prisma.conversaCompartilhada.updateMany({ where: { leadId, usuarioId: x.a.u.id, encerradaEm: null }, data: { encerradaEm: new Date() } });
  revalidatePath("/conversas");
  return { ok: true, mensagem: "Compartilhamento encerrado." };
}
