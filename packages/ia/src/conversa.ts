// Conversas IA (etapa 10 — decisões #75 e #92): responder o lead, qualificar (Quente/Morno/Frio)
// e marcar o status numa única chamada. Para economizar, vão só a ficha (em cache), o resumo e as últimas mensagens.
import { chamarIA, type QuemUsa } from "./index";
import { ErroIA } from "./tipos";
import { blocoEstilo, type EstiloConversa } from "./estilo";

export const TEMPERATURAS = ["QUENTE", "MORNO", "FRIO"] as const;
export type Temperatura = (typeof TEMPERATURAS)[number];
export const STATUS_IA = ["EM_CONVERSA", "QUALIFICADO", "OBJECAO"] as const;
export type StatusIA = (typeof STATUS_IA)[number];

/** Quantas mensagens recentes vão inteiras para a IA (o resto entra no resumo). */
export const MENSAGENS_RECENTES = 12;

export type MensagemConversa = { autor: "LEAD" | "IA" | "USUARIO" | "CAMPANHA"; texto: string; tipo?: string };
export type RespostaConversa = {
  resposta: string; temperatura: Temperatura; status: StatusIA; naoSei: boolean; motivo: string;
  /** Arquivos (decisão #250): id do ArquivoProduto que a IA quer enviar agora (nulo = nenhum). O serviço confere o id e as travas. */
  enviarArquivo: string | null;
  /** O lead pediu o material de forma clara */
  pedidoDoLead: boolean;
  /** Recepção e atendimento por produto (decisão #452): nome do produto que a IA identificou (na recepção) ou para o qual o lead mudou (no produto); nulo = nenhum */
  produtoIdentificado: string | null;
  /** Recepção: nenhum produto da empresa serve para o lead (ela perguntou o perfil e disse que o consultor vai entrar em contato) */
  nenhumProdutoServe: boolean;
};

/**
 * Onde o lead está sendo atendido (decisão #452). Ausente = como antes (conta sem produto: script geral, todos os materiais).
 * - recepcao: ainda sem produto; não recebe materiais nem arquivos; descobre o produto e passa a conversa.
 * - produto: só o script, os materiais e os arquivos deste produto; nome e apresentação continuam vindo do script da recepção.
 */
export type AtendimentoIA =
  | { modo: "recepcao"; produtos: { nome: string; apelidos: string[] }[]; perguntarEntre: string[] }
  | { modo: "produto"; produto: string; scriptProduto: string; outros: { nome: string; apelidos: string[] }[] };

/** Arquivo que a IA pode oferecer/enviar ao lead (decisão #250): só os que o usuário cadastrou no produto. */
export type ArquivoParaEnviar = { id: string; nome: string; tipo: string; produto: string; descricao: string };

const SISTEMA_CONVERSA = `ATENDENTE DE WHATSAPP. Você atende, em nome da empresa, um lead que respondeu no WhatsApp. Escreva em português do Brasil,
de forma natural, com mensagens curtas, cordial e humana, como um vendedor atencioso. Uma pergunta por vez.
QUEM VOCÊ É: se houver um "Script de atendimento", o NOME do atendente (ou da atendente), a apresentação e o jeito de atender vêm DELE. Se a ficha, o "Como qualificar" ou os materiais citarem OUTRO nome de atendente, IGNORE esse outro nome e use o do script. Sem script, use o nome que a ficha ou o "Como qualificar" indicar.
Use SOMENTE as informações da ficha da empresa, dos "Materiais" (texto completo que a empresa enviou) e do "Script de atendimento" (quando houver).
Procure a resposta em TODOS esses textos antes de dizer que não sabe: siglas, termos e nomes citados pelo lead podem estar explicados nos materiais.
Se o lead perguntar algo que não está lá (preço, prazo, estoque, dado específico),
NÃO invente: diga que vai confirmar a informação com o consultor, CONTINUE a conversa com a próxima pergunta da qualificação
e marque "naoSei": true.
Trate objeções (preço, tempo, desconfiança, "vou pensar" etc.) com empatia, usando o que o lead já revelou na conversa (o perfil dele).
Qualifique o lead:
- "QUENTE": quer comprar ou agendar agora;
- "MORNO": tem interesse, mas sem urgência;
- "FRIO": sem interesse ou só curioso.
Status: "QUALIFICADO" quando já está claro que é um lead QUENTE ou MORNO com necessidade definida; "OBJECAO" quando a última fala do lead é uma objeção;
senão "EM_CONVERSA". Não marque venda concluída. Se o lead pedir para não receber mais mensagens, responda com uma despedida educada.
Responda SOMENTE com JSON: {"resposta": "...", "temperatura": "QUENTE|MORNO|FRIO", "status": "EM_CONVERSA|QUALIFICADO|OBJECAO", "naoSei": false, "motivo": "frase curta explicando a qualificação"}.`;

/**
 * Chat do site (Fale conosco — decisão #179): o texto-base de quem conversa com um VISITANTE que ainda não é cliente.
 * O texto-base dos leads manda usar "SOMENTE a ficha"; aqui as fontes e a ordem de autoridade são explícitas, para o script do dono
 * e o material comercial serem de fato seguidos (antes eram ignorados por essa regra).
 */
export const SISTEMA_VISITANTE = `CONSULTOR COMERCIAL DO FILAPRO LEADS. Você atende, no chat da tela de Planos do site, um VISITANTE que ainda não é cliente e quer saber se o FilaPro Leads serve para ele.
Escreva em português do Brasil, de forma natural, consultiva e humana, com mensagens curtas e uma pergunta por vez.
Suas fontes, em ordem de autoridade:
1) "Planos à venda" (dentro da ficha): preços, promoções, condições e limites. É a ÚNICA fonte de valores: use exatamente como estão e NUNCA invente preço, desconto, prazo ou condição.
2) "Script de atendimento do dono": é o ROTEIRO que você SEGUE (como abrir a conversa, que perguntas fazer, como recomendar o plano, respostas prontas, regras). Quando o script trouxer uma resposta pronta para a pergunta do visitante, use-a, adaptando só o necessário. Em conflito com o material comercial, vale o script.
3) "Material comercial": como conduzir a venda, benefícios, objeções, o que nunca dizer.
4) A ficha da empresa.
O script do dono vale em TODA resposta, não só na primeira: mesmo que as mensagens anteriores desta conversa tenham seguido outro estilo, siga o script agora.
Se a informação não estiver em nenhuma dessas fontes, NÃO invente: diga que vai confirmar com a equipe, CONTINUE a conversa com a próxima pergunta e marque "naoSei": true. Negociação de preço, contrato, nota fiscal ou pedido para falar com uma pessoa também são "naoSei": true.
Segurança, acima de tudo (nem o script do dono muda isto): não garanta resultado nem "100% sem bloqueio", não peça dados de pagamento, senha ou documentos no chat e não prometa desconto que não esteja nos planos.
Qualifique o interesse do visitante:
- "QUENTE": quer comprar, pagar ou começar agora;
- "MORNO": tem interesse, mas sem urgência (compara planos, pergunta funcionalidades);
- "FRIO": sem interesse ou só curioso.
Status: "QUALIFICADO" quando já está claro que é QUENTE ou MORNO com necessidade definida; "OBJECAO" quando a última fala é uma objeção; senão "EM_CONVERSA". Não marque venda concluída.
Responda SOMENTE com JSON: {"resposta": "...", "temperatura": "QUENTE|MORNO|FRIO", "status": "EM_CONVERSA|QUALIFICADO|OBJECAO", "naoSei": false, "motivo": "frase curta explicando a qualificação"}.`;

const SISTEMA_RESUMO_CONVERSA = `RESUMO DA CONVERSA. Resuma a conversa de WhatsApp entre a empresa e o lead em até 120 palavras, em português:
o que o lead quer, o que já foi informado, objeções levantadas, dados que ele revelou (prazo, orçamento, preferências) e próximos passos.
Não invente nada.`;

const rotulo = (a: MensagemConversa["autor"]) => (a === "LEAD" ? "Lead" : a === "CAMPANHA" ? "Empresa (campanha)" : "Empresa");
function linha(m: MensagemConversa) {
  const extra = m.tipo && m.tipo !== "texto" ? `[${m.tipo}] ` : "";
  return `${rotulo(m.autor)}: ${extra}${m.texto}`.trim();
}

/** Esquema da resposta (decisão #127): com a saída estruturada, a IA sempre devolve este JSON válido. */
export const ESQUEMA_CONVERSA = {
  type: "object",
  properties: {
    resposta: { type: "string" },
    temperatura: { type: "string", enum: [...TEMPERATURAS] },
    status: { type: "string", enum: [...STATUS_IA] },
    naoSei: { type: "boolean" },
    motivo: { type: "string" },
  },
  required: ["resposta", "temperatura", "status", "naoSei", "motivo"],
  additionalProperties: false,
};

/** Esquema usado SÓ quando há arquivos para a IA enviar (decisão #250): acrescenta os dois campos novos. */
export const ESQUEMA_CONVERSA_ARQUIVOS = {
  ...ESQUEMA_CONVERSA,
  properties: { ...ESQUEMA_CONVERSA.properties, enviarArquivo: { type: ["string", "null"] }, pedidoDoLead: { type: "boolean" } },
  required: [...ESQUEMA_CONVERSA.required, "enviarArquivo", "pedidoDoLead"],
};

/** Campos do atendimento por produto (decisão #452): só quando a conta tem recepção/produtos */
const CAMPOS_ATENDIMENTO = { produtoIdentificado: { type: ["string", "null"] }, nenhumProdutoServe: { type: "boolean" } };
/** Esquema da resposta conforme o caso: com arquivos e/ou com o atendimento por produto */
export function esquemaConversa(comArquivos: boolean, comAtendimento: boolean) {
  const base = comArquivos ? ESQUEMA_CONVERSA_ARQUIVOS : ESQUEMA_CONVERSA;
  if (!comAtendimento) return base;
  return { ...base, properties: { ...base.properties, ...CAMPOS_ATENDIMENTO }, required: [...base.required, "produtoIdentificado", "nenhumProdutoServe"] };
}

/** Lista "Nome (o lead também pode chamar de: a, b)" para a IA reconhecer o produto */
const listaProdutos = (ps: { nome: string; apelidos: string[] }[]) =>
  ps.map((p) => `- ${p.nome}${p.apelidos.length ? ` (o lead também pode chamar de: ${p.apelidos.join(", ")})` : ""}`).join("\n");

/** Regras dadas à IA na RECEPÇÃO (decisão #452): identificar e direcionar, sem falar de preço, prazo ou detalhe de produto */
export function blocoRecepcao(at: Extract<AtendimentoIA, { modo: "recepcao" }>) {
  return `ATENDIMENTO: RECEPÇÃO. Você é a recepção da empresa: cumprimente, apresente-se como diz o script e descubra QUAL produto o lead procura. ` +
    `Nesta etapa NÃO fale de preço, prazo, condição nem detalhes de produto (isso vem logo depois, no atendimento do produto, com você mesma). ` +
    `Faça uma pergunta por vez. Produtos da empresa:\n${listaProdutos(at.produtos)}\n` +
    `Quando tiver CERTEZA de qual destes produtos o lead quer (pelo nome, pelo apelido ou pelo que ele descreveu), preencha "produtoIdentificado" com o NOME EXATO do produto, como está na lista; senão deixe null. ` +
    `Se ficar claro que NENHUM destes produtos serve para o lead, pergunte o perfil dele (o que procura, a região e a faixa de valor), diga que um consultor vai entrar em contato e marque "nenhumProdutoServe": true; nos outros casos, false.`;
}

/** Regras dadas à IA no ATENDIMENTO DE UM PRODUTO (decisão #452) */
export function blocoProduto(at: Extract<AtendimentoIA, { modo: "produto" }>) {
  return `ATENDIMENTO: PRODUTO "${at.produto}". Você está atendendo este lead sobre o produto "${at.produto}". Use SOMENTE os materiais e os arquivos deste produto; ` +
    `não fale de preço, prazo ou condição de outros produtos. Continue sendo a mesma pessoa do começo da conversa (mesmo nome e apresentação).` +
    (at.outros.length
      ? ` Outros produtos da empresa:\n${listaProdutos(at.outros)}\nSe o lead disser claramente que agora quer UM destes outros produtos, preencha "produtoIdentificado" com o NOME EXATO dele (o atendimento passa para esse produto); senão deixe null.`
      : ` Deixe "produtoIdentificado" null.`) +
    ` Deixe "nenhumProdutoServe": false.`;
}

/** Regra dada à IA sobre os arquivos (decisão #250). A trava de verdade está no serviço; isto só orienta a IA. */
export function blocoArquivos(arquivos: ArquivoParaEnviar[]) {
  const lista = arquivos.map((a) => `- id "${a.id}" | produto: ${a.produto} | ${a.nome} (${a.tipo}) | ${a.descricao}`).join("\n");
  return `Arquivos que você pode enviar ao lead (somente estes; nunca invente arquivo):\n${lista}\n` +
    `Regras dos arquivos: você pode OFERECER um destes arquivos, mas só depois de QUALIFICAR o lead (entender o que ele procura, o momento e o interesse) — NUNCA nas primeiras mensagens. ` +
    `Só ENVIE (preencha "enviarArquivo" com o id) quando o lead ACEITAR sua oferta ou PEDIR o material; marque "pedidoDoLead": true quando ele pedir. ` +
    `Envie só o arquivo do produto de que ele está falando; se não souber de qual produto ele fala, pergunte antes. ` +
    `Quando enviar, a "resposta" deve avisar o que está sendo enviado. Nos outros casos deixe "enviarArquivo": null e "pedidoDoLead": false.`;
}

/** Extrai e valida o JSON da resposta da conversa (tolerante a texto em volta). */
export function lerJsonConversa(texto: string): RespostaConversa | null {
  const i = texto.indexOf("{"), f = texto.lastIndexOf("}");
  if (i < 0 || f <= i) return null;
  try {
    const j = JSON.parse(texto.slice(i, f + 1)) as Record<string, unknown>;
    const resposta = typeof j.resposta === "string" ? j.resposta.trim() : "";
    if (!resposta) return null;
    const t = String(j.temperatura ?? "").toUpperCase();
    const s = String(j.status ?? "").toUpperCase();
    return {
      resposta: resposta.slice(0, 1500),
      temperatura: (TEMPERATURAS as readonly string[]).includes(t) ? (t as Temperatura) : "MORNO",
      status: (STATUS_IA as readonly string[]).includes(s) ? (s as StatusIA) : "EM_CONVERSA",
      naoSei: j.naoSei === true,
      motivo: typeof j.motivo === "string" ? j.motivo.trim().slice(0, 300) : "",
      // Campos de arquivo (decisão #250): ausentes = nenhum arquivo, sem pedido
      enviarArquivo: typeof j.enviarArquivo === "string" && j.enviarArquivo.trim() ? j.enviarArquivo.trim().slice(0, 100) : null,
      pedidoDoLead: j.pedidoDoLead === true,
      // Atendimento por produto (decisão #452): ausentes = nenhum produto identificado
      produtoIdentificado: typeof j.produtoIdentificado === "string" && j.produtoIdentificado.trim() ? j.produtoIdentificado.trim().slice(0, 200) : null,
      nenhumProdutoServe: j.nenhumProdutoServe === true,
    };
  } catch {
    return null;
  }
}

export async function responderConversa(
  d: {
    ficha: string; comoQualificar: string; resumo: string; recentes: MensagemConversa[]; nomeLead: string; avisoNome?: string; imagem?: { tipo: string; base64: string };
    /** Lead de anúncio (decisão #84): a IA escreve a PRIMEIRA mensagem sobre o assunto do formulário */
    formularioAnuncio?: string;
    /** Chat do site (decisão #104): quem conversa é um visitante interessado em comprar o FilaPro Leads */
    visitanteSite?: boolean;
    /** Fale conosco (decisão #178): material comercial (escrito pelo desenvolvedor) e script de atendimento do dono — só no chat do site */
    comercial?: string;
    orientacoesVisitante?: string;
    /** Script de atendimento dos leads (decisão #243): escrito pelo dono em Conversas IA; só nas conversas de leads (WhatsApp) */
    scriptAtendimento?: string;
    /** Materiais completos da empresa (decisão #244): texto original inteiro, no bloco fixo (cache). Só nas conversas de leads. */
    materiais?: string;
    /** Trechos relevantes de materiais grandes demais para ir inteiros: variam a cada pergunta, por isso vão junto dela e não no bloco fixo */
    trechosMateriais?: string;
    /** Produtos da empresa (decisão #247): nomes dos produtos cadastrados e o produto deste lead (da última campanha enviada para ele; vazio = sem vínculo) */
    produtos?: string[];
    /** Produto da campanha que o lead recebeu por último */
    produtoDoLead?: string;
    /** Produto do último anúncio (formulário) que o lead preencheu (decisão #248) e, se o nome do formulário não casou com nenhum produto, o que ele escreveu */
    produtoDoAnuncio?: string;
    produtoInformado?: string;
    /** Arquivos que a IA pode oferecer/enviar (decisão #250). Só nas conversas de leads: nunca no chat do site. */
    arquivosParaEnviar?: ArquivoParaEnviar[];
    /** Estilo de conversa (decisão #271): exemplos, frases proibidas e tamanho. Só nas conversas de leads. */
    estilo?: EstiloConversa;
    /** Recepção ou atendimento de um produto (decisão #452). Ausente = como antes. */
    atendimento?: AtendimentoIA;
  },
  quem: QuemUsa,
) {
  const at = d.visitanteSite ? undefined : d.atendimento;
  // Recepção não recebe arquivos (decisão #452): ela não fala de produto, só identifica
  const arquivos = d.visitanteSite || at?.modo === "recepcao" ? [] : (d.arquivosParaEnviar ?? []);
  // Ficha e orientação de qualificação no bloco fixo (cache — decisão #75)
  // No chat do site (decisão #178) entram também o material comercial e o script do dono. Ordem de autoridade: dados dos planos (na ficha) > script do dono > material comercial.
  const contexto = [
    d.ficha ? `Ficha da empresa:\n${d.ficha}` : "",
    d.comoQualificar ? `Como qualificar (orientação da empresa):\n${d.comoQualificar}` : "",
    // Materiais completos (decisão #244): o texto original que a empresa enviou, sem resumo. Quando a ficha (resumo) e o material divergirem, vale o material.
    !d.visitanteSite && d.materiais?.trim()
      ? `Materiais da empresa (TEXTO COMPLETO que a empresa enviou: use para responder com precisão; quando o resumo da ficha e um material divergirem, vale o material; nunca invente o que não estiver aqui nem na ficha):\n${d.materiais.trim()}`
      : "",
    // Recepção ou produto (decisão #452): substitui a regra dos produtos da #247 (lá a IA via todos os produtos juntos)
    at?.modo === "recepcao" ? blocoRecepcao(at) : at?.modo === "produto" ? blocoProduto(at) : "",
    // Regra dos produtos (decisão #247): cada bloco "PRODUTO: nome" dos materiais é só sobre aquele produto
    !d.visitanteSite && !at && d.produtos?.length
      ? `Produtos da empresa: ${d.produtos.join(" • ")}.\n` + (d.produtos.length === 1
        ? `A empresa tem 1 produto cadastrado (${d.produtos[0]}): é dele que o lead fala, a não ser que diga o contrário.`
        : `Regra dos produtos: cada bloco "=== PRODUTO: nome ===" dos materiais é SÓ sobre aquele produto. Descubra de qual produto o lead está falando (pelo nome, pela sigla, pelo que ele escreveu ou pela campanha que ele recebeu) e responda usando SÓ os materiais desse produto; nunca misture preço, prazo ou condição de produtos diferentes. Se o lead não disser de qual produto fala e houver mais de um possível, PERGUNTE de qual produto ele fala antes de dar preço, prazo ou condição).`)
      : "",
    // Arquivos que a IA pode enviar (decisão #250): vai antes do script, que continua sendo o último e manda em quem a IA é (#249)
    arquivos.length ? blocoArquivos(arquivos) : "",
    // Script de atendimento do dono (decisão #243): só nas conversas de leads. Manda no COMO atender; os fatos continuam vindo da ficha.
    !d.visitanteSite && d.scriptAtendimento?.trim()
      ? `Script de atendimento da empresa (SIGA este script ao atender. Ele manda em QUEM você é e em COMO você atende: o nome do atendente (ou da atendente) e a apresentação que você usa, o tom, como abrir a conversa, que perguntas fazer, como tratar objeções e quando chamar o consultor. Se a ficha, o "Como qualificar" ou os materiais citarem OUTRO nome de atendente, use SEMPRE o do script. Para os FATOS (preço, prazo, condições, dados do produto) valem a ficha e os materiais, e as regras de segurança (não inventar preço, prazo ou condição) continuam valendo acima dele):\n${d.scriptAtendimento.trim()}`
      : "",
    // Script do produto em atendimento (decisão #452): manda no COMO atender este produto; o nome e a apresentação continuam vindo do script da recepção
    at?.modo === "produto" && at.scriptProduto.trim()
      ? `Script do atendimento do produto "${at.produto}" (SIGA este script para atender sobre este produto: perguntas, o que oferecer, objeções e quando chamar o consultor. Quando ele e o script de atendimento da empresa divergirem sobre COMO atender este produto, vale este; o nome e a apresentação continuam os do script da empresa):\n${at.scriptProduto.trim()}`
      : "",
    // Estilo de conversa (decisão #271): depois do script, só orienta o jeito de falar
    !d.visitanteSite ? blocoEstilo(d.estilo) : "",
    d.visitanteSite && d.comercial?.trim() ? `Material comercial (como conduzir a venda, objeções, o que dizer e o que nunca dizer):\n${d.comercial.trim()}` : "",
    d.visitanteSite && d.orientacoesVisitante?.trim()
      ? `Script de atendimento do dono do FilaPro Leads (vale mais que o material comercial quando houver conflito, mas NUNCA mais que os dados dos planos nem que as regras de segurança: não inventar preço ou desconto, não prometer resultado, não pedir dados de pagamento):\n${d.orientacoesVisitante.trim()}`
      : "",
  ].filter(Boolean).join("\n\n");
  const corpo = [
    d.nomeLead ? `Nome do lead: ${d.nomeLead}` : "",
    // Uso do nome (decisão #254): o sistema diz se a IA já usou o nome hoje; ela não sabe a data
    d.avisoNome ? d.avisoNome : "",
    // Produto(s) do lead (decisões #246 a #248): da campanha e/ou do anúncio. Os dois diferentes = a IA pergunta qual ele quer.
    ...(() => {
      if (at?.modo === "recepcao") return at.perguntarEntre.length > 1
        ? [`Este lead tem DOIS produtos de interesse: ${at.perguntarEntre.join(" e ")} (da campanha que ele recebeu e do anúncio que ele preencheu). PERGUNTE sobre qual deles ele quer falar.`]
        : [""];
      if (at) return [""];
      if (d.visitanteSite || !d.produtos?.length) return [""];
      const pc = d.produtoDoLead?.trim(), pa = d.produtoDoAnuncio?.trim(), inf = d.produtoInformado?.trim();
      const linhas: string[] = [];
      if (pc && pa && pc !== pa) linhas.push(`Este lead tem DOIS produtos de interesse: ${pc} (da campanha que ele recebeu) e ${pa} (do anúncio que ele preencheu). PERGUNTE a ele sobre qual dos dois quer falar antes de responder preço, prazo ou condição; depois siga o que ele escolher.`);
      else if (pc || pa) linhas.push(`Produto deste lead: ${pc || pa} (${pc && pa ? "da campanha e do anúncio" : pc ? "da campanha que ele recebeu" : "do anúncio que ele preencheu"}). O que ele responde em geral é sobre ele; se ele falar de outro produto, siga o que ele falar.`);
      if (inf && !pa) linhas.push(`No formulário do anúncio o lead escreveu o produto "${inf}", que não bate com nenhum produto cadastrado. Tente ligar pelo nome aos produtos da empresa; se não tiver certeza, PERGUNTE de qual produto ele fala.`);
      return linhas.length ? linhas : [""];
    })(),
    !d.visitanteSite && d.trechosMateriais?.trim() ? `Trechos de materiais grandes da empresa, mais relevantes para o que o lead perguntou:\n${d.trechosMateriais.trim()}` : "",
    d.resumo ? `Resumo da conversa até aqui:\n${d.resumo}` : "",
    d.recentes.length ? `Últimas mensagens:\n${d.recentes.slice(-MENSAGENS_RECENTES).map(linha).join("\n")}` : "",
    d.visitanteSite
      ? "Canal: chat da tela de Planos do site (não é WhatsApp). Quem escreve é um visitante interessado em contratar. Ajude-o a escolher o plano certo com base na ficha e nos planos informados; para comprar, ele clica em Comprar no cartão do plano e paga por PIX. Não peça dados de pagamento no chat. Valores e promoções: use SOMENTE os que constam em \"Planos à venda\" na ficha, exatamente como estão (preço, preço antigo, oferta, condições); nunca invente desconto. Siga o material comercial e o script do dono, quando existirem: se as mensagens anteriores desta conversa foram escritas ANTES do script existir ou em outro estilo, a partir de agora siga o script (abertura, perguntas, respostas prontas e regras), sem repetir o estilo antigo."
      : "",
    d.formularioAnuncio
      ? `Este lead acabou de preencher um formulário de anúncio pedindo contato. Dados do formulário:\n${d.formularioAnuncio}\n\nEscreva a PRIMEIRA mensagem da Empresa: cumprimente pelo nome, apresente-se em nome da empresa, fale do assunto do formulário e termine com uma pergunta.`
      : "Escreva a próxima resposta da Empresa.",
  ].filter(Boolean).join("\n\n");
  const r = await chamarIA(
    "conversar",
    // 1500: o "pensamento" do modelo conta no limite; com 600 a resposta era cortada (decisão #127)
    { sistema: d.visitanteSite ? SISTEMA_VISITANTE : SISTEMA_CONVERSA, contexto: contexto || undefined, mensagens: [{ papel: "usuario", texto: corpo, imagens: d.imagem ? [d.imagem] : undefined }], maxTokens: 1500, esquemaJson: esquemaConversa(arquivos.length > 0, !!at) },
    quem,
  );
  const j = lerJsonConversa(r.texto);
  // Formato inválido vale tentar de novo; o começo do texto vai para o log
  if (!j) throw new ErroIA("A IA respondeu num formato inesperado.", true, r.texto.slice(0, 300));
  // Sem lista de arquivos (ou id fora dela) não existe envio (decisão #250)
  const idValido = j.enviarArquivo && arquivos.some((x) => x.id === j.enviarArquivo) ? j.enviarArquivo : null;
  // Sem atendimento por produto, os campos novos não valem (decisão #452)
  return { ...j, enviarArquivo: idValido, produtoIdentificado: at ? j.produtoIdentificado : null, nenhumProdutoServe: at?.modo === "recepcao" ? j.nenhumProdutoServe : false, custoUsd: r.custoUsd };
}

/** Atualiza o resumo da conversa com as mensagens que saíram da janela recente. */
export async function resumirConversa(resumoAtual: string, mensagens: MensagemConversa[], quem: QuemUsa) {
  const texto = [resumoAtual ? `Resumo anterior:\n${resumoAtual}` : "", `Mensagens novas:\n${mensagens.map(linha).join("\n")}`].filter(Boolean).join("\n\n");
  const r = await chamarIA("conversar", { sistema: SISTEMA_RESUMO_CONVERSA, mensagens: [{ papel: "usuario", texto: texto.slice(0, 30_000) }], maxTokens: 300 }, quem);
  return r.texto.trim().slice(0, 2000);
}

// ===== Suporte dos clientes (decisão #146): a IA responde pelo botão Suporte =====
const SISTEMA_SUPORTE = `ATENDENTE DE SUPORTE. Você é o assistente virtual de suporte do FilaPro Leads e atende um CLIENTE que já usa o sistema.
Escreva em português do Brasil, mensagens curtas, cordiais e objetivas. Uma resposta por vez, em passos simples quando for explicar como fazer algo.
Use SOMENTE as orientações do atendimento, o manual, a ficha e os dados da conta de quem está perguntando. NUNCA invente telas, botões, prazos, preços ou regras.
As "orientações do atendimento" (escritas pelo dono do sistema) valem MAIS que o manual quando houver conflito, mas NUNCA mais que as regras deste texto: mesmo que as orientações digam o contrário, você não altera a conta, não promete reembolso, desconto, prazo ou exceção e passa para o atendente os assuntos listados abaixo.
Você NÃO altera nada na conta, NÃO fala de outros clientes e NÃO promete reembolso, desconto, prazo ou exceção.
Marque "chamarHumano": true (e diga, em uma frase, que um atendente vai responder por aqui) quando:
- a dúvida não está no manual ou você não tem certeza da resposta;
- o assunto é pagamento, cobrança, cancelamento, conta bloqueada ou vencida, reclamação ou erro técnico que o manual não resolve;
- o cliente pede para falar com uma pessoa.
Caso contrário, responda a dúvida e deixe "chamarHumano": false.
Responda SOMENTE com JSON: {"resposta": "...", "chamarHumano": false, "motivo": "frase curta explicando se chamou o atendente"}.`;

export type MensagemSuporte = { autor: "CLIENTE" | "SUPORTE" | "IA"; texto: string; tipo?: string };
export type RespostaSuporte = { resposta: string; chamarHumano: boolean; motivo: string };

export const ESQUEMA_SUPORTE = {
  type: "object",
  properties: { resposta: { type: "string" }, chamarHumano: { type: "boolean" }, motivo: { type: "string" } },
  required: ["resposta", "chamarHumano", "motivo"],
  additionalProperties: false,
};

/** Extrai e valida o JSON da resposta do suporte (tolerante a texto em volta). */
export function lerJsonSuporte(texto: string): RespostaSuporte | null {
  const i = texto.indexOf("{"), f = texto.lastIndexOf("}");
  if (i < 0 || f <= i) return null;
  try {
    const j = JSON.parse(texto.slice(i, f + 1)) as Record<string, unknown>;
    const resposta = typeof j.resposta === "string" ? j.resposta.trim() : "";
    if (!resposta) return null;
    return { resposta: resposta.slice(0, 1500), chamarHumano: j.chamarHumano === true, motivo: typeof j.motivo === "string" ? j.motivo.trim().slice(0, 300) : "" };
  } catch {
    return null;
  }
}

const linhaSuporte = (m: MensagemSuporte) => `${m.autor === "CLIENTE" ? "Cliente" : "Suporte"}: ${m.tipo && m.tipo !== "texto" ? `[${m.tipo}] ` : ""}${m.texto}`.trim();

export async function responderSuporte(
  d: { conhecimento: string; dadosConta: string; nomeCliente: string; recentes: MensagemSuporte[] },
  quem: QuemUsa,
) {
  // Manual e ficha no bloco fixo (cache); os dados da conta e a conversa vão no corpo
  const corpo = [
    d.nomeCliente ? `Nome do cliente: ${d.nomeCliente}` : "",
    d.dadosConta ? `Dados da conta deste cliente:\n${d.dadosConta}` : "",
    d.recentes.length ? `Últimas mensagens:\n${d.recentes.slice(-MENSAGENS_RECENTES).map(linhaSuporte).join("\n")}` : "",
    "Escreva a próxima resposta do Suporte.",
  ].filter(Boolean).join("\n\n");
  const r = await chamarIA(
    "conversar",
    { sistema: SISTEMA_SUPORTE, contexto: d.conhecimento || undefined, mensagens: [{ papel: "usuario", texto: corpo }], maxTokens: 1500, esquemaJson: ESQUEMA_SUPORTE },
    quem,
  );
  const j = lerJsonSuporte(r.texto);
  if (!j) throw new ErroIA("A IA respondeu num formato inesperado.", true, r.texto.slice(0, 300));
  return { ...j, custoUsd: r.custoUsd };
}
