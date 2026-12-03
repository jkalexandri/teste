// IA simulada: respostas fixas, sem custo. Só para testes fora de produção.
import type { Conector, PedidoIA, RespostaIA } from "../tipos";

export const conectorSimulado: Conector = {
  async chamar(_cfg, p: PedidoIA): Promise<RespostaIA> {
    const ultimo = p.mensagens.at(-1)?.texto ?? "";
    // Para a geração de mensagens devolve o JSON esperado
    const texto = /atendente de SDR/.test(p.sistema)
      ? sdrSimulado(ultimo)
      : /ATENDENTE DE SUPORTE/.test(p.sistema)
      ? suporteSimulado(ultimo)
      : /ATENDENTE DE WHATSAPP|CONSULTOR COMERCIAL DO FILAPRO/.test(p.sistema)
      ? conversaSimulada(ultimo)
      : /RESUMO DA CONVERSA/.test(p.sistema)
        ? `Resumo simulado da conversa: ${ultimo.replace(/\s+/g, " ").slice(-200)}`
        : /MENSAGENS DE CAMPANHA/.test(p.sistema)
      ? JSON.stringify({
          ...(/SOMENTE VERSÕES/.test(p.sistema) ? {} : { principal: "{saudacao} {nome}, tudo bem? Vi que você pode se interessar pela nossa novidade. Posso te contar em 1 minuto?" }),
          versoes: versoesSimuladas(),
        })
      : /FICHA DA EMPRESA/.test(p.sistema)
        ? `Ficha simulada: ${ultimo.replace(/\s+/g, " ").slice(0, 300)}`
        : /RESUMO DO MATERIAL/.test(p.sistema)
          ? `Resumo simulado: ${p.mensagens.at(-1)?.imagens?.length ? "imagem com texto e produtos" : ultimo.replace(/\s+/g, " ").slice(0, 200)}`
          : `Resposta simulada para: ${ultimo.slice(0, 80)}`;
    return { texto, modelo: "simulado", uso: { entrada: Math.ceil((p.sistema.length + ultimo.length) / 4), saida: Math.ceil(texto.length / 4), cacheLeitura: 0, cacheEscrita: 0 } };
  },
};

/** 10 versões fixas e diferentes entre si (testes), nas estruturas Direto e Pergunta. */
function versoesSimuladas() {
  const textos: [string, string][] = [
    ["DIRETO", "Oi {nome}! Tenho uma novidade que pode te ajudar. Posso explicar rapidinho?"],
    ["PERGUNTA", "{nome}, você já conhece a nossa nova solução? Posso te mostrar em 1 minuto."],
    ["DIRETO", "{saudacao} {nome}! Separei uma informação útil para você. Quer saber mais?"],
    ["PERGUNTA", "Olá {nome}, tudo certo? Posso te mostrar uma oportunidade em poucos minutos?"],
    ["DIRETO", "{nome}, lançamos algo novo e lembrei de você. Posso te contar como funciona?"],
    ["PERGUNTA", "{saudacao}! {nome}, o que você acha de ver uma ideia que pode economizar o seu tempo?"],
    ["DIRETO", "Oi {nome}, tenho uma proposta curta para te apresentar. Posso mandar os detalhes?"],
    ["PERGUNTA", "{nome}, posso te fazer uma pergunta rápida sobre o que você procura hoje?"],
    ["DIRETO", "{saudacao} {nome}! Preparei uma condição especial para você. Quer conhecer?"],
    ["PERGUNTA", "Olá {nome}! Faz sentido conversarmos 2 minutos sobre isso?"],
  ];
  return textos.map(([estrutura, texto]) => ({ estrutura, texto }));
}

/** Conversa simulada (testes): reage à última fala do lead com regras fixas. */
function conversaSimulada(pedido: string) {
  const fala = (pedido.split("Últimas mensagens:")[1] ?? pedido).split("\n").filter((l) => l.startsWith("Lead:")).at(-1)?.toLowerCase() ?? "";
  const r = (resposta: string, temperatura: string, status: string, naoSei = false) => JSON.stringify({ resposta, temperatura, status, naoSei, motivo: "simulado" });
  if (/quanto custa|pre[cç]o/.test(fala)) return r("Vou confirmar essa informação e já te retorno, combinado?", "MORNO", "EM_CONVERSA", true);
  if (/quero comprar|agendar|fechar/.test(fala)) return r("Ótimo! Vamos agendar. Qual o melhor dia e horário para você?", "QUENTE", "QUALIFICADO");
  if (/caro|vou pensar|sem tempo/.test(fala)) return r("Entendo! Posso te mostrar uma opção que cabe melhor no seu momento?", "MORNO", "OBJECAO");
  if (/não tenho interesse|nao tenho interesse/.test(fala)) return r("Tudo bem, obrigado pela atenção!", "FRIO", "EM_CONVERSA");
  return r("Que bom falar com você! Me conta um pouco do que você procura?", "MORNO", "EM_CONVERSA");
}

/** Suporte simulado (testes): reage à última fala do cliente com regras fixas. */
function suporteSimulado(pedido: string) {
  const fala = (pedido.split("Últimas mensagens:")[1] ?? pedido).split("\n").filter((l) => l.startsWith("Cliente:")).at(-1)?.toLowerCase() ?? "";
  const r = (resposta: string, chamarHumano = false) => JSON.stringify({ resposta, chamarHumano, motivo: "simulado" });
  if (/nao sei responder|não sei responder|aleatoria|aleatória/.test(fala)) return r("Vou chamar um atendente para te ajudar com isso.", true);
  if (/conectar|whatsapp|qr/.test(fala)) return r("Para conectar: abra WhatsApp no menu e leia o QR Code com o celular.");
  return r("Claro! Me conta um pouco mais sobre a sua dúvida?");
}

/** SDR simulado (testes): script de 3 passos; avança um passo a cada resposta do cliente e apresenta uma opção por vez. */
function sdrSimulado(pedido: string) {
  const atual = Number(/Passo atual: (\d+)/.exec(pedido)?.[1] ?? 0);
  const opcao = Number(/Opção atual: (\d+)/.exec(pedido)?.[1] ?? 0);
  const cliente = /Escreva a próxima resposta do atendente/.test(pedido);
  const passo = atual === 0 ? 1 : cliente ? Math.min(3, atual + 1) : atual;
  const textos = ["Oi! Tudo bem? Vi que você se interessou antes. Ainda procura um imóvel?", "Entendi! Qual região você prefere?", "Tenho uma opção que combina. Posso te contar?"];
  return JSON.stringify({
    resposta: textos[passo - 1], passoAtual: passo, totalPassos: 3, opcaoAtual: passo === 3 ? Math.max(1, opcao) : opcao,
    ultimaPergunta: textos[passo - 1], status: /Última resposta do cliente: .*(sem interesse|não quero)/i.test(pedido) ? "SEM_INTERESSE" : "EM_CONVERSA",
  });
}
