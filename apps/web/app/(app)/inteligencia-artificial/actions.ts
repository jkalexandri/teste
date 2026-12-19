"use server";

// Super Admin → Inteligência Artificial (decisões #72, #75 e #77): provedor, modelo, chave e preços
// de cada tarefa; botão Testar; cotação do dólar para a tela de despesas.
import { MAX_COMO_QUALIFICAR, SUGESTAO_QUALIFICAR_PADRAO } from "@/lib/sugestao-qualificar";
import { revalidatePath } from "next/cache";
import { prisma } from "@filapro/db";
import { CHAVE_GLOBAL, criptografar, ErroIA, PADRAO, TAREFAS, testarConfig, type Tarefa } from "@filapro/ia";
import { exigirSuperAdmin } from "@/lib/auth/exigir";
import { IS_PRODUCTION } from "@/lib/env";

type R = { ok: boolean; mensagem: string };
const PROVEDORES = ["anthropic", "compativel", "simulado"];

function lerForm(tarefa: string, form: FormData) {
  if (!(tarefa in TAREFAS)) return { erro: "Tarefa inválida." } as const;
  const provedor = String(form.get("provedor") ?? "");
  if (!PROVEDORES.includes(provedor) || (provedor === "simulado" && IS_PRODUCTION)) return { erro: "Provedor inválido." } as const;
  const modelo = String(form.get("modelo") ?? "").trim().slice(0, 120);
  if (!modelo) return { erro: "Informe o modelo." } as const;
  const urlBase = String(form.get("urlBase") ?? "").trim().slice(0, 300);
  if (provedor === "compativel" && !/^https?:\/\//.test(urlBase)) return { erro: "Informe o endereço do provedor (começando com https://)." } as const;
  const num = (k: string) => {
    const v = parseFloat(String(form.get(k) ?? "").replace(",", "."));
    return Number.isFinite(v) && v >= 0 ? v : NaN;
  };
  const precoEntrada = num("precoEntrada"), precoSaida = num("precoSaida");
  if (Number.isNaN(precoEntrada) || Number.isNaN(precoSaida)) return { erro: "Informe os preços (dólar por 1 milhão de tokens)." } as const;
  const chaveNova = String(form.get("chave") ?? "").trim();
  return { tarefa: tarefa as Tarefa, provedor, modelo, urlBase, precoEntrada, precoSaida, chaveNova } as const;
}

export async function salvarConfigIA(tarefa: string, form: FormData): Promise<R> {
  await exigirSuperAdmin();
  const d = lerForm(tarefa, form);
  if ("erro" in d) return { ok: false, mensagem: d.erro! };
  const atual = await prisma.configIA.findUnique({ where: { tarefa } });
  // Chave em branco = mantém a salva. Para apagar, marque "remover chave".
  const chave = form.get("removerChave") === "on" ? null : d.chaveNova ? criptografar(d.chaveNova) : atual?.chave ?? null;
  const dados = { provedor: d.provedor, modelo: d.modelo, urlBase: d.urlBase, precoEntrada: d.precoEntrada, precoSaida: d.precoSaida, chave };
  await prisma.configIA.upsert({ where: { tarefa }, update: dados, create: { tarefa, ...dados } });
  revalidatePath("/inteligencia-artificial");
  return { ok: true, mensagem: `IA de “${TAREFAS[d.tarefa]}” salva.` };
}

/** Testa a configuração do formulário (antes de salvar). Usa a chave salva se o campo estiver em branco. */
export async function testarConfigIA(tarefa: string, form: FormData): Promise<R> {
  await exigirSuperAdmin();
  const d = lerForm(tarefa, form);
  if ("erro" in d) return { ok: false, mensagem: d.erro! };
  const atual = await prisma.configIA.findUnique({ where: { tarefa } });
  // Sem chave própria, o teste usa a chave única da Anthropic, como o uso real (configDaTarefa)
  const global = !d.chaveNova && !atual?.chave && d.provedor === "anthropic" ? await prisma.configIA.findUnique({ where: { tarefa: CHAVE_GLOBAL } }) : null;
  const chave = d.chaveNova || atual?.chave || global?.chave || null;
  try {
    const r = await testarConfig(d.tarefa, { tarefa, provedor: d.provedor, modelo: d.modelo, urlBase: d.urlBase, chave, precoEntrada: d.precoEntrada, precoSaida: d.precoSaida });
    return { ok: true, mensagem: `Funcionou ✓ Resposta: “${r.texto.slice(0, 120)}” • custo do teste: US$ ${r.custoUsd.toFixed(6)}` };
  } catch (e) {
    return { ok: false, mensagem: e instanceof ErroIA ? e.message : "Falha no teste." };
  }
}

export async function salvarCotacao(form: FormData): Promise<R> {
  await exigirSuperAdmin();
  const bruto = String(form.get("cotacao") ?? "").trim();
  const v = bruto ? parseFloat(bruto.replace(",", ".")) : null;
  if (v !== null && (!Number.isFinite(v) || v <= 0 || v > 100)) return { ok: false, mensagem: "Cotação inválida." };
  await prisma.configVenda.upsert({ where: { id: "config" }, update: { cotacaoDolar: v }, create: { id: "config", cotacaoDolar: v } });
  revalidatePath("/despesas-ia");
  revalidatePath("/inteligencia-artificial");
  return { ok: true, mensagem: v ? `Cotação salva: R$ ${v.toFixed(2).replace(".", ",")}` : "Cotação removida (valores só em dólar)." };
}

/** Chave única da Anthropic (decisão #78): vale para todas as tarefas do Claude que não têm chave própria. */
export async function salvarChaveGlobal(form: FormData): Promise<R> {
  await exigirSuperAdmin();
  const remover = form.get("removerChave") === "on";
  const nova = String(form.get("chave") ?? "").trim();
  if (!remover && !nova) return { ok: false, mensagem: "Cole a chave da Anthropic." };
  if (nova && !nova.startsWith("sk-ant-")) return { ok: false, mensagem: "A chave da Anthropic começa com “sk-ant-”." };
  const chave = remover ? null : criptografar(nova);
  await prisma.configIA.upsert({
    where: { tarefa: CHAVE_GLOBAL },
    update: { chave },
    create: { tarefa: CHAVE_GLOBAL, provedor: "anthropic", modelo: PADRAO.modelo, urlBase: "", precoEntrada: PADRAO.entrada, precoSaida: PADRAO.saida, chave },
  });
  revalidatePath("/inteligencia-artificial");
  return { ok: true, mensagem: remover ? "Chave única removida." : "Chave única salva para todas as tarefas do Claude." };
}

/** Testa a chave única com o modelo padrão (antes ou depois de salvar). */
export async function testarChaveGlobal(form: FormData): Promise<R> {
  await exigirSuperAdmin();
  const atual = await prisma.configIA.findUnique({ where: { tarefa: CHAVE_GLOBAL } });
  const nova = String(form.get("chave") ?? "").trim();
  const chave = nova || atual?.chave || null;
  if (!chave) return { ok: false, mensagem: "Cole a chave para testar." };
  try {
    const r = await testarConfig("gerar_mensagens", { tarefa: "gerar_mensagens", provedor: "anthropic", modelo: PADRAO.modelo, urlBase: "", chave, precoEntrada: PADRAO.entrada, precoSaida: PADRAO.saida });
    return { ok: true, mensagem: `Funcionou ✓ Resposta: “${r.texto.slice(0, 120)}”` };
  } catch (e) {
    return { ok: false, mensagem: e instanceof ErroIA ? e.message : "Falha no teste." };
  }
}

/** Texto sugestão do "Como qualificar os leads" (decisão #121). Vazio ou igual ao padrão = volta ao texto padrão do sistema. */
export async function salvarSugestaoQualificar(form: FormData): Promise<R> {
  await exigirSuperAdmin();
  // O navegador envia as quebras de linha como \r\n: normaliza para comparar com o texto padrão
  const texto = String(form.get("sugestaoQualificar") ?? "").replace(/\r\n/g, "\n").trim().slice(0, MAX_COMO_QUALIFICAR);
  const padrao = !texto || texto === SUGESTAO_QUALIFICAR_PADRAO.trim();
  await prisma.configVenda.upsert({ where: { id: "config" }, update: { sugestaoQualificar: padrao ? null : texto }, create: { id: "config", sugestaoQualificar: padrao ? null : texto } });
  revalidatePath("/inteligencia-artificial");
  revalidatePath("/atendimento-ia", "layout");
  return { ok: true, mensagem: padrao ? "Texto sugestão: usando o texto padrão do sistema." : "Texto sugestão salvo para todos os clientes." };
}
