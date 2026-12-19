// Camada de IA do FilaPro Leads (etapa 9a — decisões #72, #75 e #77).
// Toda chamada passa por aqui: escolhe o provedor/modelo da tarefa (menu do Super Admin),
// chama o conector, calcula o custo e registra o uso (tela de despesas).
import { prisma, ESTRUTURAS, VERSOES_POR_GERACAO, type Estrutura } from "@filapro/db";
import { conectorAnthropic } from "./conectores/anthropic";
import { conectorCompativel } from "./conectores/compativel";
import { conectorSimulado } from "./conectores/simulado";
import { descriptografar } from "./cripto";
import { custoUsd, PADRAO } from "./precos";
import { ErroIA, type Conector, type PedidoIA, type Provedor, type RespostaIA, type Tarefa } from "./tipos";

export * from "./tipos";
export * from "./precos";
export * from "./status-atendimento";
export { criptografar, descriptografar } from "./cripto";

const CONECTORES: Record<Provedor, Conector> = { anthropic: conectorAnthropic, compativel: conectorCompativel, simulado: conectorSimulado };

export type ConfigTarefa = { tarefa: string; provedor: string; modelo: string; urlBase: string; chave: string | null; precoEntrada: number; precoSaida: number };

/** Configuração da tarefa (ou o padrão: Claude Haiku 5.5). */
/** Registro especial que guarda a chave única da Anthropic (decisão #78). */
export const CHAVE_GLOBAL = "_anthropic";

export async function configDaTarefa(tarefa: Tarefa): Promise<ConfigTarefa> {
  const [c, global] = await Promise.all([prisma.configIA.findUnique({ where: { tarefa } }), prisma.configIA.findUnique({ where: { tarefa: CHAVE_GLOBAL } })]);
  const cfg: ConfigTarefa = c
    ? { tarefa: c.tarefa, provedor: c.provedor, modelo: c.modelo, urlBase: c.urlBase, chave: c.chave, precoEntrada: c.precoEntrada, precoSaida: c.precoSaida }
    : { tarefa, provedor: PADRAO.provedor, modelo: PADRAO.modelo, urlBase: "", chave: null, precoEntrada: PADRAO.entrada, precoSaida: PADRAO.saida };
  // Sem chave própria, a tarefa que usa o Claude usa a chave única
  if (cfg.provedor === "anthropic" && !cfg.chave && global?.chave) cfg.chave = global.chave;
  return cfg;
}

export type QuemUsa = { empresaId?: string | null; usuarioId?: string | null };

/**
 * Chama a IA da tarefa e registra o uso. Lança ErroIA com mensagem clara se algo falhar
 * (e registra a falha com custo zero, para o Super Admin ver).
 * `configTeste` permite o botão "Testar" do menu usar uma configuração ainda não salva.
 */
export async function chamarIA(tarefa: Tarefa, pedido: PedidoIA, quem: QuemUsa, configTeste?: ConfigTarefa): Promise<RespostaIA & { custoUsd: number }> {
  const cfg = configTeste ?? (await configDaTarefa(tarefa));
  const provedor = cfg.provedor as Provedor;
  if (provedor === "simulado" && process.env.NEXT_PUBLIC_APP_ENV === "production") throw new ErroIA("IA simulada não pode ser usada em produção.");
  const conector = CONECTORES[provedor];
  if (!conector) throw new ErroIA(`Provedor de IA desconhecido: ${cfg.provedor}`);
  let chave: string | null = null;
  if (cfg.chave) {
    try { chave = configTeste && !cfg.chave.startsWith("v1:") ? cfg.chave : descriptografar(cfg.chave); } catch { throw new ErroIA("Não foi possível ler a chave salva. Salve a chave de novo no menu."); }
  }
  const registro = { tarefa, provedor: cfg.provedor, modelo: cfg.modelo, empresaId: quem.empresaId ?? null, usuarioId: quem.usuarioId ?? null };
  try {
    const r = await conector.chamar({ provedor, modelo: cfg.modelo, urlBase: cfg.urlBase, chave }, pedido);
    const custo = custoUsd(r.uso, { entrada: cfg.precoEntrada, saida: cfg.precoSaida });
    await prisma.usoIA.create({ data: { ...registro, ...r.uso, custoUsd: custo } });
    return { ...r, custoUsd: custo };
  } catch (e) {
    const msg = e instanceof ErroIA ? e.message : "Falha inesperada na IA.";
    await prisma.usoIA.create({ data: { ...registro, ok: false, erro: msg.slice(0, 300) } }).catch(() => undefined);
    throw e instanceof ErroIA ? e : new ErroIA(msg);
  }
}

// ===================== Gerar mensagens (principal + 3 variações numa chamada) =====================

const REGRAS_MENSAGENS = `Regras: use {nome} onde entraria o primeiro nome do lead; pode começar com {saudacao} (vira "Oi", "Olá" ou "Bom dia/Boa tarde/Boa noite");
use SOMENTE a "Mensagem de Referência": não cite nome de pessoa, de empresa, de produto ou de cidade, nem assine a mensagem, se isso não estiver escrito na referência;
não invente preços, datas, promoções, números, depoimentos ou dados que não estejam na referência; não use links que não estejam na referência;
termine com uma pergunta simples que convide a responder.
NUNCA cite o nome da plataforma de envio ("FilaPro", "FilaPro Leads" ou parecido): a mensagem é da empresa do usuário e o lead não pode ver o nome do sistema.`;
const TEXTO_VERSOES = `Cada versão reescreve a mensagem INTEIRA de um jeito realmente diferente, com o mesmo sentido: troque vocabulário, ordem das ideias, abertura e tamanho
(não basta trocar "Olá" por "Oi"). Nenhuma versão pode ser igual a outra. Cada versão tem uma "estrutura":
- "DIRETO": vai direto ao ponto, apresentando a ideia em poucas frases;
- "PERGUNTA": abre com uma pergunta que desperte o interesse;
- "PROVA_SOCIAL": apoia-se em UM fato real (resultado, quantidade de clientes, depoimento) que esteja escrito na referência.
Se NÃO houver nenhum fato assim, NÃO escreva versões PROVA_SOCIAL: use só DIRETO e PERGUNTA. Distribua as versões entre as estruturas possíveis.`;

// Camada 1 (decisão #232): a IA escreve a principal e 10 versões numa chamada (ou só as 10 versões, se a principal já existe).
const SISTEMA_MENSAGENS = `MENSAGENS DE CAMPANHA. Você escreve mensagens de prospecção para WhatsApp, em português do Brasil.
A partir da "Mensagem de Referência" do usuário, escreva:
- "principal": a mensagem principal, curta (até 400 caracteres), natural e humana, com a mesma intenção da referência;
- "versoes": ${VERSOES_POR_GERACAO} versões da mensagem principal. ${TEXTO_VERSOES}
${REGRAS_MENSAGENS}
Responda SOMENTE com JSON no formato {"principal": "...", "versoes": [{"estrutura": "DIRETO", "texto": "..."}]}.`;
const SISTEMA_SO_VERSOES = `MENSAGENS DE CAMPANHA — SOMENTE VERSÕES. Você escreve mensagens de prospecção para WhatsApp, em português do Brasil.
A mensagem principal do usuário JÁ ESTÁ ESCOLHIDA: não a reescreva. A partir dela (e da "Mensagem de Referência"), escreva ${VERSOES_POR_GERACAO} versões. ${TEXTO_VERSOES}
${REGRAS_MENSAGENS}
Responda SOMENTE com JSON no formato {"versoes": [{"estrutura": "DIRETO", "texto": "..."}]}.`;

export type VersaoIA = { texto: string; estrutura: Estrutura };
/** O nome da plataforma nunca pode aparecer no texto que o lead recebe (decisão do dono, LEIA-ME seção 3, item 4) */
const CITA_PLATAFORMA = /fila\s*pro/i;

/** Extrai o JSON da resposta (tolerante a texto em volta). Aceita também o formato antigo ("variacoes": lista de textos). */
export function lerJsonMensagens(texto: string, exigirPrincipal = true): { principal: string; versoes: VersaoIA[] } | null {
  const i = texto.indexOf("{"), f = texto.lastIndexOf("}");
  if (i < 0 || f <= i) return null;
  try {
    const j = JSON.parse(texto.slice(i, f + 1)) as { principal?: unknown; versoes?: unknown; variacoes?: unknown };
    const principal = typeof j.principal === "string" ? j.principal.trim() : "";
    if (exigirPrincipal && !principal) return null;
    const bruto = Array.isArray(j.versoes) ? j.versoes : Array.isArray(j.variacoes) ? j.variacoes : [];
    const vistos = new Set<string>();
    const versoes: VersaoIA[] = [];
    for (const x of bruto) {
      const t = typeof x === "string" ? x : x && typeof x === "object" && typeof (x as { texto?: unknown }).texto === "string" ? (x as { texto: string }).texto : "";
      const limpo = t.trim();
      const chave = limpo.toLowerCase();
      if (!limpo || vistos.has(chave)) continue;
      vistos.add(chave);
      const est = x && typeof x === "object" ? String((x as { estrutura?: unknown }).estrutura) : "";
      versoes.push({ texto: limpo, estrutura: (ESTRUTURAS as readonly string[]).includes(est) ? (est as Estrutura) : "DIRETO" });
      if (versoes.length >= VERSOES_POR_GERACAO) break;
    }
    if (!exigirPrincipal && !versoes.length) return null;
    return { principal, versoes };
  } catch {
    return null;
  }
}

/**
 * Gera a mensagem principal + as versões (uma chamada). Com `principalEscolhida`, gera SÓ as versões e mantém essa principal.
 * Se a IA cortar a resposta no limite de tamanho, tenta de novo com um limite maior (como nos materiais — decisão #225).
 */
// `_fichaEmpresa` não é mais usada (a geração parte só da referência); o parâmetro fica para não mudar os chamadores.
export async function gerarMensagens(referencia: string, _fichaEmpresa: string, quem: QuemUsa, principalEscolhida?: string) {
  const soVersoes = !!principalEscolhida?.trim();
  const r = await reforcarSeCortada(
    (maxTokens) => chamarIA(
      "gerar_mensagens",
      {
        sistema: soVersoes ? SISTEMA_SO_VERSOES : SISTEMA_MENSAGENS,
        // A IA usa só a Mensagem de Referência (regra do dono, 12/12/2026): a ficha da empresa NÃO entra na geração das mensagens de campanha
        mensagens: [{ papel: "usuario", texto: soVersoes ? `Mensagem de Referência:\n${referencia}\n\nMensagem principal (já escolhida, não reescreva):\n${principalEscolhida}` : `Mensagem de Referência:\n${referencia}` }],
        maxTokens,
      },
      quem,
    ),
    [4000, 8000],
  );
  const m = lerJsonMensagens(r.texto, !soVersoes);
  if (!m) throw new ErroIA("A IA respondeu num formato inesperado. Tente de novo.");
  // Regra da marca (decisão #235): o texto que o lead recebe nunca cita a plataforma. Além de pedir à IA, o sistema confere:
  // versão que cita o nome é descartada; se a principal citar, a geração é recusada (e a geração da campanha é devolvida).
  if (!soVersoes && CITA_PLATAFORMA.test(m.principal)) throw new ErroIA("A IA citou o nome da plataforma na mensagem. Tente de novo.");
  const versoes = m.versoes.filter((v) => !CITA_PLATAFORMA.test(v.texto));
  if (soVersoes && !versoes.length) throw new ErroIA("A IA citou o nome da plataforma nas versões. Tente de novo.");
  return { principal: soVersoes ? principalEscolhida!.trim() : m.principal, versoes, custoUsd: r.custoUsd };
}

/** Teste rápido do menu: uma pergunta curta com a configuração informada. */
export async function testarConfig(tarefa: Tarefa, cfg: ConfigTarefa) {
  const r = await chamarIA(tarefa, { sistema: "Responda em português, numa frase curta.", mensagens: [{ papel: "usuario", texto: "Diga 'Conexão OK' e o seu nome de modelo." }], maxTokens: 200 }, {}, cfg);
  return { texto: r.texto, custoUsd: r.custoUsd, modelo: r.modelo };
}

// ===================== Empresa | IA (etapa 9b — decisões #74, #75 e #77) =====================

/** Tamanho máximo da ficha (≈3 páginas): o material não aumenta o custo das conversas. */
export const MAX_TOKENS_FICHA = 7500; // era 2.500: com o "pensamento" do modelo a ficha também podia ser cortada (decisão #223)
const SISTEMA_RESUMO = `RESUMO DO MATERIAL. Você ajuda a montar o conhecimento de uma empresa para um atendente de WhatsApp.
Leia o material e escreva, em português, um resumo objetivo (até 2.500 palavras, sem cortar detalhes: nomes, siglas e termos técnicos, números, prazos, condições, regras e exemplos) só com fatos úteis para vender e atender:
produtos/serviços, preços e condições (se houver), diferenciais, público, horários, endereço, contatos, perguntas frequentes.
Se for imagem, transcreva os textos importantes e descreva o que aparece. Não invente nada que não esteja no material.`;
const SISTEMA_FICHA = `FICHA DA EMPRESA. Monte a ficha que um atendente de WhatsApp vai usar, em português, organizada em tópicos curtos
(Sobre a empresa; Produtos e serviços; Preços e condições; Diferenciais; Atendimento e contatos; Perguntas frequentes).
Use somente as informações recebidas, sem inventar. Seja compacto: no máximo cerca de 2.500 palavras.`;

/**
 * Tenta com o limite de tamanho da resposta e, se a IA responder "cortada no limite de tamanho", tenta de novo com o próximo limite
 * (decisão #225). Só o teto muda: o tamanho do texto continua sendo pedido no prompt. Outros erros não repetem.
 */
export async function reforcarSeCortada<T>(executar: (maxTokens: number) => Promise<T>, limites: number[]): Promise<T> {
  let ultimo: unknown;
  for (const maxTokens of limites) {
    try { return await executar(maxTokens); }
    catch (e) {
      ultimo = e;
      if (!(e instanceof ErroIA) || !/cortada no limite/.test(e.message)) throw e;
    }
  }
  throw ultimo;
}

/** Resume um material (texto ou imagem). Conta o uso para a conta. */
export async function resumirMaterial(material: { texto?: string; imagem?: { tipo: string; base64: string } }, quem: QuemUsa) {
  const r = await reforcarSeCortada((maxTokens) => chamarIA(
    "aprender",
    {
      sistema: SISTEMA_RESUMO,
      mensagens: [{ papel: "usuario", texto: material.texto ? `Material:\n${material.texto.slice(0, 60_000)}` : "Leia esta imagem.", imagens: material.imagem ? [material.imagem] : undefined }],
      // O resumo pede até ~2.500 palavras (decisão #244), e o "pensamento" do modelo conta no limite: 7.000 e, se ainda cortar, 14.000 (decisão #223/#225)
      maxTokens,
      // Material longo (PDF de 40+ páginas) leva mais que os 20 s padrão para gerar o resumo; roda em segundo plano (v1.119.0)
      tempoMs: 90_000,
    },
    quem,
  ), [7000, 14000]);
  return r.texto;
}

/** Monta a ficha compacta a partir dos campos e dos resumos dos materiais. */
export async function montarFicha(campos: { nome: string; endereco: string; telefone: string; whatsapp: string; atividade: string }, resumos: string[], quem: QuemUsa) {
  const dados = [
    `Nome da empresa: ${campos.nome || "-"}`, `Endereço: ${campos.endereco || "-"}`, `Telefone: ${campos.telefone || "-"}`,
    `WhatsApp: ${campos.whatsapp || "-"}`, `Atividade: ${campos.atividade || "-"}`,
    ...resumos.map((r, i) => `\n--- Material ${i + 1} ---\n${r}`),
  ].join("\n");
  const r = await reforcarSeCortada((maxTokens) => chamarIA("aprender", { sistema: SISTEMA_FICHA, mensagens: [{ papel: "usuario", texto: dados.slice(0, 80_000) }], maxTokens }, quem), [MAX_TOKENS_FICHA, MAX_TOKENS_FICHA * 2]);
  return r.texto;
}
export * from "./conversa";
export * from "./materiais";
export * from "./atendimento";
