"use server";

// Scripts do SDR (decisão #260). O texto é salvo EXATAMENTE como foi colado (nunca é alterado).
// Script novo nasce INATIVO; só vira ATIVO depois de ser testado no simulador (teste feito depois da última mudança).
import { revalidatePath } from "next/cache";
import { prisma } from "@filapro/db";
import { MAX_SCRIPT_SDR } from "@filapro/ia/src/sdr";
import { exigirDonoSdr } from "@/lib/sdr-scripts";
import { registrarLog } from "@/lib/logs";

type R = { ok: boolean; mensagem: string; id?: string };

async function doDono(id: string, empresaId: string) {
  return prisma.sdrScript.findFirst({ where: { id: String(id), empresaId } });
}

/** Cria ou edita. Mudou nome, produto ou texto: o teste anterior deixa de valer (conteudoEm). */
export async function salvarScript(d: { id?: string; nome: string; produtoOrigem: string; conteudoScript: string; arquivoOriginalNome?: string | null }): Promise<R> {
  const { usuario, empresaId } = await exigirDonoSdr();
  const nome = String(d.nome ?? "").trim().slice(0, 120);
  const produto = String(d.produtoOrigem ?? "").trim().slice(0, 120);
  const texto = String(d.conteudoScript ?? ""); // sem trim/alteração: o script fica como foi colado
  if (!nome) return { ok: false, mensagem: "Informe o nome do script." };
  if (!texto.trim()) return { ok: false, mensagem: "Cole o texto do script." };
  if (texto.length > MAX_SCRIPT_SDR) return { ok: false, mensagem: `O script passa de ${MAX_SCRIPT_SDR.toLocaleString("pt-BR")} caracteres (tem ${texto.length.toLocaleString("pt-BR")}).` };
  const arquivo = d.arquivoOriginalNome ? String(d.arquivoOriginalNome).slice(0, 200) : null;

  if (!d.id) {
    const novo = await prisma.sdrScript.create({ data: { empresaId, usuarioId: usuario.id, nome, produtoOrigem: produto, conteudoScript: texto, arquivoOriginalNome: arquivo, status: "INATIVO" } });
    await registrarLog(usuario, "SDR", `Script criado: ${nome}`);
    revalidatePath("/sdr/scripts");
    return { ok: true, id: novo.id, mensagem: "Script salvo como inativo. Teste no simulador e aprove para usar." };
  }
  const atual = await doDono(d.id, empresaId);
  if (!atual) return { ok: false, mensagem: "Script não encontrado." };
  const mudou = atual.nome !== nome || atual.produtoOrigem !== produto || atual.conteudoScript !== texto;
  await prisma.sdrScript.update({
    where: { id: atual.id },
    data: { nome, produtoOrigem: produto, conteudoScript: texto, ...(arquivo ? { arquivoOriginalNome: arquivo } : {}), ...(mudou ? { conteudoEm: new Date() } : {}) },
  });
  await registrarLog(usuario, "SDR", `Script editado: ${nome}`);
  revalidatePath("/sdr/scripts");
  return { ok: true, id: atual.id, mensagem: mudou ? "Script atualizado. Teste de novo no simulador antes de aprovar uma nova versão." : "Nada mudou no script." };
}

export async function duplicarScript(id: string): Promise<R> {
  const { usuario, empresaId } = await exigirDonoSdr();
  const s = await doDono(id, empresaId);
  if (!s) return { ok: false, mensagem: "Script não encontrado." };
  // A cópia nasce inativa e sem teste (precisa ser aprovada de novo)
  const c = await prisma.sdrScript.create({ data: { empresaId, usuarioId: usuario.id, nome: `Cópia de ${s.nome}`.slice(0, 120), produtoOrigem: s.produtoOrigem, conteudoScript: s.conteudoScript, arquivoOriginalNome: s.arquivoOriginalNome, status: "INATIVO" } });
  await registrarLog(usuario, "SDR", `Script duplicado: ${s.nome}`);
  revalidatePath("/sdr/scripts");
  return { ok: true, id: c.id, mensagem: `Criado "${c.nome}" (inativo).` };
}

export async function arquivarScript(id: string, arquivar: boolean): Promise<R> {
  const { usuario, empresaId } = await exigirDonoSdr();
  const s = await doDono(id, empresaId);
  if (!s) return { ok: false, mensagem: "Script não encontrado." };
  // Arquivar tira do uso (vira ARQUIVADO); desarquivar volta como INATIVO (precisa aprovar de novo)
  await prisma.sdrScript.update({ where: { id: s.id }, data: { status: arquivar ? "ARQUIVADO" : "INATIVO" } });
  await registrarLog(usuario, "SDR", `Script ${arquivar ? "arquivado" : "desarquivado"}: ${s.nome}`);
  revalidatePath("/sdr/scripts");
  return { ok: true, mensagem: arquivar ? "Script arquivado." : "Script desarquivado (inativo)." };
}

/** Ativar exige teste depois da última mudança do conteúdo (decisão #260). Inativar é livre. */
export async function definirAtivo(id: string, ativo: boolean): Promise<R> {
  const { usuario, empresaId } = await exigirDonoSdr();
  const s = await doDono(id, empresaId);
  if (!s) return { ok: false, mensagem: "Script não encontrado." };
  if (s.status === "ARQUIVADO") return { ok: false, mensagem: "Desarquivar primeiro." };
  if (ativo && (!s.testadoEm || s.testadoEm < s.conteudoEm)) return { ok: false, mensagem: "Teste o script no simulador (pelo menos 1 conversa) antes de aprovar." };
  await prisma.sdrScript.update({ where: { id: s.id }, data: { status: ativo ? "ATIVO" : "INATIVO" } });
  await registrarLog(usuario, "SDR", `Script ${ativo ? "ativado" : "inativado"}: ${s.nome}`);
  revalidatePath("/sdr/scripts");
  return { ok: true, mensagem: ativo ? "Script aprovado e ativo." : "Script inativado." };
}
