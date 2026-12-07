"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@filapro/db";
import { exigirSuperAdmin } from "@/lib/auth/exigir";
import { criptografar, descriptografar } from "@filapro/ia";
import { ambienteDaChave, apagarWebhookNoAsaas, asaasLigado, configurarWebhookNoAsaas, ErroAsaas, testarConexao, webhookNoAsaas, type AmbienteAsaas } from "@/lib/asaas";
import { obterSessao } from "@/lib/auth/session";

// O padrão do PIX (BR Code) limita o nome a 25 e a cidade a 15 caracteres.
export async function salvarPagamento(form: FormData): Promise<{ ok: boolean; mensagem: string }> {
  await exigirSuperAdmin();
  const t = (k: string, max: number) => String(form.get(k) ?? "").trim().slice(0, max);
  const chavePix = t("chavePix", 77);
  const nomeRecebedor = t("nomeRecebedor", 25);
  const cidadeRecebedor = t("cidadeRecebedor", 15);
  const contatoPersonalizado = t("contatoPersonalizado", 200);

  if (chavePix && (!nomeRecebedor || !cidadeRecebedor)) {
    return { ok: false, mensagem: "Para o PIX, informe também o nome do recebedor e a cidade." };
  }
  await prisma.configVenda.upsert({
    where: { id: "config" },
    update: { chavePix, nomeRecebedor, cidadeRecebedor, contatoPersonalizado },
    create: { id: "config", chavePix, nomeRecebedor, cidadeRecebedor, contatoPersonalizado },
  });
  revalidatePath("/pagamento");
  return { ok: true, mensagem: "Configurações de pagamento salvas." };
}

// ===== Asaas (decisão #115, etapa A): chave de API criptografada, ambiente e teste de conexão =====

const NOME_AMBIENTE = { sandbox: "Testes (sandbox)", producao: "Produção" } as const;

/** Salva o ambiente e a chave do Asaas. A chave só é guardada depois que o teste de conexão der certo. */
export async function salvarAsaas(form: FormData): Promise<{ ok: boolean; mensagem: string }> {
  await exigirSuperAdmin();
  const ambiente: AmbienteAsaas = form.get("asaasAmbiente") === "producao" ? "producao" : "sandbox";
  const nova = String(form.get("asaasChave") ?? "").trim();
  const atual = await prisma.configVenda.upsert({ where: { id: "config" }, update: {}, create: { id: "config" } });
  // Sem chave nova: usa a salva, mas só se for do mesmo ambiente (cada ambiente do Asaas tem a própria chave)
  if (!nova && (!atual.asaasChave || atual.asaasAmbiente !== ambiente)) {
    return { ok: false, mensagem: `Cole a chave de API do ambiente ${NOME_AMBIENTE[ambiente]}.` };
  }
  const chave = nova || descriptografar(atual.asaasChave!);
  const daChave = ambienteDaChave(chave);
  if (daChave && daChave !== ambiente) {
    return { ok: false, mensagem: `Esta chave é do ambiente ${NOME_AMBIENTE[daChave]}. Escolha esse ambiente ou cole a chave de ${NOME_AMBIENTE[ambiente]}.` };
  }
  let conta: string;
  try {
    conta = await testarConexao(chave, ambiente);
  } catch (e) {
    return { ok: false, mensagem: e instanceof ErroAsaas ? e.message : "Não foi possível testar a conexão com o Asaas." };
  }
  await prisma.configVenda.update({
    where: { id: "config" },
    data: { asaasAmbiente: ambiente, asaasChave: criptografar(chave), asaasConta: conta.slice(0, 120), asaasTestadoEm: new Date() },
  });
  revalidatePath("/pagamento");
  return { ok: true, mensagem: `Asaas conectado: ${conta} (${NOME_AMBIENTE[ambiente]}).` };
}

/** Antes de remover a chave: quantas contas ainda têm cobrança automática no cartão ativa no Asaas (Módulo 3, item B4). */
export async function situacaoRemocaoAsaas(): Promise<{ assinaturas: number }> {
  await exigirSuperAdmin();
  return { assinaturas: await prisma.empresa.count({ where: { asaasAssinaturaId: { not: null } } }) };
}

/** Remove a chave do Asaas (desliga a integração). Antes, apaga o aviso (webhook) do FilaPro no Asaas; se não conseguir, a chave FICA.
 *  As assinaturas de cartão das contas NÃO são canceladas (decisão #343): cada conta usa "Desligar cobrança automática". */
export async function removerAsaas(): Promise<{ ok: boolean; mensagem: string }> {
  await exigirSuperAdmin();
  let avisoApagado = false;
  if (await asaasLigado()) {
    try {
      avisoApagado = await apagarWebhookNoAsaas();
    } catch (e) {
      return { ok: false, mensagem: `Não foi possível apagar o aviso no Asaas (${e instanceof ErroAsaas ? e.message : "erro inesperado"}). A chave foi mantida; tente de novo.` };
    }
  }
  const assinaturas = await prisma.empresa.count({ where: { asaasAssinaturaId: { not: null } } });
  await prisma.configVenda.update({ where: { id: "config" }, data: { asaasChave: null, asaasConta: null, asaasTestadoEm: null } });
  revalidatePath("/pagamento");
  return {
    ok: true,
    mensagem: `Chave do Asaas removida${avisoApagado ? " e aviso apagado no Asaas" : ""}.${assinaturas ? ` Atenção: ${assinaturas} conta(s) ainda têm cobrança automática ativa no Asaas.` : ""}`,
  };
}

/** Cria ou corrige o aviso (webhook) do FilaPro direto no Asaas, sem passo manual no painel deles. */
export async function configurarAvisoAsaas(): Promise<{ ok: boolean; mensagem: string }> {
  await exigirSuperAdmin();
  const s = await obterSessao();
  // E-mail que o Asaas avisa se o webhook falhar: o do Super Admin
  const email = s?.usuario.email ?? process.env.SUPERADMIN_EMAIL ?? "";
  try {
    const r = await configurarWebhookNoAsaas(email);
    return { ok: true, mensagem: r.criado ? "Aviso criado no Asaas. Crie uma cobrança de teste para conferir." : "Aviso atualizado no Asaas (token, eventos e fila liberada)." };
  } catch (e) {
    return { ok: false, mensagem: e instanceof ErroAsaas ? `Asaas: ${e.message}` : "Não foi possível configurar o aviso no Asaas." };
  }
}

/** Situação do aviso no Asaas: existe, ativado, fila pausada. */
export async function verificarAvisoAsaas(): Promise<{ ok: boolean; mensagem: string }> {
  await exigirSuperAdmin();
  try {
    const w = await webhookNoAsaas();
    if (!w) return { ok: false, mensagem: "O aviso não está cadastrado no Asaas. Clique em “Configurar aviso automaticamente”." };
    if (w.interrupted) return { ok: false, mensagem: "O aviso existe, mas a fila está PAUSADA no Asaas. Clique em “Configurar aviso automaticamente” para liberar." };
    if (w.enabled === false) return { ok: false, mensagem: "O aviso existe, mas está DESATIVADO no Asaas. Clique em “Configurar aviso automaticamente”." };
    return { ok: true, mensagem: "Aviso cadastrado e ativo no Asaas." };
  } catch (e) {
    return { ok: false, mensagem: e instanceof ErroAsaas ? `Asaas: ${e.message}` : "Não foi possível consultar o Asaas." };
  }
}

/** Juros do parcelamento no cartão (decisão #115, item j): % ao mês; vazio = sem parcelamento; 0 = sem juros. */
export async function salvarJuros(form: FormData): Promise<{ ok: boolean; mensagem: string }> {
  await exigirSuperAdmin();
  const bruto = String(form.get("jurosParcelaMes") ?? "").trim().replace(",", ".");
  const juros = bruto === "" ? null : Number(bruto);
  if (juros != null && (!Number.isFinite(juros) || juros < 0 || juros > 15)) return { ok: false, mensagem: "Informe os juros entre 0 e 15% ao mês (ou deixe vazio para não parcelar)." };
  await prisma.configVenda.upsert({ where: { id: "config" }, update: { jurosParcelaMes: juros }, create: { id: "config", jurosParcelaMes: juros } });
  revalidatePath("/pagamento");
  return {
    ok: true,
    mensagem: juros == null ? "Parcelamento desligado: cartão só à vista." : juros === 0 ? "Parcelamento até 6x sem juros (trimestral e anual)." : `Parcelamento até 6x com juros de ${juros.toLocaleString("pt-BR")}% ao mês (trimestral e anual).`,
  };
}
