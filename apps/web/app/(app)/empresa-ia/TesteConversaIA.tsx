"use client";

// "Testar pergunta" do Empresa | IA (decisão #244): escreve como se fosse um lead e vê o que a IA do Conversas IA responderia,
// com os materiais que ela usou. Usa o que está SALVO (script, ficha e materiais). Não cria lead nem conversa, mas usa IA (aparece em Despesas).
import { useState, useTransition } from "react";
import { testarConversaIA, type TesteConversa } from "./actions";

/** Por que o lead do teste foi para o produto (decisão #452) */
const ROTULO_MOTIVO: Record<string, string> = { unico: "é o único produto da conta", vinculo: "pela campanha ou pelo anúncio escolhido", citado: "pelo nome ou apelido que o lead escreveu", ia: "pelo que o lead descreveu", mantido: "já estava neste produto" };

const ROTULO_MODO = { completo: "lido inteiro", trechos: "só trechos relevantes", fora: "grande demais: nenhum trecho combinou com a pergunta" } as const;

export default function TesteConversaIA({ temScript, produtos }: { temScript: boolean; produtos: { id: string; nome: string }[] }) {
  const [pergunta, setPergunta] = useState("");
  const [anuncioId, setAnuncioId] = useState(""); // produto do anúncio que o lead preencheu ("" = nenhum)
  const [produtoId, setProdutoId] = useState(""); // "" = sem vínculo (o lead não recebeu campanha de nenhum produto)
  const [testando, testar] = useTransition();
  const [r, setR] = useState<TesteConversa | null>(null);
  return (
    <div className="card p-4 mt-3" data-testid="teste-conversa-ia">
      <h2 className="font-display font-extrabold text-[16px]">Testar uma pergunta de lead</h2>
      <p className="help">
        Escreva como se fosse o lead e veja o que a IA do <b>Conversas IA</b> responderia: <b>para qual produto a recepção levou</b> e <b>quais materiais ela usou</b>. Usa o que está <b>salvo</b>:
        o script da Recepção, o script do produto, a Ficha da IA e o texto completo dos materiais. Não cria lead nem conversa e não envia nada pelo WhatsApp, mas usa IA (aparece em Despesas com IA).
        {!temScript && " Você ainda não escreveu o script da Recepção: a IA vai responder só com a ficha e os materiais."}
      </p>
      <form className="flex flex-wrap gap-2 mt-1" onSubmit={(e) => { e.preventDefault(); if (!pergunta.trim()) return; testar(async () => setR(await testarConversaIA(pergunta, produtoId || null, anuncioId || null))); }}>
        <select className="input !w-auto" value={produtoId} onChange={(e) => setProdutoId(e.target.value)} aria-label="Produto do lead no teste" data-testid="conversa-produto" title="Como se o lead tivesse recebido uma campanha deste produto">
          <option value="">Lead sem vínculo</option>
          {produtos.map((p) => <option key={p.id} value={p.id}>Campanha: {p.nome}</option>)}
        </select>
        <select className="input !w-auto" value={anuncioId} onChange={(e) => setAnuncioId(e.target.value)} aria-label="Produto do anúncio do lead no teste" data-testid="conversa-produto-anuncio" title="Como se o lead tivesse preenchido um anúncio deste produto">
          <option value="">Sem anúncio</option>
          {produtos.map((p) => <option key={p.id} value={p.id}>Anúncio: {p.nome}</option>)}
        </select>
        <input className="input flex-1 min-w-[220px]" value={pergunta} onChange={(e) => setPergunta(e.target.value)} maxLength={1000}
          placeholder="Ex.: Posso usar o imóvel no Airbnb? O que é R2V?" aria-label="Pergunta de teste de um lead" data-testid="conversa-pergunta" />
        <button className="btn-ghost" disabled={testando || !pergunta.trim()} data-testid="conversa-testar">{testando ? "Testando…" : "Testar"}</button>
      </form>
      {r && (
        <div className="rounded-xl p-3 mt-2 text-[13px]" data-testid="conversa-resultado"
          style={{ background: !r.ok ? "#ffeef0" : r.naoSei ? "#fff7e0" : "var(--surface-2, rgba(0,0,0,.03))", color: !r.ok ? "#9e1d2f" : undefined }}>
          {!r.ok ? r.mensagem : (
            <>
              {/* Decisão da recepção (decisão #452): aparece antes da resposta */}
              {r.atendimento && r.atendimento.modo !== "legado" && (
                <p className="text-[12px] font-bold mb-1 [overflow-wrap:anywhere]" style={{ color: "#1d4ed8" }} data-testid="conversa-atendimento" data-modo={r.atendimento.modo}>
                  {r.atendimento.modo === "produto"
                    ? `${r.atendimento.passouPelaRecepcao ? "Recepção identificou" : "Atendimento do produto"}: ${r.atendimento.produto} (${ROTULO_MOTIVO[r.atendimento.motivo] ?? r.atendimento.motivo})`
                    : r.atendimento.perguntarEntre.length > 1
                      ? `Recepção: campanha e anúncio de produtos diferentes (${r.atendimento.perguntarEntre.join(" e ")}). Ela pergunta qual dos dois.`
                      : r.atendimento.nenhumProdutoServe
                        ? "Recepção: nenhum produto serve. Ela pergunta o perfil e você recebe o aviso Lead sem produto."
                        : "Recepção: ainda sem produto. Ela pergunta o que o lead procura."}
                </p>
              )}
              {r.naoSei && <p className="font-bold text-[12px]" style={{ color: "#8a5a00" }} data-testid="conversa-nao-sei">A IA disse que não sabe e que vai confirmar. Essa informação não está na ficha, nos materiais nem no script.</p>}
              <p className="whitespace-pre-wrap mt-0.5" data-testid="conversa-resposta">{r.resposta}</p>
              {r.arquivoQueSeriaEnviado && (
                <p className="mt-2 text-[12px] font-semibold" style={{ color: r.arquivoQueSeriaEnviado.enviaria ? "#18864b" : "#8a5a00" }} data-testid="conversa-arquivo">
                  {r.arquivoQueSeriaEnviado.enviaria
                    ? `📎 A IA enviaria: ${r.arquivoQueSeriaEnviado.nome} (${r.arquivoQueSeriaEnviado.motivo})`
                    : `📎 A IA quis enviar ${r.arquivoQueSeriaEnviado.nome}, mas o sistema seguraria: ${r.arquivoQueSeriaEnviado.motivo}`}
                  {" "}O teste não envia nada.
                </p>
              )}
              <div className="mt-2 pt-2 text-[12px]" style={{ borderTop: "1px solid var(--border)" }}>
                <b>Fontes usadas:</b> Script {r.script ? "sim" : "não"} • Ficha da IA • <span data-testid="conversa-produto-lead">{r.produtoDoLead || r.produtoDoAnuncio ? [r.produtoDoLead && `Campanha: ${r.produtoDoLead}`, r.produtoDoAnuncio && `Anúncio: ${r.produtoDoAnuncio}`].filter(Boolean).join(" • ") + (r.produtoDoLead && r.produtoDoAnuncio && r.produtoDoLead !== r.produtoDoAnuncio ? " (a IA vai perguntar qual dos dois)" : "") : "Lead sem vínculo (a IA descobre o produto pela conversa)"}</span> • {r.materiais.length ? `${r.materiais.length} ${r.materiais.length === 1 ? "material" : "materiais"}` : "nenhum material pronto"}
                {r.materiais.length > 0 && (
                  <ul className="mt-1 space-y-0.5" data-testid="conversa-materiais">
                    {r.materiais.map((m, i) => <li key={i}>• {m.produto ? `${m.produto} / ` : ""}{m.tipo.toLowerCase()}: {m.origem.length > 60 ? `${m.origem.slice(0, 60)}…` : m.origem} — {ROTULO_MODO[m.modo]} ({m.letras.toLocaleString("pt-BR")} letras)</li>)}
                  </ul>
                )}
                {r.ignorados.length > 0 && (
                  <div className="mt-2 rounded-lg p-2 font-semibold" style={{ background: "#ffeef0", color: "#9e1d2f" }} data-testid="conversa-ignorados">
                    Materiais que a IA NÃO está usando:
                    <ul className="font-normal mt-0.5">
                      {r.ignorados.map((m, i) => <li key={i}>• {m.produto ? `${m.produto} / ` : ""}{m.tipo.toLowerCase()}: {m.origem.length > 60 ? `${m.origem.slice(0, 60)}…` : m.origem} — {m.status === "ERRO" ? `com erro${m.erro ? `: ${m.erro}` : ""}. Use “Ler de novo” na lista de materiais.` : "ainda sendo lido"}</li>)}
                    </ul>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
