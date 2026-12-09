// Regras de envio compartilhadas entre o site e o serviço 24/7 (etapa 8 — decisões #64 a #68).
// Funções puras (sem banco), para as telas e a fila usarem exatamente a mesma regra.

export type Modo = "CONSERVADOR" | "EQUILIBRADO" | "RAPIDO";

/** Parâmetros de cada modo do Antibloqueio (prévia + decisão #64). */
export const MODOS: Record<Modo, {
  rotulo: string; escudo: string; fundo: string; cor: string;
  segMin: number; segMax: number; bloco: number; esperaMin: number; porDia: number; porHora: number;
}> = {
  CONSERVADOR: { rotulo: "Conservador", escudo: "verde", fundo: "#dff6e9", cor: "#087a44", segMin: 30, segMax: 60, bloco: 50, esperaMin: 10, porDia: 200, porHora: 40 },
  EQUILIBRADO: { rotulo: "Equilibrado", escudo: "amarelo", fundo: "#fef3c7", cor: "#92400e", segMin: 20, segMax: 40, bloco: 80, esperaMin: 7, porDia: 350, porHora: 60 },
  RAPIDO: { rotulo: "Rápido", escudo: "vermelho", fundo: "#ffeef0", cor: "#9e1d2f", segMin: 10, segMax: 25, bloco: 120, esperaMin: 5, porDia: 500, porHora: 90 },
};

/** Aquecimento de número novo (decisão #64): máximo por dia conforme a idade da conexão. */
export function limiteAquecimento(diasConectado: number): number | null {
  if (diasConectado < 3) return 20;
  if (diasConectado < 7) return 50;
  if (diasConectado < 14) return 100;
  return null; // depois disso vale o limite do modo
}

/** Texto de descadastro padrão (decisão #66). */
export const TEXTO_DESCADASTRO_PADRAO = "Se não quiser mais receber nossas mensagens, responda *SAIR*.";
/**
 * 3 frases de cancelamento (Camada 14, decisão #229). Todas terminam pedindo a palavra *SAIR*, que o sistema reconhece.
 * A primeira é a frase padrão de sempre. Só são sorteadas quando o usuário NÃO escreveu o próprio texto.
 */
export const FRASES_DESCADASTRO = [
  TEXTO_DESCADASTRO_PADRAO,
  "Para não receber mais, responda *SAIR*.",
  "Se preferir não receber mais, é só responder *SAIR*.",
];
/** Palavras que marcam o lead como "Pediu para sair" (decisões #57 e #229: REMOVER entrou na #229). */
export const PALAVRAS_SAIR = ["SAIR", "PARAR", "STOP", "CANCELAR", "REMOVER"];

/**
 * Frases claras de quem quer parar de receber (Módulo 5, A1/A2). Vale só em mensagem curta (até 10 palavras), para não pegar
 * "não quero agora, me chama amanhã" nem "não quero mais esse modelo, quero o outro". Comparação sem acento e sem diferenciar maiúsculas.
 * "Não tenho interesse" e "não quero" soltos NÃO entram: são recusas que a IA trata como objeção, não pedido de saída.
 */
const FRASES_SAIR = /(nao\s+quero\s+(mais|receber)|nao\s+(me\s+)?(envie|mande|chame|procure|escreva)\s+mais|(pare|para)\s+de\s+(me\s+)?(mandar|enviar|chamar|escrever|ligar)|(me\s+)?(tire|tira|remova|remove|exclua|exclui)\s+(me\s+)?(da|dessa|desta)\s+(lista|base)|sair\s+da\s+lista|descadastr|cancelar\s+(minha\s+)?(inscricao|assinatura|recebimento)|nao\s+quero\s+ser\s+(contatado|contactado|incomodado))/;
const MAX_PALAVRAS_FRASE_SAIR = 10;

/** O lead pediu para sair? A palavra solta (SAIR, PARAR, STOP, CANCELAR, REMOVER) ou uma frase clara e curta. */
export function ehPedidoDeSair(texto: string): boolean {
  const palavra = texto.trim().toUpperCase().replace(/[^A-ZÇÃÕÁÉÍÓÚ]/g, "");
  if (PALAVRAS_SAIR.includes(palavra)) return true;
  const limpo = texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();
  if (!limpo || limpo.split(" ").length > MAX_PALAVRAS_FRASE_SAIR) return false;
  return FRASES_SAIR.test(limpo);
}

/** Máximo de mensagens sem resposta por lead em 30 dias (decisão #64). */
export const MAX_SEM_RESPOSTA_30D = 2;

/** "08:30" ↔ 510 minutos */
export const horaParaMin = (h: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(h.trim());
  if (!m) return NaN;
  const v = Number(m[1]) * 60 + Number(m[2]);
  return Number(m[1]) < 24 && Number(m[2]) < 60 ? v : NaN;
};
export const minParaHora = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Domingo de Páscoa (algoritmo de Meeus) → Sexta-feira Santa = Páscoa − 2 dias. */
export function sextaSanta(ano: number) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  const pascoa = new Date(Date.UTC(ano, mes - 1, dia));
  pascoa.setUTCDate(pascoa.getUTCDate() - 2);
  return pascoa.toISOString().slice(0, 10);
}

/** Data/hora "de parede" em São Paulo (fuso padrão — especificação). */
export function agoraSP(d = new Date()) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hour12: false }).formatToParts(d);
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  const dias: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return { data: `${v("year")}-${v("month")}-${v("day")}`, minutos: (Number(v("hour")) % 24) * 60 + Number(v("minute")), diaSemana: dias[v("weekday")] ?? 0 };
}

export function ehFeriado(dataISO: string, feriados: string[]) {
  const mmdd = dataISO.slice(5);
  return feriados.some((f) => f === dataISO || f === mmdd || (f === "SEXTA-SANTA" && sextaSanta(Number(dataISO.slice(0, 4))) === dataISO));
}

/** Pausa de almoço opcional da Camada 9 (decisão #241): das 12h às 13h, horário de Brasília. */
export const PAUSA_ALMOCO = { inicio: 720, fim: 780 };
/** Início da janela varia de 0 a 30 minutos a cada dia (Camada 9, decisão #241), só quando a janela tem 2 horas ou mais */
export const DESLOCAMENTO_MAX_MIN = 30;

/** Deslocamento do início da janela naquele dia (0 a 30 min): o mesmo para todos no dia e diferente de um dia para o outro. */
export function deslocamentoInicioDia(data: string) {
  let h = 0;
  for (const ch of data) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  return h % (DESLOCAMENTO_MAX_MIN + 1);
}

/** Pode enviar agora? Segunda a sábado, fora de feriado, dentro da janela da conta e da faixa global (decisão #65).
 *  `opcoes.inicioVariavel`: o início da janela anda de 0 a 30 min por dia; `opcoes.pausaAlmoco`: sem envio das 12h às 13h (Camada 9, #241). */
export function dentroDaJanela(janela: { inicio: number; fim: number }, global: { horaMinima: number; horaMaxima: number; feriados: string[] }, quando = new Date(), opcoes: { inicioVariavel?: boolean; pausaAlmoco?: boolean } = {}) {
  const a = agoraSP(quando);
  if (a.diaSemana === 0) return { pode: false, motivo: "domingo" };
  if (ehFeriado(a.data, global.feriados)) return { pode: false, motivo: "feriado" };
  const fim = Math.min(janela.fim, global.horaMaxima);
  let inicio = Math.max(janela.inicio, global.horaMinima);
  if (opcoes.inicioVariavel && fim - inicio >= 120) inicio += deslocamentoInicioDia(a.data);
  if (a.minutos < inicio || a.minutos >= fim) return { pode: false, motivo: "fora do horário" };
  if (opcoes.pausaAlmoco && a.minutos >= PAUSA_ALMOCO.inicio && a.minutos < PAUSA_ALMOCO.fim) return { pode: false, motivo: "pausa de almoço" };
  return { pode: true, motivo: "" };
}

/** Camada 3 (decisão #241): pausa longa a cada 100 envios de um número, de 15 a 30 minutos */
export const PAUSA_LONGA = { cada: 100, minMin: 15, maxMin: 30 };
/** O próximo intervalo nunca é igual ao anterior: se cair a menos de 2 s dele, anda 2 s para o outro lado, sempre dentro da faixa do modo */
export function proximoIntervaloMs(modo: Modo, sorteio: number, anteriorMs: number | null) {
  const { segMin, segMax } = MODOS[modo];
  const s = Number.isFinite(sorteio) ? Math.min(1, Math.max(0, sorteio)) : 0;
  let ms = Math.round((segMin + s * (segMax - segMin)) * 1000);
  if (anteriorMs !== null && Math.abs(ms - anteriorMs) < 2000) {
    ms = ms + 2000 <= segMax * 1000 ? ms + 2000 : ms - 2000;
  }
  return Math.min(segMax * 1000, Math.max(segMin * 1000, ms));
}

/** Saudação variada (decisão #64): {saudacao} vira "Oi", "Olá" ou "Bom dia/Boa tarde/Boa noite". */
export function saudacao(sorteio: number, minutosDoDia: number) {
  const periodo = minutosDoDia < 720 ? "Bom dia" : minutosDoDia < 1080 ? "Boa tarde" : "Boa noite";
  return ["Oi", "Olá", periodo][Math.abs(Math.floor(sorteio)) % 3]!;
}

/** Transforma um sorteio (0 a 1) em posição de uma lista, sem sair dos limites (aceita 1 e valores estranhos). */
function posicao(sorteio: number | undefined, tamanho: number) {
  const s = Number.isFinite(sorteio) ? (sorteio as number) : 0;
  return Math.min(tamanho - 1, Math.max(0, Math.floor(s * tamanho)));
}

/** Quantos modelos de carimbo de data e hora existem (Camada 13, decisão #229). */
export const MODELOS_CARIMBO = 3;
/** Carimbo de data e hora no fim da mensagem, sempre no horário de Brasília. O modelo muda o jeito de escrever, para cada mensagem não ter o mesmo final. */
export function carimboDataHora(quando: Date, modelo: number) {
  const p = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", weekday: "long", hour12: false }).formatToParts(quando);
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  const dia = `${v("day")}/${v("month")}`, ano = `${dia}/${v("year")}`, hora = `${v("hour") === "24" ? "00" : v("hour")}:${v("minute")}`;
  const semana = v("weekday").charAt(0).toUpperCase() + v("weekday").slice(1);
  const m = ((modelo % MODELOS_CARIMBO) + MODELOS_CARIMBO) % MODELOS_CARIMBO;
  return m === 0 ? `Enviado em ${ano} às ${hora}` : m === 1 ? `${semana}, ${dia} às ${hora}` : `${ano}, ${hora}`;
}

/**
 * Monta o texto final de um lead: {nome}, {saudacao}, data/hora e descadastro.
 * Camadas 13 e 14 (decisão #229): linha em branco antes do carimbo e antes do cancelamento; o carimbo e a frase de cancelamento
 * variam por sorteio (0 a 1). Sem sorteio, vale o primeiro modelo (a prévia da tela passa o sorteio para mostrar os outros).
 */
export function montarMensagem(
  texto: string,
  opcoes: { nome: string; /** Origem do lead de anúncio já em texto (ver `rotuloOrigem`); vazio = o trecho {origem} some (Camada 7, decisão #239) */ origem?: string; saudacao: string; descadastro: boolean; textoDescadastro: string; incluirDataHora: boolean; quando?: Date; sorteioCarimbo?: number; sorteioDescadastro?: number },
) {
  const primeiroNome = opcoes.nome.replace(/\s*-\s*Tel\s*\d+\s*$/i, "").trim().split(/\s+/)[0] ?? "";
  let t = texto
    .replace(/\{saudacao\}/gi, opcoes.saudacao)
    // Sem nome: "Olá {nome}, tudo bem?" vira "Olá, tudo bem?"
    .replace(/\s*\{nome\}/gi, (m) => (primeiroNome ? m.replace(/\{nome\}/i, primeiroNome) : ""))
    // Lead que não veio de anúncio: o trecho {origem} (com o espaço antes) some, nunca aparece "{origem}" para o lead
    .replace(/\s*\{origem\}/gi, (m) => (opcoes.origem?.trim() ? m.replace(/\{origem\}/i, opcoes.origem.trim()) : ""))
    .trim();
  if (opcoes.incluirDataHora) {
    t += `\n\n${carimboDataHora(opcoes.quando ?? new Date(), posicao(opcoes.sorteioCarimbo, MODELOS_CARIMBO))}`;
  }
  if (opcoes.descadastro) {
    // Texto escrito pelo usuário vale sempre (sem sorteio); senão, uma das 3 frases padrão
    const frase = opcoes.textoDescadastro.trim() || FRASES_DESCADASTRO[posicao(opcoes.sorteioDescadastro, FRASES_DESCADASTRO.length)]!;
    t += `\n\n_${frase.replace(/^_|_$/g, "")}_`;
  }
  return t;
}

/** Origem do lead de anúncio em texto para a mensagem (decisão #239). Origem desconhecida ("outro") não vira texto: o trecho some. */
export function rotuloOrigem(origem: string | null | undefined) {
  const o = (origem ?? "").toLowerCase();
  return o === "facebook" ? "Facebook" : o === "google" ? "Google" : "";
}

/** Tem link? (aviso de link na 1ª mensagem — decisão #64) */
export const temLink = (t: string) => /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|com\.br|net|br|io|me|ly|app)\b)/i.test(t);

/** Tipos e tamanhos de anexo aceitos (decisões #67 e #68). */
export const ANEXOS: { tipos: string[]; rotulo: string; maxMB: number }[] = [
  { tipos: ["image/jpeg", "image/png"], rotulo: "Imagem (JPG/PNG)", maxMB: 5 },
  { tipos: ["application/pdf"], rotulo: "PDF", maxMB: 15 },
  { tipos: ["video/mp4", "video/3gpp", "video/quicktime"], rotulo: "Vídeo (MP4)", maxMB: 16 },
  { tipos: ["audio/mpeg", "audio/ogg", "audio/mp4", "audio/aac", "audio/x-m4a", "audio/wav"], rotulo: "Áudio (MP3/OGG/M4A)", maxMB: 16 },
];
export function regraAnexo(tipo: string) {
  return ANEXOS.find((a) => a.tipos.includes(tipo)) ?? null;
}
