"use client";

// Lista das 14 camadas de proteção e resumo final (antibloqueio em camadas — decisões #228 e #234).
// Cada camada tem o seu painel tracejado (PaineisCamadas.tsx), como na prévia aprovada.
// Regra de honestidade: só aparece como "ativa" a camada que o sistema realmente aplica (hoje as 14 são reais; o estado "breve" fica para camadas futuras). Camadas que ainda serão feitas ficam
// "Em breve" (desabilitadas e fora da contagem); camadas do sistema que não podem ser desligadas ficam "Sempre ativa".
import { useState, type ReactNode } from "react";
import { useFecharFora } from "@/components/app/useFecharFora";
import { ShieldCheck } from "@/components/icons";

type Campo = "variarVersoes" | "variarEstrutura" | "variarMidia" | "randomizar" | "eliminarDuplicados" | "incluirDataHora" | "descadastro";
type Estado = "chave" | "sempre" | "auto" | "breve";
type Camada = { n: number; nome: string; impacto: "alto" | "medio"; estado: Estado; campo?: Campo; etapa?: string; dica: string };

export const CAMADAS: Camada[] = [
  { n: 1, nome: "Variação Semântica", impacto: "alto", estado: "chave", campo: "variarVersoes",
    dica: "A IA reescreve a sua mensagem inteira de 10 jeitos diferentes por geração (até 30 versões, no máximo 3 gerações por campanha), com o mesmo sentido (não troca só “Olá” por “Oi”). Cada lead recebe um texto diferente, para o WhatsApp não identificar como mensagem em massa. Mínimo de 8 versões para 500 leads." },
  { n: 2, nome: "Variação de Estrutura", impacto: "alto", estado: "chave", campo: "variarEstrutura",
    dica: "Sorteia o formato de cada mensagem: Direto, Pergunta, Prova social ou Quebrado em 2 mensagens (a mesma mensagem em duas partes, com uma espera de 4 a 8 segundos no meio). Nunca manda 2 leads seguidos com a mesma estrutura. Só usa os formatos que você tem: o Quebrado precisa de um texto com 80 letras ou mais e 2 frases, e a Prova social só existe se houver uma versão assim na Camada 1." },
  { n: 3, nome: "Intervalo Humano com Curva", impacto: "alto", estado: "sempre",
    dica: "Nunca manda com intervalo fixo: intervalo fixo é robô. O tempo entre envios é sorteado dentro da faixa do modo, nunca é igual ao do envio anterior, e há pausas entre blocos e uma pausa longa de 15 a 30 minutos a cada 100 envios. A faixa depende do modo escolhido (Conservador, Equilibrado ou Rápido)." },
  { n: 4, nome: "Rotação de Números (até 4)", impacto: "alto", estado: "auto",
    dica: "Divide a carga entre os números escolhidos, cada um com o próprio limite e aquecimento, como um atendente humano. Se um número cair, a campanha continua pelos outros e você é avisado." },
  { n: 5, nome: "Aquecimento do Número", impacto: "alto", estado: "sempre",
    dica: "Respeita a idade do número. Número novo que já sai mandando muito é bloqueio quase certo. O limite do dia sobe aos poucos (Novo, Aquecendo, Aquecido)." },
  { n: 6, nome: "Variação de Mídia e Link", impacto: "medio", estado: "chave", campo: "variarMidia",
    dica: "Alterna até 5 imagens JPG ou PNG (o anexo principal e até 4 extras), sem repetir a mesma imagem em 2 leads seguidos. Atenção: precisam ser imagens realmente diferentes, não a mesma imagem com outro nome, senão o WhatsApp identifica pela própria imagem. Também alterna até 5 links: escreva {link} na mensagem e cada lead recebe um dos links cadastrados, sem repetir o do lead anterior." },
  { n: 7, nome: "Personalização por Lead", impacto: "alto", estado: "sempre",
    dica: "Usa o nome do lead, a saudação do horário e, para lead de anúncio, a origem (Facebook ou Google) quando existirem. Mensagem personalizada gera mais resposta, e mensagem com resposta bloqueia menos." },
  { n: 8, nome: "Comportamento Humano", impacto: "medio", estado: "chave", campo: "randomizar",
    dica: "Simula “digitando…” antes de enviar e embaralha a ordem dos leads (nunca manda em ordem alfabética). Quem responde sai da fila da campanha." },
  { n: 9, nome: "Janela de Envio e Respeito", impacto: "alto", estado: "sempre",
    dica: "Só envia dentro da janela de horário permitida, de segunda a sábado e sem feriados, com o início variando de 0 a 30 minutos por dia e pausa de almoço opcional (12h às 13h). Disparo de madrugada é um dos maiores sinais de spam." },
  { n: 10, nome: "Higienização da Lista", impacto: "alto", estado: "sempre",
    dica: "Remove números duplicados e quem já pediu para parar, mostra o relatório do que ficou de fora e exige a sua confirmação de que tem autorização para contatar os leads (no passo Prévia|envio, registrada no log). Só dispare para quem está na sua base. Uma denúncia de spam vale mais que 100 mensagens bem feitas." },
  { n: 11, nome: "Score de Risco + Trava", impacto: "alto", estado: "sempre",
    dica: "Soma pontos de risco (0 a 100) a partir da sua configuração: poucos textos para a quantidade de leads, número novo, cancelamento desligado, mais leads do que o dia aguenta, modo rápido, mesma imagem ou link para muitos leads e mensagem sem {nome}. Seguro até 40, Médio até 70; acima disso (Alto) o botão Enviar fica travado, sem botão de forçar. Não evita o bloqueio sozinho, mas evita fazer besteira." },
  { n: 12, nome: "Monitoramento e Pausa Automática", impacto: "medio", estado: "sempre",
    dica: "Se a sessão cair, pausa tudo e avisa. Se muitas mensagens falharem, pausa. No método não oficial o WhatsApp não avisa que vai bloquear (só desconecta), por isso não prometemos detecção em tempo real: prometemos pausa automática se a sessão cair." },
  { n: 13, nome: "Quebra de Linha + Data e Hora no Final", impacto: "alto", estado: "chave", campo: "incluirDataHora",
    dica: "Coloca uma linha em branco e a data e a hora do envio no fim da mensagem, num de 3 modelos sorteados (ex.: “Enviado em 01/12/2026 às 10:32” ou “Terça-feira, 01/12 às 10:32”). Isso ajuda a quebrar o “fingerprint” do final, que é onde o WhatsApp mais identifica repetição." },
  { n: 14, nome: "Opção de Cancelamento de Subscrição", impacto: "alto", estado: "chave", campo: "descadastro",
    dica: "Dá ao lead um jeito fácil de sair. Se ele não tiver como sair, ele bloqueia e denuncia, e o seu número cai. A frase varia entre 3 modelos (se você escreveu o seu próprio texto, vale o seu). Quando ele responde SAIR, PARAR, CANCELAR, REMOVER ou STOP, o sistema tira o lead da lista e não manda mais." },
];

type Dados = Record<Campo, boolean>;
/** Camadas de variação (1, 2 e 6) só contam como ativas quando há variação de verdade (decisão #236): `false` = ligada, mas sem o que alternar */
export type Reais = Record<number, boolean>;

/** Quantas camadas estão realmente ativas agora (as "Em breve" não contam) */
export function contarCamadas(d: Dados, numerosMarcados: number, reais?: Reais) {
  let ativas = 0;
  for (const c of CAMADAS) {
    if (c.estado === "sempre") ativas++;
    else if (c.estado === "auto") { if (numerosMarcados >= 2) ativas++; }
    else if (c.estado === "chave" && c.campo && d[c.campo] && reais?.[c.n] !== false) ativas++;
  }
  return ativas;
}
/** Nível de proteção estimado (sem porcentagem: não há medição que sustente um número): Alto 12+, Médio 8 a 11, Baixo abaixo disso (decisão #234) */
export function nivelProtecao(ativas: number) {
  return ativas >= 12 ? { rotulo: "Alto", fundo: "#e8f7ee", cor: "#18864b" } : ativas >= 8 ? { rotulo: "Médio", fundo: "#fff7e0", cor: "#8a5a00" } : { rotulo: "Baixo", fundo: "#ffeef0", cor: "#b42318" };
}

/** `paineis`: o painel de cada camada (por número). O da Camada 1 (versões) só aparece com a camada ligada. */
export function CamadasProtecao({ d, set, numerosMarcados, paineis, reais }: { d: Dados; set: (campo: Campo, valor: boolean) => void; numerosMarcados: number; paineis?: Record<number, ReactNode>; reais?: Reais }) {
  const [aberta, setAberta] = useState<number | null>(null);
  // Tocar fora do "i" fecha a dica (no celular não existe "tirar o mouse")
  useFecharFora(aberta !== null, () => setAberta(null), (a) => !!a.closest('[data-testid="camada-i"]'));
  return (
    <div className="card p-4 sm:p-5" data-testid="camadas-protecao">
      <span className="chip" style={{ background: "#6b7a73", color: "#fff", fontSize: 10, letterSpacing: ".06em" }}>PARTE 2</span>
      <h2 className="font-display font-bold text-[15px] mt-1.5">2. Camadas de proteção</h2>
      <p className="text-[12px]" style={{ color: "var(--muted)" }}>
        Ligue ou desligue o que puder. Passe o mouse no <b>i</b> para ver o que cada camada faz. As camadas marcadas <b>Sempre ativa</b> são proteção do sistema e não se desligam.
      </p>
      <div className="flex flex-col gap-1.5 mt-3">
        {CAMADAS.map((c) => {
          const ligadaPelaChave = c.estado === "chave" && c.campo ? d[c.campo] : false;
          const marcada = c.estado === "sempre" ? true : c.estado === "auto" ? numerosMarcados >= 2 : ligadaPelaChave;
          const travada = c.estado !== "chave";
          return (
            <div key={c.n} data-testid="camada" data-camada={c.n} data-estado={c.estado} className="rounded-xl px-3 py-2" style={{ border: "1px solid var(--border)", background: c.estado === "breve" ? "var(--surface-3)" : undefined, opacity: c.estado === "breve" ? 0.8 : 1 }}>
              <div className="flex flex-wrap items-center gap-2">
                <input type="checkbox" className="w-5 h-5 accent-emerald-600" checked={marcada} disabled={travada} aria-label={`Camada ${c.n} — ${c.nome}`}
                  onChange={(e) => c.campo && set(c.campo, e.target.checked)} />
                <b className="text-[13px]">Camada {c.n} — {c.nome}</b>
                {/* "i" pequeno, preto, elevado logo depois do nome (preview aprovado) */}
                <span className="relative inline-flex">
                  <button type="button" data-testid="camada-i" aria-label={`O que faz a camada ${c.n}`} aria-expanded={aberta === c.n}
                    onMouseEnter={() => setAberta(c.n)} onMouseLeave={() => setAberta((a) => (a === c.n ? null : a))}
                    onFocus={() => setAberta(c.n)} onBlur={() => setAberta((a) => (a === c.n ? null : a))}
                    onClick={() => setAberta((a) => (a === c.n ? null : c.n))}
                    className="inline-flex items-center justify-center rounded-full text-white font-extrabold"
                    style={{ width: 13, height: 13, fontSize: 9, lineHeight: 1, background: "#000", position: "relative", top: -5, marginLeft: -4, cursor: "help" }}>i</button>
                  {aberta === c.n && (
                    <span role="tooltip" data-testid="camada-tooltip" className="absolute z-20 rounded-lg px-3 py-2 text-[12px] font-normal text-white"
                      style={{ background: "#141c18", left: -6, top: 18, width: 320, lineHeight: 1.45, boxShadow: "0 8px 22px rgba(0,0,0,.3)" }}>{c.dica}</span>
                  )}
                </span>
                <span className="chip" style={c.impacto === "alto" ? { background: "#e8f7ee", color: "#18864b" } : { background: "#fff7e0", color: "#8a5a00" }}>Impacto {c.impacto === "alto" ? "alto" : "médio"}</span>
                {c.estado === "sempre" && <span className="chip" style={{ background: "#eef2f0", color: "#51615a" }} data-testid="selo-camada">Sempre ativa</span>}
                {c.estado === "auto" && <span className="chip" style={{ background: "#eef2f0", color: "#51615a" }} data-testid="selo-camada">{numerosMarcados >= 2 ? "Ativa (2 ou mais números)" : "Automática com 2 ou mais números"}</span>}
                {ligadaPelaChave && reais?.[c.n] === false && <span className="chip" style={{ background: "#fff7e0", color: "#8a5a00" }} data-testid="selo-sem-variacao">Ligada, mas sem o que alternar (não conta)</span>}
                {c.estado === "breve" && <span className="chip" style={{ background: "#eaf1ff", color: "#1d4ed8" }} data-testid="selo-camada">Em breve ({c.etapa})</span>}
              </div>
              {c.n === 1 ? (d.variarVersoes && paineis?.[1]) : paineis?.[c.n]}
              {c.n === 14 && !d.descadastro && (
                <p className="text-[12px] font-bold rounded-lg p-2 mt-2 ml-7" role="alert" data-testid="aviso-sem-cancelamento" style={{ background: "#fff7e0", color: "#8a5a00" }}>
                  Sem opção de cancelamento, o risco de bloqueio e denúncia aumenta muito. Recomendado manter ligado.
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Parte 3 — resumo final, sem prometer porcentagem de proteção */
export function ResumoProtecao({ d, numerosMarcados, maxNumeros, reais }: { d: Dados; numerosMarcados: number; maxNumeros: number; reais?: Reais }) {
  const ativas = contarCamadas(d, numerosMarcados, reais);
  const nivel = nivelProtecao(ativas);
  return (
    <div className="card p-4 sm:p-5" data-testid="resumo-protecao">
      <span className="chip" style={{ background: "#6b7a73", color: "#fff", fontSize: 10, letterSpacing: ".06em" }}>PARTE 3</span>
      <h2 className="font-display font-bold text-[15px] flex items-center gap-1.5 mt-1.5"><ShieldCheck size={15} /> 3. Resumo da proteção</h2>
      <div className="flex flex-wrap items-end gap-6 mt-2">
        <div><div className="text-[12px]" style={{ color: "var(--muted)" }}>Números selecionados</div><b className="text-[20px]" data-testid="resumo-numeros">{numerosMarcados} de {maxNumeros}</b></div>
        <div><div className="text-[12px]" style={{ color: "var(--muted)" }}>Camadas ativas</div><b className="text-[20px]" data-testid="resumo-camadas">{ativas} de {CAMADAS.length}</b></div>
        <div><div className="text-[12px]" style={{ color: "var(--muted)" }}>Nível de proteção estimado</div><span className="chip" data-testid="resumo-nivel" style={{ background: nivel.fundo, color: nivel.cor, fontSize: 14, padding: "6px 12px" }}>{nivel.rotulo}</span></div>
      </div>
      <p className="text-[12px] mt-2" style={{ color: "var(--muted)" }}>
        Com essa configuração, o risco de bloqueio é reduzido. <b>Nenhum sistema garante 0% de bloqueio no método não oficial.</b>
      </p>
    </div>
  );
}
