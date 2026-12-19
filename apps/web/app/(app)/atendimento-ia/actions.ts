"use server";

// Atendimento IA (decisão #452): script da recepção, "Como qualificar", script e apelidos de cada produto.
// Só quem edita a ficha (dono da conta Individual, Admin da Empresa ou Super Admin) altera; a IA já usa o texto novo na próxima resposta.
import { revalidatePath } from "next/cache";
import { prisma } from "@filapro/db";
import { limparApelidos } from "@filapro/ia/src/atendimento";
import { atorEmpresaIA } from "@/lib/empresa-ia";
import { MAX_SCRIPT_ATENDIMENTO } from "@/lib/script-atendimento";
import { MAX_COMO_QUALIFICAR } from "@/lib/sugestao-qualificar";

type R = { ok: boolean; mensagem: string; texto?: string };
const SO_ADMIN = "Só o administrador da conta pode alterar o Atendimento IA.";
const limpo = (t: unknown, max: number) => String(t ?? "").replace(/\r\n/g, "\n").trim().slice(0, max);

async function quemEdita() {
  let a;
  try { a = await atorEmpresaIA(); } catch { return null; }
  return a.podeEditar ? a : null;
}

function atualizar() {
  revalidatePath("/atendimento-ia", "layout");
  revalidatePath("/conversas");
}

/** Script da recepção (é o "Script de atendimento" de antes). Guarda o texto anterior para o "Voltar ao anterior". */
export async function salvarScriptRecepcao(texto: string): Promise<R> {
  const a = await quemEdita();
  if (!a) return { ok: false, mensagem: SO_ADMIN };
  const novo = limpo(texto, MAX_SCRIPT_ATENDIMENTO);
  if (novo === a.ficha.scriptAtendimento) return { ok: true, texto: novo, mensagem: "Nada mudou no script da recepção." };
  await prisma.fichaEmpresa.update({ where: { id: a.ficha.id }, data: { scriptAtendimento: novo, scriptAtendimentoAnterior: a.ficha.scriptAtendimento } });
  atualizar();
  return { ok: true, texto: novo, mensagem: novo ? "Script da recepção salvo. A IA já usa o novo texto nas próximas respostas." : "Script da recepção apagado. A IA atende só com a ficha." };
}

/** Volta o script da recepção ao texto anterior (e o atual vira o anterior, para poder desfazer). */
export async function voltarScriptRecepcao(): Promise<R> {
  const a = await quemEdita();
  if (!a) return { ok: false, mensagem: SO_ADMIN };
  const anterior = a.ficha.scriptAtendimentoAnterior;
  if (!anterior.trim()) return { ok: false, mensagem: "Não há texto anterior guardado." };
  await prisma.fichaEmpresa.update({ where: { id: a.ficha.id }, data: { scriptAtendimento: anterior, scriptAtendimentoAnterior: a.ficha.scriptAtendimento } });
  atualizar();
  return { ok: true, texto: anterior, mensagem: "O script da recepção voltou ao texto anterior." };
}

/** "Como qualificar os leads": vale para todos os produtos (decisões #92 e #121). */
export async function salvarComoQualificar(texto: string): Promise<R> {
  const a = await quemEdita();
  if (!a) return { ok: false, mensagem: SO_ADMIN };
  const novo = limpo(texto, MAX_COMO_QUALIFICAR);
  await prisma.fichaEmpresa.update({ where: { id: a.ficha.id }, data: { comoQualificar: novo } });
  atualizar();
  return { ok: true, texto: novo, mensagem: "Como qualificar salvo." };
}

async function produtoDaConta(id: string, fichaId: string) {
  return prisma.produto.findFirst({ where: { id: String(id ?? ""), fichaId } });
}

/** Script de um produto. Vazio = o produto usa o script da recepção. Guarda o anterior. */
export async function salvarScriptProduto(id: string, texto: string): Promise<R> {
  const a = await quemEdita();
  if (!a) return { ok: false, mensagem: SO_ADMIN };
  const p = await produtoDaConta(id, a.ficha.id);
  if (!p) return { ok: false, mensagem: "Produto não encontrado." };
  const novo = limpo(texto, MAX_SCRIPT_ATENDIMENTO);
  if (novo === p.script) return { ok: true, texto: novo, mensagem: "Nada mudou no script deste produto." };
  await prisma.produto.update({ where: { id: p.id }, data: { script: novo, scriptAnterior: p.script, atualizadoEm: new Date() } });
  atualizar();
  return { ok: true, texto: novo, mensagem: novo ? "Script do produto salvo. A IA já usa o novo texto." : "Script do produto apagado: este produto passa a usar o script da recepção." };
}

export async function voltarScriptProduto(id: string): Promise<R> {
  const a = await quemEdita();
  if (!a) return { ok: false, mensagem: SO_ADMIN };
  const p = await produtoDaConta(id, a.ficha.id);
  if (!p) return { ok: false, mensagem: "Produto não encontrado." };
  if (!p.scriptAnterior.trim()) return { ok: false, mensagem: "Não há texto anterior guardado." };
  await prisma.produto.update({ where: { id: p.id }, data: { script: p.scriptAnterior, scriptAnterior: p.script, atualizadoEm: new Date() } });
  atualizar();
  return { ok: true, texto: p.scriptAnterior, mensagem: "O script do produto voltou ao texto anterior." };
}

/** Apelidos do produto (até 20): a recepcionista reconhece o produto por eles. */
export async function salvarApelidos(id: string, lista: string[]): Promise<R & { apelidos?: string[] }> {
  const a = await quemEdita();
  if (!a) return { ok: false, mensagem: SO_ADMIN };
  const p = await produtoDaConta(id, a.ficha.id);
  if (!p) return { ok: false, mensagem: "Produto não encontrado." };
  const apelidos = limparApelidos(lista);
  await prisma.produto.update({ where: { id: p.id }, data: { apelidos, atualizadoEm: new Date() } });
  atualizar();
  return { ok: true, apelidos, mensagem: "Apelidos salvos." };
}
