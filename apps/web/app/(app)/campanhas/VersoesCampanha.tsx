"use client";

// Painel da Camada 1 — Variação Semântica (antibloqueio em camadas, decisão #232).
// Mostra as versões da mensagem (escritas pela IA ou à mão): gerar 10 com IA (no máximo 3 gerações por campanha), editar, excluir e
// adicionar versão manual. O envio sorteia entre a mensagem principal e estas versões, sem repetir a mesma em 2 leads seguidos.
import { useState } from "react";
import { Sparkles } from "@/components/icons";
import { ESTRUTURAS, MAX_GERACOES, MAX_VERSOES, MAX_TEXTO_VERSAO, ROTULO_ESTRUTURA, VERSOES_POR_GERACAO, minimoVersoes, type Estrutura, type Versao } from "@filapro/db/src/versoes";

export type PainelVersoesProps = {
  versoes: Versao[];
  setVersoes: (v: Versao[]) => void;
  /** Gerações da IA já usadas nesta campanha */
  geracoes: number;
  gerando: boolean;
  erroIA: string;
  iaLigada: boolean;
  /** Pode gerar: tem Mensagem de Referência (10+ letras) */
  referenciaOk: boolean;
  /** Pode gerar: tem mensagem principal (5+ letras) */
  principalOk: boolean;
  gerar: () => void;
  desfazer: (() => void) | null;
  /** Quantos textos diferentes existem hoje (principal + versões) e para quantos leads (para o aviso de poucas versões) */
  totalTextos: number;
  totalLeads: number;
};

export default function VersoesCampanha(p: PainelVersoesProps) {
  const [editando, setEditando] = useState<number | null>(null);
  const limite = p.geracoes >= MAX_GERACOES;
  const cheio = p.versoes.length >= MAX_VERSOES;
  const recomendado = minimoVersoes(p.totalLeads);
  const poucas = p.totalTextos < recomendado;

  // Por que o botão está desativado (sempre explicado, como no resto da tela)
  const motivo = !p.iaLigada ? "A IA de campanhas está desligada pelo administrador. Escreva as versões à mão."
    : !p.referenciaOk ? "Escreva a Mensagem de Referência (pelo menos uma frase) no passo Mensagem para usar a IA."
    : !p.principalOk ? "Escreva a mensagem principal (pelo menos 5 letras) no passo Mensagem para gerar as versões."
    : limite ? `Limite de ${MAX_GERACOES} gerações com a IA nesta campanha. Você ainda pode editar e adicionar versões à mão.`
    : "";

  const trocar = (i: number, texto: string) => p.setVersoes(p.versoes.map((v, k) => (k === i ? { ...v, texto: texto.slice(0, MAX_TEXTO_VERSAO) } : v)));
  const fechar = (i: number) => {
    // Versão manual deixada vazia some (não fica um item em branco)
    if (!p.versoes[i]?.texto.trim()) p.setVersoes(p.versoes.filter((_, k) => k !== i));
    setEditando(null);
  };
  const trocarEstrutura = (i: number, estrutura: Estrutura) => p.setVersoes(p.versoes.map((v, k) => (k === i ? { ...v, estrutura } : v)));
  const excluir = (i: number) => { p.setVersoes(p.versoes.filter((_, k) => k !== i)); setEditando(null); };
  const adicionar = () => { p.setVersoes([...p.versoes, { texto: "", estrutura: "DIRETO", origem: "manual" }]); setEditando(p.versoes.length); };

  return (
    <div className="mt-2 ml-7 rounded-xl p-3" style={{ background: "var(--surface-2, #f6f8f7)", border: "1px solid var(--border)" }} data-testid="painel-versoes">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-ghost !py-1 !px-2.5 !text-[12px]" data-testid="gerar-versoes" disabled={p.gerando || !!motivo} onClick={p.gerar}>
          <Sparkles size={12} /> {p.gerando ? "Gerando…" : `Gerar ${VERSOES_POR_GERACAO} versões com IA`}
        </button>
        {p.desfazer && !p.gerando && (
          <button type="button" className="btn-ghost !py-1 !px-2 !text-[11px]" data-testid="desfazer-versoes" onClick={p.desfazer}>↶ Desfazer</button>
        )}
        <span className="text-[11px]" style={{ color: "var(--muted)" }} data-testid="contador-geracoes">
          {p.geracoes} de {MAX_GERACOES} gerações usadas nesta campanha • editar, excluir ou adicionar versão manual
        </span>
      </div>
      {motivo && <p className="text-[11px] font-semibold mt-1.5" style={{ color: "#8a5a00" }} data-testid="motivo-versoes">{motivo}</p>}
      {p.erroIA && <p className="text-[11px] font-semibold mt-1.5 text-[#b42318]" role="alert" data-testid="erro-versoes">{p.erroIA}</p>}

      {poucas && (
        <p className="text-[12px] rounded-lg p-2 mt-2 font-semibold" style={{ background: "#fff7e0", color: "#8a5a00" }} data-testid="aviso-poucas-versoes">
          Poucas versões para {p.totalLeads} leads: o recomendado é pelo menos {recomendado} textos diferentes (você tem {p.totalTextos}, contando a mensagem principal).
          Você pode enviar assim, mas quanto mais variados os textos, menor o risco de bloqueio.
        </p>
      )}

      <ol className="flex flex-col gap-1.5 mt-2" data-testid="lista-versoes">
        {p.versoes.length === 0 && <li className="text-[12px]" style={{ color: "var(--muted)" }}>Nenhuma versão ainda. A mensagem principal será enviada para todos. Gere com a IA ou adicione à mão.</li>}
        {p.versoes.map((v, i) => (
          <li key={i} className="rounded-lg px-2.5 py-2 text-[12px]" style={{ background: "#fff", border: "1px solid var(--border)" }} data-testid="versao-item">
            <div className="flex flex-wrap items-start gap-2">
              <b className="shrink-0">{i + 1}.</b>
              {editando === i ? (
                <textarea className="input min-h-[70px] flex-1" autoFocus value={v.texto} onChange={(e) => trocar(i, e.target.value)} aria-label={`Texto da versão ${i + 1}`} data-testid="versao-texto" />
              ) : (
                <span className="flex-1 whitespace-pre-wrap break-words" data-testid="versao-texto-lido">{v.texto}</span>
              )}
              {/* Estrutura da versão (Camada 2, decisão #235): a IA já marca; na versão manual o usuário escolhe (padrão Direto) */}
              {v.origem === "manual" ? (
                <select className="input !w-auto !py-0.5 !px-2 !text-[11px] shrink-0" aria-label={`Estrutura da versão ${i + 1}`} data-testid="versao-estrutura" value={v.estrutura} onChange={(e) => trocarEstrutura(i, e.target.value as Estrutura)}>
                  {ESTRUTURAS.map((e) => <option key={e} value={e}>{ROTULO_ESTRUTURA[e]}</option>)}
                </select>
              ) : (
                <span className="chip shrink-0" data-testid="versao-estrutura-ia" style={{ background: "#fff", border: "1px solid var(--border)", color: "var(--muted)" }}>{ROTULO_ESTRUTURA[v.estrutura]}</span>
              )}
              <span className="chip shrink-0" style={v.origem === "ia" ? { background: "#eaf1ff", color: "#1d4ed8" } : { background: "#eef2f0", color: "#51615a" }}>{v.origem === "ia" ? "IA" : "Manual"}</span>
            </div>
            <div className="flex gap-3 mt-1 ml-5 text-[11px] font-bold">
              {editando === i
                ? <button type="button" className="underline" style={{ color: "var(--primary)" }} onClick={() => fechar(i)} data-testid="versao-ok">pronto</button>
                : <button type="button" className="underline" style={{ color: "var(--primary)" }} onClick={() => setEditando(i)} data-testid="versao-editar">editar</button>}
              <button type="button" className="underline" style={{ color: "#b42318" }} onClick={() => excluir(i)} data-testid="versao-excluir">excluir</button>
            </div>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-2 mt-2">
        <button type="button" className="btn-ghost !py-1 !px-2.5 !text-[12px]" data-testid="versao-adicionar" disabled={cheio} onClick={adicionar}>＋ Adicionar versão manual</button>
        <span className="text-[11px]" style={{ color: "var(--muted)" }}>{p.versoes.length} de {MAX_VERSOES} versões • sorteio sem repetir a mesma 2 vezes seguidas</span>
      </div>
    </div>
  );
}
