"use client";

// Painéis de cada camada do passo Antibloqueio (decisão #234: layout da prévia aprovada).
// Cada camada tem a sua caixinha tracejada com a configuração e a explicação daquela camada. As opções que antes ficavam em quadros
// soltos (Modo, Resumo das regras ativas, Bloqueio de 24h, janela de envio, texto de cancelamento) agora ficam DENTRO da camada:
//   modo + resumo das regras → Camada 3 • janela + Bloqueio 24h → Camada 9 • cancelamento (Editar) → Camada 14.
// As camadas "Em breve" mostram só o que vai fazer (nada aqui promete o que o sistema ainda não aplica).
import type { ReactNode } from "react";
import { ShieldCheck } from "@/components/icons";
import { MODOS, limiteAquecimento, carimboDataHora, TEXTO_DESCADASTRO_PADRAO, type Modo } from "@filapro/db/src/envio";
import { candidatos, podeQuebrar, type Versao } from "@filapro/db/src/versoes";
import type { JanelaInfo, NumeroInfo } from "./NovaCampanha";

type Dados = { mensagem: string; versoes: Versao[]; variarVersoes: boolean; variarEstrutura: boolean; modo: Modo; bloqueio24h: boolean; pausaAlmoco: boolean; descadastro: boolean; textoDescadastro: string; incluirDataHora: boolean; sessoes: string[]; randomizar: boolean; eliminarDuplicados: boolean };
type Setter = (campo: "modo" | "bloqueio24h" | "pausaAlmoco", valor: never) => void;

/** Caixinha tracejada de uma camada (como na prévia aprovada) */
function Painel({ n, children }: { n: number; children: ReactNode }) {
  return (
    <div className="mt-2 ml-7 rounded-xl p-3 text-[12px] leading-relaxed" style={{ border: "1px dashed var(--border)", background: "var(--surface-3)" }} data-testid="painel-camada" data-painel={n}>
      {children}
    </div>
  );
}
const Mudo = ({ children }: { children: ReactNode }) => <p style={{ color: "var(--muted)" }}>{children}</p>;

export type ArgsPaineis = {
  d: Dados;
  set: (campo: string, valor: unknown) => void;
  janela: JanelaInfo;
  numeros: NumeroInfo[];
  faltaMs: (id: string) => number;
  aoAlterarJanela: () => void;
  aoEditarCancelamento: () => void;
};

/** Monta o painel de cada camada (por número). A Camada 1 tem o painel próprio das versões (VersoesCampanha), passado de fora. */
export function paineisDasCamadas({ d, set, janela, numeros, faltaMs, aoAlterarJanela, aoEditarCancelamento }: ArgsPaineis): Record<number, ReactNode> {
  const m = MODOS[d.modo];
  const marcados = numeros.filter((n) => d.sessoes.includes(n.id) && faltaMs(n.id) === 0);
  const exemploCarimbo = carimboDataHora(new Date(), 0);
  return {
    2: (() => {
      // Camada 2 (decisão #235): quais formatos o sorteio pode usar de verdade com os textos que a campanha tem
      const pool = candidatos(d.mensagem, d.versoes, d.variarVersoes);
      const conta = (e: string) => pool.filter((c) => c.estrutura === e).length;
      const quebraveis = pool.filter((c) => podeQuebrar(c.texto)).length;
      const formatos = [
        { id: "DIRETO", rotulo: "A • Direto", n: conta("DIRETO"), motivo: "nenhum texto" },
        { id: "PERGUNTA", rotulo: "B • Pergunta", n: conta("PERGUNTA"), motivo: "nenhuma versão assim" },
        { id: "PROVA_SOCIAL", rotulo: "C • Prova social", n: conta("PROVA_SOCIAL"), motivo: "nenhuma versão assim" },
        { id: "QUEBRADO", rotulo: "D • Quebrado em 2 mensagens (espera 4 a 8 s)", n: quebraveis, motivo: "nenhum texto com 80 letras e 2 frases" },
      ];
      const disponiveis = formatos.filter((f) => f.n > 0).length;
      return (
        <Painel n={2}>
          <div className="flex flex-wrap gap-1.5" data-testid="formatos-estrutura">
            {formatos.map((f) => {
              const em = d.variarEstrutura && f.n > 0;
              return (
                <span key={f.id} className="chip max-w-full min-w-0 !whitespace-normal !rounded-2xl !leading-tight [overflow-wrap:anywhere]" data-testid="chip-estrutura" data-estrutura={f.id} data-disponivel={f.n > 0 ? "sim" : "nao"}
                  style={em ? { background: "#e8f7ee", border: "1px solid #18864b", color: "#18864b" } : { background: "#fff", border: "1px solid var(--border)", color: "var(--muted)" }}>
                  {f.rotulo} • {f.n > 0 ? `${f.n} ${f.n === 1 ? "texto" : "textos"}` : f.motivo}
                </span>
              );
            })}
          </div>
          <Mudo>{d.variarEstrutura
            ? "Nunca manda 2 leads seguidos com a mesma estrutura. O Quebrado em 2 envia a primeira metade (com o anexo, se houver), espera de 4 a 8 segundos com “digitando…” e envia a segunda, que leva a data e hora e o cancelamento. Conta 2 mensagens no limite do número e 1 disparo no plano."
            : "Camada desligada: todas as mensagens vão inteiras, em um só envio."}</Mudo>
          {d.variarEstrutura && disponiveis < 2 && (
            <p className="font-bold mt-1" style={{ color: "#8a5a00" }} data-testid="aviso-poucos-formatos">Só há 1 formato disponível, então não há o que alternar. Crie versões em outros formatos na Camada 1 (as da IA já vêm com a estrutura) ou escreva um texto com 80 letras e 2 frases para o Quebrado.</p>
          )}
        </Painel>
      );
    })(),
    3: (
      <Painel n={3}>
        {/* Modo do Antibloqueio (escudo: verde = Conservador, amarelo = Equilibrado, vermelho = Rápido — prompt seção 9) */}
        <div className="grid sm:grid-cols-3 gap-2" role="radiogroup" aria-label="Modo do Antibloqueio">
          {(Object.keys(MODOS) as Modo[]).map((k) => {
            const x = MODOS[k];
            return (
              <button key={k} type="button" role="radio" aria-checked={d.modo === k} data-modo={k} onClick={() => set("modo", k)} className="rounded-xl p-2.5 text-left"
                style={{ border: `2px solid ${d.modo === k ? x.cor : "var(--border)"}`, background: d.modo === k ? x.fundo : "var(--surface)" }}>
                <span className="flex items-center gap-1.5 font-bold text-[13px]" style={{ color: x.cor }}><ShieldCheck size={16} /> {x.rotulo}{k === "CONSERVADOR" ? " (recomendado)" : ""}</span>
                <span className="block text-[11px] mt-1" style={{ color: "var(--muted)" }}>{x.segMin} a {x.segMax} seg. • blocos de ~{x.bloco} msgs, espera {x.esperaMin} min • até {x.porDia}/dia</span>
              </button>
            );
          })}
        </div>
        <Mudo>O tempo entre os envios é sorteado dentro da faixa do modo, com “digitando…” antes de cada mensagem, e nunca é igual ao do envio anterior. Além da pausa entre blocos, cada número faz uma pausa longa de 15 a 30 minutos a cada 100 envios (a contagem começa do zero quando o serviço reinicia).</Mudo>
        {/* Resumo das regras ativas (prompt seção 9), agora dentro da camada */}
        <div className="rounded-xl border p-3 mt-2" style={{ borderColor: "var(--border)", background: "var(--surface)" }} data-testid="resumo-regras">
          <b className="text-[13px]">Resumo das regras ativas</b>
          <span className="block text-[11px]" style={{ color: "var(--muted)" }}>Modo ativo — {m.rotulo} • atualiza sozinho ao trocar o modo acima.</span>
          <ul className="text-[12px] mt-2 space-y-1">
            <li><b>Tempo entre envios:</b> de {m.segMin} a {m.segMax} seg. (sorteado a cada envio, com “digitando…” antes)</li>
            <li><b>Blocos:</b> pausa de {m.esperaMin} minutos a cada {Math.round(m.bloco * 0.9)}–{Math.round(m.bloco * 1.1)} mensagens • pausa longa de 15 a 30 minutos a cada 100 envios do número</li>
            <li><b>Limite do número:</b> até {m.porDia} por dia e {m.porHora} por hora (número novo começa com 20/dia e aumenta aos poucos)</li>
            <li><b>Janela de envio:</b> {janela.texto}{janela.podeAlterar ? "" : " (definida pelo administrador da empresa)"}</li>
            <li><b>Proteções:</b> confere se o número tem WhatsApp • no máximo 2 mensagens sem resposta por lead em 30 dias • quem responde sai da fila • pausa automática se houver muitas falhas</li>
            <li><b>Bloqueio 24h:</b> {d.bloqueio24h ? "ligado" : "desligado"} • <b>Cancelamento:</b> {d.descadastro ? "ligado" : "desligado"} • <b>Data/hora:</b> {d.incluirDataHora ? "ligado" : "desligado"}</li>
          </ul>
        </div>
      </Painel>
    ),
    4: (
      <Painel n={4}>
        {marcados.length ? (
          <ul className="space-y-0.5">
            {marcados.map((n) => {
              const limite = Math.min(m.porDia, limiteAquecimento(n.dias ?? 0) ?? Infinity);
              return <li key={n.id}><b>{n.rotulo}:</b> {n.usadosHoje ?? 0} / {Number.isFinite(limite) ? limite : "—"} hoje</li>;
            })}
          </ul>
        ) : <Mudo>Nenhum número marcado.</Mudo>}
        <Mudo>Com 2 ou mais números, os envios alternam entre eles e cada um respeita o próprio limite. Se um número cair, a campanha continua pelos outros e você é avisado.</Mudo>
      </Painel>
    ),
    5: (
      <Painel n={5}>
        <Mudo>Número novo envia menos por dia e vai aumentando: menos de 3 dias, 20 por dia • de 3 a 6 dias, 50 • de 7 a 13 dias, 100 • depois, o limite do modo escolhido.</Mudo>
      </Painel>
    ),
    7: (
      <Painel n={7}>
        <Mudo>Variáveis: <b>{"{nome}"}</b> (primeiro nome do lead), <b>{"{saudacao}"}</b> e <b>{"{origem}"}</b> (Facebook ou Google, só para lead que veio de anúncio). Se o lead não tem nome, ou não veio de anúncio, o trecho inteiro some (nunca aparece “{"{nome}"}” nem “{"{origem}"}” vazio): escreva a frase de modo que fique natural sem ele. A Prévia real abaixo mostra como cada lead vê.</Mudo>
      </Painel>
    ),
    8: (
      <Painel n={8}>
        <Mudo>Embaralha a ordem dos leads (nunca manda em ordem alfabética). O “digitando…” antes de cada mensagem já vai sempre, com esta caixa ligada ou não. Quem responde sai da fila da campanha.</Mudo>
      </Painel>
    ),
    9: (
      <Painel n={9}>
        <p><b>Janela de envio:</b> {janela.texto}{" "}
          {janela.podeAlterar
            ? <button type="button" className="underline font-bold" style={{ color: "var(--primary)" }} onClick={aoAlterarJanela}>(Alterar)</button>
            : <span style={{ color: "var(--muted)" }}>(definida pelo administrador da empresa)</span>}
        </p>
        <Mudo>Segunda a sábado, sem feriados. O horário de início muda um pouco a cada dia (de 0 a 30 minutos depois do início da janela), para não começar sempre na mesma hora.</Mudo>
        <label className="flex items-start gap-2 mt-2 cursor-pointer">
          <input type="checkbox" checked={d.pausaAlmoco} onChange={(e) => set("pausaAlmoco", e.target.checked)} className="w-4 h-4 mt-0.5 accent-emerald-600" data-testid="pausa-almoco" />
          <span><b className="text-[13px]">Pausa de almoço (12h às 13h) {d.pausaAlmoco ? "ativada" : "desativada"}</b><span className="block" style={{ color: "var(--muted)" }}>Sem envios nesse horário (horário de Brasília). Reduz o tempo útil do dia, por isso vem desligada.</span></span>
        </label>
        <label className="flex items-start gap-2 mt-2 cursor-pointer">
          <input type="checkbox" checked={d.bloqueio24h} onChange={(e) => set("bloqueio24h", e.target.checked)} className="w-4 h-4 mt-0.5 accent-emerald-600" data-testid="bloqueio24h" />
          <span><b className="text-[13px]">Bloqueio de 24h {d.bloqueio24h ? "ativado" : "desativado"}</b><span className="block" style={{ color: "var(--muted)" }}>Impede novo envio para o mesmo contato antes de 24h.</span></span>
        </label>
      </Painel>
    ),
    10: (
      <Painel n={10}>
        <Mudo>Remove números duplicados. Quem pediu para sair há menos de 45 dias fica bloqueado. No passo Prévia|envio você vê o relatório do que ficou de fora e precisa confirmar “tenho autorização para contatar estes leads” para agendar ou iniciar (a confirmação fica registrada no log).</Mudo>
      </Painel>
    ),
    12: (
      <Painel n={12}>
        <Mudo>Pausa sozinha se o WhatsApp cair, se houver 5 falhas seguidas ou se mais de 30% dos números não tiverem WhatsApp, e avisa você. Volta sozinha quando o WhatsApp reconecta. Não prometemos detecção de bloqueio em tempo real.</Mudo>
      </Painel>
    ),
    13: (
      <Painel n={13}>
        <Mudo>A data e a hora vão numa linha separada, em um de 3 modelos sorteados a cada mensagem (ex.: “{exemploCarimbo}”).</Mudo>
      </Painel>
    ),
    14: (
      <Painel n={14}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-lg px-2.5 py-1.5 flex-1 min-w-[220px]" style={{ background: "var(--surface)", border: "1px solid var(--border)" }} data-testid="texto-cancelamento-atual">
            {d.textoDescadastro.trim() ? d.textoDescadastro.trim() : `${TEXTO_DESCADASTRO_PADRAO.replace(/\*/g, "")} (varia entre 3 modelos)`}
          </span>
          <button type="button" className="btn-ghost !py-1 !px-3 !text-[12px]" data-testid="editar-cancelamento" onClick={aoEditarCancelamento}>Editar</button>
        </div>
        <Mudo>Entra em todas as mensagens. Reconhece SAIR, PARAR, CANCELAR, REMOVER e STOP: o lead sai da lista e fica bloqueado por 45 dias.</Mudo>
      </Painel>
    ),
  };
}
