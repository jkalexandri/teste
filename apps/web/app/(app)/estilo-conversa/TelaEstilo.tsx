"use client";

// Estilo de conversa (decisão #271): tamanho das respostas, frases proibidas, exemplos de conversas boas e teste.
// O teste usa o estilo SALVO (igual ao atendimento real), não cria lead nem conversa, mas usa IA (aparece em Despesas com IA).
import { useState, useTransition } from "react";
import { salvarEstilo } from "./actions";
import { testarConversaIA, type TesteConversa } from "../empresa-ia/actions";

type Estilo = { exemplos: string; proibidas: string; tamanho: "CURTA" | "NORMAL" };

export default function TelaEstilo({ podeEditar, inicial, sugestao, maxExemplos, maxProibidas }: { podeEditar: boolean; inicial: Estilo; sugestao: string; maxExemplos: number; maxProibidas: number }) {
  const [e, setE] = useState<Estilo>(inicial);
  const [salvo, setSalvo] = useState<Estilo>(inicial);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [salvando, salvar] = useTransition();
  const [pergunta, setPergunta] = useState("");
  const [testando, testar] = useTransition();
  const [r, setR] = useState<TesteConversa | null>(null);
  const alterado = e.exemplos !== salvo.exemplos || e.proibidas !== salvo.proibidas || e.tamanho !== salvo.tamanho;
  return (
    <div className="space-y-3">
      <div className="card p-4" data-testid="estilo-form">
        <h2 className="font-display font-extrabold text-[16px]">Como a IA deve conversar</h2>
        <p className="help">Isso orienta só o <b>jeito de falar</b>. Preços, prazos e condições continuam vindo da ficha, dos materiais e do script. Vale para o <b>Conversas IA</b>.</p>

        <label className="label mt-2">Tamanho das respostas</label>
        <div className="flex flex-wrap gap-3 text-[13px]">
          {([["NORMAL", "Normal (1 a 3 frases)"], ["CURTA", "Curta (até 2 frases)"]] as const).map(([v, t]) => (
            <label key={v} className="flex items-center gap-1.5">
              <input type="radio" name="tamanho" checked={e.tamanho === v} disabled={!podeEditar} onChange={() => setE({ ...e, tamanho: v })} data-testid={`estilo-tamanho-${v}`} /> {t}
            </label>
          ))}
        </div>

        <label className="label mt-3" htmlFor="estilo-proibidas">Frases que a IA nunca deve usar (uma por linha)</label>
        <textarea id="estilo-proibidas" className="input min-h-[110px]" value={e.proibidas} disabled={!podeEditar} maxLength={maxProibidas}
          onChange={(x) => setE({ ...e, proibidas: x.target.value })} placeholder={"Ex.:\nComo posso ajudar?\nFico à disposição"} data-testid="estilo-proibidas" />
        {podeEditar && <button type="button" className="btn-ghost mt-1" onClick={() => setE({ ...e, proibidas: sugestao })} data-testid="estilo-sugestao">Usar a lista sugerida</button>}

        <label className="label mt-3" htmlFor="estilo-exemplos">Exemplos de conversas que deram certo</label>
        <p className="help">Cole de 3 a 10 trocas de mensagens reais do seu melhor atendente (pode tirar nomes e valores). A IA imita o tom, o ritmo e o tamanho; não copia os fatos.</p>
        <textarea id="estilo-exemplos" className="input min-h-[200px]" value={e.exemplos} disabled={!podeEditar} maxLength={maxExemplos}
          onChange={(x) => setE({ ...e, exemplos: x.target.value })} placeholder={"Lead: oi, vi o anúncio\nVocê: Oi! Que bom, me conta: você procura pra morar ou investir?\nLead: morar\nVocê: Show. Quantos quartos você precisa?"} data-testid="estilo-exemplos" />
        <p className="help">{e.exemplos.length.toLocaleString("pt-BR")} / {maxExemplos.toLocaleString("pt-BR")} letras</p>

        {podeEditar && (
          <div className="flex items-center gap-3 mt-2">
            <button className="btn-primary" disabled={salvando || !alterado} data-testid="estilo-salvar"
              onClick={() => salvar(async () => { const x = await salvarEstilo(e); setMsg({ ok: x.ok, texto: x.mensagem }); if (x.ok) setSalvo(e); })}>
              {salvando ? "Salvando…" : "Salvar estilo"}
            </button>
            {alterado && <span className="text-[12px]" style={{ color: "#8a5a00" }}>Alterações ainda não salvas.</span>}
            {msg && <span className="text-[13px] font-semibold" style={{ color: msg.ok ? "#18864b" : "#9e1d2f" }} data-testid="estilo-msg">{msg.texto}</span>}
          </div>
        )}
      </div>

      {podeEditar && (
        <div className="card p-4" data-testid="estilo-teste">
          <h2 className="font-display font-extrabold text-[16px]">Testar o estilo</h2>
          <p className="help">Escreva como se fosse um lead e veja como a IA responde com o estilo <b>salvo</b>. Se ela usar uma frase proibida, avisamos. Não cria lead nem conversa, mas usa IA (aparece em Despesas com IA).</p>
          <form className="flex flex-wrap gap-2" onSubmit={(x) => { x.preventDefault(); if (!pergunta.trim()) return; testar(async () => setR(await testarConversaIA(pergunta, null, null))); }}>
            <input className="input flex-1 min-w-[220px]" value={pergunta} maxLength={1000} onChange={(x) => setPergunta(x.target.value)} placeholder="Ex.: oi, vi o anúncio" aria-label="Mensagem de teste do lead" data-testid="estilo-pergunta" />
            <button className="btn-ghost" disabled={testando || !pergunta.trim()} data-testid="estilo-testar">{testando ? "Testando…" : "Testar"}</button>
          </form>
          {r && (
            <div className="rounded-xl p-3 mt-2 text-[13px]" data-testid="estilo-resultado" style={{ background: r.ok ? "var(--surface-2, rgba(0,0,0,.03))" : "#ffeef0", color: r.ok ? undefined : "#9e1d2f" }}>
              {!r.ok ? r.mensagem : (
                <>
                  <p className="whitespace-pre-wrap" data-testid="estilo-resposta">{r.resposta}</p>
                  {r.proibidasUsadas && r.proibidasUsadas.length > 0
                    ? <p className="mt-2 text-[12px] font-bold" style={{ color: "#9e1d2f" }} data-testid="estilo-aviso">✖ A IA usou frase proibida: {r.proibidasUsadas.join(" • ")}. Reforce nos exemplos ou no script.</p>
                    : <p className="mt-2 text-[12px] font-semibold" style={{ color: "#18864b" }} data-testid="estilo-ok">✔ Nenhuma frase proibida usada.{!r.estiloAtivo && " (Você ainda não configurou o estilo.)"}</p>}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
