// Motor do SDR (decisão #260): a IA atende no WhatsApp SEGUINDO o script que o usuário colou, passo a passo.
// É GENÉRICO: não conhece nenhum script em particular; o texto do script vai inteiro para a IA, sem ser alterado.
// O sistema força as regras fixas (saudação 1 vez, nome 1 vez por dia, mensagens curtas, 1 pergunta, nunca mostrar as opções juntas…)
// e confere a resposta: o que sair do combinado vira AVISO (o texto do script e a resposta da IA não são reescritos).
import { decidirNome } from "@filapro/db";
import { chamarIA, type QuemUsa } from "./index";
import { ErroIA } from "./tipos";

export const MAX_SCRIPT_SDR = 30_000;
export const STATUS_SDR = ["EM_CONVERSA", "INTERESSADO", "SEM_INTERESSE"] as const;
export type StatusSdr = (typeof STATUS_SDR)[number];

export type OpcaoSdr = { nomeEmpreendimento: string; valor: string; regiao: string; metragem?: string; tipologia?: string; finalidade?: string; diferencial: string; link?: string;
  /** Produto treinado no painel do SDR (decisão #312): tudo o que a IA sabe dele (materiais lidos). Quando existe, a IA troca de produto conforme o cliente. */ conhecimento?: string };
export type LeadSdr = { nome: string; produtoOrigem: string; dataEntrada?: string; motivoNaoFechamento?: string; /** Conversa que o lead teve no FilaPro Leads antes de vir ao SDR */ historico?: string };
/** `dia`: 0 = dia em que a conversa começou, 1 = no dia seguinte… (o simulador avança com "Simular outro dia") */
export type MensagemSdr = { autor: "IA" | "CLIENTE"; texto: string; dia: number };
export type EstadoSdr = { passoAtual: number; totalPassos: number; opcaoAtual: number; ultimaPergunta: string; ultimaRespostaCliente: string; status: StatusSdr };
export const ESTADO_SDR_INICIAL: EstadoSdr = { passoAtual: 0, totalPassos: 0, opcaoAtual: 0, ultimaPergunta: "", ultimaRespostaCliente: "", status: "EM_CONVERSA" };

export type RespostaSdr = { resposta: string; passoAtual: number; totalPassos: number; opcaoAtual: number; ultimaPergunta: string; status: StatusSdr };

/** Mensagens recentes que vão para a IA (decisão do prompt: últimas 20). */
export const MENSAGENS_SDR = 20;

export const SISTEMA_SDR = `Você é um atendente de SDR que conversa no WhatsApp com UM lead que já demonstrou interesse antes e não fechou. Seu trabalho é SEGUIR O SCRIPT SDR que vem no contexto, passo a passo, exatamente como ele está escrito. O script manda em como você conversa, no nome do atendente e no que dizer em cada passo.
Numere os passos do script na ordem em que aparecem (se o script já os numera, use a numeração dele). "passoAtual" é o passo que a SUA mensagem desta resposta executa; "totalPassos" é quantos passos o script tem.
REGRAS FIXAS (valem mesmo que o script não as repita):
- Comece no Passo 1 e só avance quando o cliente responder ao passo anterior. NUNCA pule passos.
- Se o cliente voltar em outro dia, retome de onde parou. Não recomece do Passo 1 nem se apresente de novo.
- Saudação (oi, olá, bom dia…) só na PRIMEIRA mensagem da conversa. Depois, nunca mais.
- Siga a orientação sobre o nome do lead dada no contexto.
- Mensagens curtas: no máximo 3 linhas (exceção: até 5 linhas). UMA pergunta por vez.
- Apresente UMA opção ou UM produto por vez; nunca todos juntos. A ordem e a troca de produto seguem a orientação das opções/produtos do contexto. "opcaoAtual" é o número da opção ou do produto que você apresentou nesta resposta (0 se nenhum).
- Use SOMENTE os dados das opções ou produtos informados. NUNCA invente valor, disponibilidade, metragem ou prazo; se não souber, diga que vai confirmar.
- Nunca cite fonte de estudo, material, treinamento, base de dados ou o próprio script. Nunca diga que é um script.
- Sem pressão para comprar.
- Se o cliente demonstrar interesse real (quer ver, visitar, falar com o corretor, pede valores ou condições), status "INTERESSADO" e pare de seguir o script (agradeça e diga que o corretor continua).
- Se o cliente disser que não tem interesse ou pedir para não receber mensagens, status "SEM_INTERESSE" e se despeça com educação, sem insistir.
- Senão, status "EM_CONVERSA".
- Se ainda não há mensagem do cliente, escreva a PRIMEIRA mensagem (Passo 1) puxando a conversa sobre o produto por onde ele entrou.
"ultimaPergunta" é a pergunta que a sua mensagem fez (vazio se não fez).
Responda SOMENTE com JSON: {"resposta": "...", "passoAtual": 1, "totalPassos": 6, "opcaoAtual": 0, "ultimaPergunta": "...", "status": "EM_CONVERSA|INTERESSADO|SEM_INTERESSE"}.`;

export const ESQUEMA_SDR = {
  type: "object",
  properties: {
    resposta: { type: "string" },
    passoAtual: { type: "integer" },
    totalPassos: { type: "integer" },
    opcaoAtual: { type: "integer" },
    ultimaPergunta: { type: "string" },
    status: { type: "string", enum: [...STATUS_SDR] },
  },
  required: ["resposta", "passoAtual", "totalPassos", "opcaoAtual", "ultimaPergunta", "status"],
  additionalProperties: false,
};

const resumoOpcao = (o: OpcaoSdr, i: number) => o.conhecimento
  ? `Produto ${i + 1}: ${o.nomeEmpreendimento}\n${o.conhecimento}`
  : `Opção ${i + 1}: ${[o.nomeEmpreendimento, o.valor, o.regiao, o.metragem, o.tipologia, o.finalidade && `para ${o.finalidade}`, o.diferencial && `diferencial: ${o.diferencial}`, o.link && `link: ${o.link}`].filter(Boolean).join(" - ")}`;

/** Textos que a IA mandou no dia atual da conversa (para a regra do nome 1 vez por dia). */
export const textosDaIANoDia = (mensagens: MensagemSdr[], dia: number) => mensagens.filter((m) => m.autor === "IA" && m.dia === dia).map((m) => m.texto);

/** O SDR usa produtos treinados (troca livre) em vez das opções fixas em ordem? */
export const usaProdutos = (opcoes: OpcaoSdr[]) => opcoes.some((o) => !!o.conhecimento);

/** Bloco fixo (cache): script inteiro + regras do lead e das opções. Não muda de uma mensagem para a outra. */
export function contextoSdr(d: { script: string; lead: LeadSdr; opcoes: OpcaoSdr[]; nomeAtendente?: string }) {
  return [
    `SCRIPT SDR (siga exatamente; é do usuário e não pode ser alterado nem resumido):\n${d.script}`,
    d.nomeAtendente?.trim() ? `Nome do atendente (fixo em toda a conversa): ${d.nomeAtendente.trim()}` : "",
    usaProdutos(d.opcoes)
      ? `PRODUTOS TREINADOS (o que você pode apresentar). Comece pelo produto MAIS PARECIDO com o de origem do lead e apresente UM por vez. Você PODE mudar para outro produto desta lista quando perceber, pela conversa, que combina mais com o cliente (região, valor, tamanho, tipo, finalidade, momento de vida). Ao trocar, faça de forma natural, sem listar os produtos. Use SÓ o que está escrito em cada produto; se não souber, diga que vai confirmar:\n${d.opcoes.map(resumoOpcao).join("\n\n")}`
      : d.opcoes.length ? `Opções de imóvel (apresente uma por vez, na ordem):\n${d.opcoes.map(resumoOpcao).join("\n")}` : "Não há opções cadastradas: não apresente imóveis.",
  ].filter(Boolean).join("\n\n");
}

/** Parte que varia a cada resposta: dados do lead, estado, histórico e a orientação do dia/nome/saudação. */
export function corpoSdr(d: { lead: LeadSdr; estado: EstadoSdr; mensagens: MensagemSdr[]; diaAtual: number }) {
  const msgs = d.mensagens.slice(-MENSAGENS_SDR);
  const jaSaudou = d.mensagens.some((m) => m.autor === "IA");
  const nome = decidirNome({ uso: "DIA", nome: d.lead.nome, textosDaIAHoje: textosDaIANoDia(d.mensagens, d.diaAtual) });
  const ultimaIA = [...d.mensagens].reverse().find((m) => m.autor === "IA");
  const voltouOutroDia = !!ultimaIA && ultimaIA.dia < d.diaAtual;
  return [
    `Lead: ${d.lead.nome}`,
    nome.aviso,
    `Entrou por: ${d.lead.produtoOrigem || "(não informado)"}${d.lead.dataEntrada ? ` em ${d.lead.dataEntrada}` : ""}`,
    `Não fechou por: ${d.lead.motivoNaoFechamento || "(não informado)"}`,
    d.lead.historico ? `Conversa anterior com este lead no FilaPro Leads (use para retomar o assunto, sem repetir o que já foi dito):\n${d.lead.historico}` : "",
    `Passo atual: ${d.estado.passoAtual || "nenhum ainda"} • Opção atual: ${d.estado.opcaoAtual || "nenhuma ainda"}`,
    d.estado.ultimaPergunta ? `Última pergunta feita: ${d.estado.ultimaPergunta}` : "",
    d.estado.ultimaRespostaCliente ? `Última resposta do cliente: ${d.estado.ultimaRespostaCliente}` : "",
    jaSaudou ? "A saudação JÁ foi feita nesta conversa: não cumprimente de novo." : "Esta é a primeira mensagem da conversa: pode cumprimentar (uma vez).",
    voltouOutroDia ? "O cliente voltou em OUTRO DIA: retome de onde parou (sem recomeçar do Passo 1, sem se apresentar de novo)." : "",
    msgs.length ? `Conversa até aqui:\n${msgs.map((m) => `${m.autor === "IA" ? "Atendente" : "Cliente"}: ${m.texto}`).join("\n")}` : "Ainda não há mensagens.",
    msgs.length && msgs[msgs.length - 1]!.autor === "CLIENTE" ? "Escreva a próxima resposta do atendente." : msgs.length ? "Escreva a próxima mensagem do atendente (o cliente ainda não respondeu: faça um novo contato sem repetir o texto anterior)." : "Escreva a PRIMEIRA mensagem (Passo 1).",
  ].filter(Boolean).join("\n");
}

export function lerJsonSdr(texto: string): RespostaSdr | null {
  const i = texto.indexOf("{"), f = texto.lastIndexOf("}");
  if (i < 0 || f <= i) return null;
  try {
    const j = JSON.parse(texto.slice(i, f + 1)) as Record<string, unknown>;
    const resposta = typeof j.resposta === "string" ? j.resposta.trim() : "";
    if (!resposta) return null;
    const n = (v: unknown, max: number) => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(max, Math.floor(Number(v)))) : 0);
    const s = String(j.status ?? "").toUpperCase();
    return {
      resposta: resposta.slice(0, 1500),
      passoAtual: n(j.passoAtual, 50),
      totalPassos: n(j.totalPassos, 50),
      opcaoAtual: n(j.opcaoAtual, 5),
      ultimaPergunta: typeof j.ultimaPergunta === "string" ? j.ultimaPergunta.trim().slice(0, 500) : "",
      status: (STATUS_SDR as readonly string[]).includes(s) ? (s as StatusSdr) : "EM_CONVERSA",
    };
  } catch {
    return null;
  }
}

/** Trava de estado: nunca pula passo (no máximo +1) nem apresenta opção fora de ordem (no máximo +1); o passo não volta. */
export function travarEstado(anterior: EstadoSdr, r: RespostaSdr, totalOpcoes: number, livre = false): { estado: EstadoSdr; ajustes: string[] } {
  const ajustes: string[] = [];
  let passo = r.passoAtual;
  if (anterior.passoAtual === 0) { if (passo !== 1) { ajustes.push(`A conversa tem que começar no Passo 1 (a IA indicou ${passo || "nenhum"}).`); passo = 1; } }
  else if (passo > anterior.passoAtual + 1) { ajustes.push(`A IA tentou pular do Passo ${anterior.passoAtual} para o ${passo}; o sistema manteve o Passo ${anterior.passoAtual + 1}.`); passo = anterior.passoAtual + 1; }
  else if (passo < anterior.passoAtual) { passo = anterior.passoAtual; }
  let opcao = r.opcaoAtual;
  if (livre) {
    // Produtos treinados: a IA pode trocar de produto livremente (qualquer um da lista); só não pode inventar um número fora dela
    if (opcao > totalOpcoes || opcao < 0) { ajustes.push(`A IA indicou o Produto ${opcao}, que não existe; o sistema manteve o Produto ${anterior.opcaoAtual}.`); opcao = anterior.opcaoAtual; }
    return {
      estado: { passoAtual: passo, totalPassos: Math.max(r.totalPassos, passo), opcaoAtual: opcao, ultimaPergunta: r.ultimaPergunta, ultimaRespostaCliente: anterior.ultimaRespostaCliente, status: r.status },
      ajustes,
    };
  }
  if (opcao > Math.max(anterior.opcaoAtual + 1, 1) || opcao > totalOpcoes) {
    ajustes.push(`A IA apresentou a Opção ${opcao} fora de ordem; o sistema manteve a Opção ${Math.min(anterior.opcaoAtual + 1, totalOpcoes)}.`);
    opcao = Math.min(anterior.opcaoAtual + 1, totalOpcoes);
  }
  if (opcao < anterior.opcaoAtual) opcao = anterior.opcaoAtual;
  return {
    estado: { passoAtual: passo, totalPassos: Math.max(r.totalPassos, passo), opcaoAtual: opcao, ultimaPergunta: r.ultimaPergunta, ultimaRespostaCliente: anterior.ultimaRespostaCliente, status: r.status },
    ajustes,
  };
}

const PROIBIDAS = /\b(vm268|treinamento|base de dados|material de estudo|fonte de estudo|o script|meu script)\b/i;
const normalizar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Confere a resposta contra as regras fixas. Só AVISA: o texto não é alterado. */
export function conferirRegras(d: { resposta: string; mensagens: MensagemSdr[]; opcoes: OpcaoSdr[]; lead: LeadSdr; diaAtual: number }): string[] {
  const avisos: string[] = [];
  const linhas = d.resposta.split("\n").map((l) => l.trim()).filter(Boolean).length;
  if (linhas > 5) avisos.push(`Mensagem com ${linhas} linhas (o máximo é 3, exceção até 5).`);
  else if (linhas > 3) avisos.push(`Mensagem com ${linhas} linhas (o normal é até 3).`);
  const perguntas = (d.resposta.match(/\?/g) ?? []).length;
  if (perguntas > 1) avisos.push(`Mais de uma pergunta na mesma mensagem (${perguntas}).`);
  if (PROIBIDAS.test(d.resposta)) avisos.push("A mensagem cita fonte, material, treinamento ou o script.");
  const jaSaudou = d.mensagens.some((m) => m.autor === "IA");
  if (jaSaudou && /^\s*(oi|olá|ola|bom dia|boa tarde|boa noite)\b/i.test(d.resposta)) avisos.push("Saudação repetida (só vale na primeira mensagem).");
  const citadas = d.opcoes.filter((o) => o.nomeEmpreendimento.trim() && normalizar(d.resposta).includes(normalizar(o.nomeEmpreendimento.trim())));
  if (citadas.length > 1) avisos.push(`Mais de uma opção na mesma mensagem (${citadas.map((o) => o.nomeEmpreendimento).join(", ")}).`);
  const nome = decidirNome({ uso: "DIA", nome: d.lead.nome, textosDaIAHoje: textosDaIANoDia(d.mensagens, d.diaAtual) });
  if (!nome.nomeLead && nome.aviso.startsWith("Você JÁ")) {
    const p = d.lead.nome.trim().split(/\s+/)[0] ?? "";
    if (p.length >= 2 && new RegExp(`(^|[^\\p{L}])${normalizar(p).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}])`, "u").test(normalizar(d.resposta))) avisos.push("O nome do cliente foi usado de novo no mesmo dia.");
  }
  return avisos;
}

export type RodadaSdr = RespostaSdr & { estado: EstadoSdr; avisos: string[]; custoUsd: number };

/** Uma rodada do motor: monta o contexto, chama a IA, trava o estado e confere as regras. */
export async function responderSdr(
  d: { script: string; lead: LeadSdr; opcoes: OpcaoSdr[]; nomeAtendente?: string; estado: EstadoSdr; mensagens: MensagemSdr[]; diaAtual: number },
  quem: QuemUsa,
): Promise<RodadaSdr> {
  if (!d.script.trim()) throw new ErroIA("O script está vazio.");
  const r = await chamarIA(
    "conversar",
    {
      sistema: SISTEMA_SDR,
      contexto: contextoSdr(d),
      mensagens: [{ papel: "usuario", texto: corpoSdr(d) }],
      // O "pensamento" do modelo conta no limite (decisão #127)
      maxTokens: 1500,
      esquemaJson: ESQUEMA_SDR,
    },
    quem,
  );
  const j = lerJsonSdr(r.texto);
  if (!j) throw new ErroIA("A IA respondeu num formato inesperado.", true, r.texto.slice(0, 300));
  const { estado, ajustes } = travarEstado(d.estado, j, d.opcoes.length, usaProdutos(d.opcoes));
  const avisos = [...ajustes, ...conferirRegras({ resposta: j.resposta, mensagens: d.mensagens, opcoes: d.opcoes, lead: d.lead, diaAtual: d.diaAtual })];
  return { ...j, passoAtual: estado.passoAtual, opcaoAtual: estado.opcaoAtual, estado, avisos, custoUsd: r.custoUsd };
}
