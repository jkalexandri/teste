"use client";

// Renovação pelo link (decisões #42–#44) e, com modo "upgrade", o upgrade dentro do sistema (decisão #125):
// mesmos passos (plano → números que ficam → forma de pagamento), com a conta identificada pela sessão e um resumo antes de pagar.
import { useState } from "react";
import { TriangleAlert } from "@/components/icons";
import { diasDoPrazo, formatarReais, mesesDeDias, opcoesMeses, rotuloMeses, rotuloQuantidade, valorDoPlano, type PlanoPublico } from "@/lib/planos";
import SeletorPrazo from "@/components/planos/SeletorPrazo";
import { PlanosComAbas } from "@/components/planos/PopupPlanos";
import TelaPlanos from "@/components/planos/TelaPlanos";
import TelaPix, { type DadosPix } from "@/components/planos/TelaPix";
import EscolhaPagamento, { textoBotaoPagar, useFormas, type Pagamento } from "@/components/planos/EscolhaPagamento";

type Conta = {
  nome: string; pacote: string; planoId: string | null; expiraEm: string;
  /** WhatsApps extras atuais (Individual — decisões #80 e #95) */
  extras: number; numerosExtras: { id: string; rotulo: string }[];
  /** Módulo e pacotes de usuários atuais (decisão #113) */
  modulo: "INDIVIDUAL" | "EMPRESARIAL"; pacotes: number;
  /** Final do CPF/CNPJ já guardado na conta (decisão #115) */
  documentoFinal?: string | null;
  /** Upgrade (decisão #125): conta no Free (começa hoje) e disparos que sobraram (plano por disparo) */
  gratis?: boolean;
  sobraDisparos?: number | null;
};

/** Novo vencimento do upgrade (decisão #125): soma os dias que faltavam; vindo do Free, começa hoje. */
function vencimentoUpgrade(conta: Conta, prazoDias: number) {
  const venc = new Date(conta.expiraEm);
  const base = !conta.gratis && venc > new Date() ? venc : new Date();
  base.setDate(base.getDate() + prazoDias);
  return base;
}

export default function RenovarCliente({ token, conta, planos, modo = "renovar" }: { token?: string; conta: Conta; planos: PlanoPublico[]; modo?: "renovar" | "upgrade" }) {
  const upgrade = modo === "upgrade";
  const [pix, setPix] = useState<DadosPix | null>(null);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  // Passo dos extras: plano escolhido, quantos manter e quais números
  const [escolhido, setEscolhido] = useState<PlanoPublico | null>(null);
  const [qtd, setQtd] = useState(0);
  // Prazo escolhido (decisão #319): meses a pagar; começa no prazo do próprio plano
  const [meses, setMeses] = useState(1);
  const [manter, setManter] = useState<string[]>([]);
  // Forma de pagamento pelo Asaas (decisão #115): passo depois de escolher o plano (e os extras)
  const formas = useFormas();
  const [passoForma, setPassoForma] = useState(false);
  const [pagamento, setPagamento] = useState<Pagamento>({ forma: "PIX", parcelas: 1, cpfCnpj: "", automatica: true });
  const venc = new Date(conta.expiraEm);
  const vencido = venc < new Date();

  // Quantidade atual da conta: números de WhatsApp (Individual) ou pacotes de usuários (Empresarial) — decisão #113
  const quantidadeAtual = conta.modulo === "INDIVIDUAL" ? 1 + conta.extras : Math.max(1, conta.pacotes);

  /** Passo de pagamento: com o Asaas, no upgrade (resumo antes de pagar) ou quando o plano deixa escolher o prazo. */
  const temPassoForma = (p: PlanoPublico) => !!formas?.asaas || upgrade || opcoesMeses(p).length > 1;
  const valorDe = (p: PlanoPublico, m: number) => valorDoPlano(p, qtd, m); // inclui o custo dos IPs quando o flag está ligado (decisão #320)
  const valorEscolhido = (p: PlanoPublico) => valorDe(p, meses);

  /** Escolheu plano e quantidade no cartão. Individual diminuindo números: escolhe quais extras ficam. */
  function escolher(p: PlanoPublico, quantidade = 1, mesesEscolhidos?: number) {
    setMeses(mesesEscolhidos ?? mesesDeDias(p.prazoDias));
    const extras = conta.modulo === "INDIVIDUAL" ? quantidade - 1 : 0;
    const manterIds = conta.numerosExtras.slice(0, Math.max(0, extras)).map((n) => n.id);
    if (conta.modulo === "INDIVIDUAL" && extras > 0 && extras < conta.numerosExtras.length) {
      setEscolhido(p);
      setQtd(quantidade);
      setManter(manterIds);
      return;
    }
    // Com o Asaas ligado (ou no upgrade, que mostra o resumo antes de pagar), escolhe a forma de pagamento antes de gerar
    if (temPassoForma(p)) {
      setEscolhido(p);
      setQtd(quantidade);
      setManter(manterIds);
      setPassoForma(true);
      return;
    }
    void gerar(p, quantidade, manterIds);
  }

  async function gerar(p: PlanoPublico, quantidade: number, manterIds: string[]) {
    setErro("");
    setEnviando(true);
    const r = await fetch(upgrade ? "/api/upgrade" : "/api/renovacao", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...(upgrade ? {} : { token }), planoId: p.id, quantidade, meses, manter: manterIds, ...(formas?.asaas ? pagamento : {}) }),
    });
    const d = await r.json().catch(() => ({}));
    setEnviando(false);
    if (!r.ok) {
      setErro(d.erro || "Não foi possível gerar o PIX. Tente novamente.");
      return;
    }
    setPix(d);
  }

  // Upgrade dentro do sistema (layout B de Planos, tema claro): escolha na TelaPlanos; depois números que ficam, pagamento e PIX
  if (upgrade) {
    const diasQueFaltam = venc > new Date() ? Math.ceil((venc.getTime() - Date.now()) / 86_400_000) : 0;
    return (
      <div className="mx-auto w-full max-w-[1320px]">
        <h1 className="font-display text-[24px] font-extrabold">Planos</h1>
        <p className="mt-1 text-[13px] [overflow-wrap:anywhere]" style={{ color: "var(--muted)" }}>
          Conta <b>{conta.nome}</b> • plano atual <b>{conta.pacote}</b> • {vencido ? "venceu em " : "vence em "}<b>{venc.toLocaleDateString("pt-BR")}</b>
        </p>
        {!pix && !escolhido && <p className="mt-1 text-[12px]" style={{ color: "var(--muted)" }}>Escolha um plano igual ou maior. Você paga o valor cheio do plano e os dias que faltavam são somados. Usuários, leads e histórico continuam.</p>}
        {erro && (
          <div className="mt-3 flex gap-2 rounded-xl p-2.5 text-[13px] font-semibold" style={{ background: "#ffeef0", color: "#9e1d2f" }} role="alert">
            <TriangleAlert size={15} className="mt-0.5 shrink-0" /> <span className="[overflow-wrap:anywhere]">{erro}</span>
          </div>
        )}
        {pix && <div className="card mt-4 max-w-[640px] p-4"><TelaPix pix={pix} claro /></div>}
        {!pix && escolhido && passoForma && formas && (
          <div className="card mt-4 max-w-[640px] space-y-3 p-4" data-testid="passo-forma">
            <p className="text-[14px] font-bold [overflow-wrap:anywhere]">Plano {escolhido.nome}: {rotuloQuantidade(escolhido, qtd)}</p>
            <div className="rounded-xl p-3 text-[13px] leading-relaxed" style={{ background: "var(--primary-soft)" }} data-testid="resumo-upgrade">
              Você paga <b>{formatarReais(valorEscolhido(escolhido))}</b>{meses > mesesDeDias(escolhido.prazoDias) ? ` por ${rotuloMeses(meses)}` : ""}.
              {" "}Seu novo vencimento será <b>{vencimentoUpgrade(conta, diasDoPrazo(escolhido, meses)).toLocaleDateString("pt-BR")}</b>
              {conta.gratis ? " (o plano começa hoje)." : diasQueFaltam > 0 ? ` (os ${diasQueFaltam} dias que faltavam foram somados).` : "."}
              {conta.sobraDisparos != null && escolhido.disparosPorPeriodo != null && conta.sobraDisparos > 0 && (
                <> Os <b>{conta.sobraDisparos.toLocaleString("pt-BR")} disparos</b> que sobraram passam para o novo período.</>
              )}
            </div>
            {formas.asaas && <EscolhaPagamento claro formas={formas} valor={valorEscolhido(escolhido)}
              prazoDias={diasDoPrazo(escolhido, meses)} periodo={meses > mesesDeDias(escolhido.prazoDias) ? rotuloMeses(meses) : escolhido.periodo} valorPagamento={pagamento} onChange={setPagamento}
              documentoGuardado={conta.documentoFinal} />}
            <button type="button" className="btn-primary flex !min-h-[52px] w-full text-[15px]" disabled={enviando} onClick={() => void gerar(escolhido, qtd, manter)}>{enviando ? "Gerando…" : textoBotaoPagar(pagamento, !!formas.asaas)}</button>
            <button type="button" className="btn-ghost min-h-[44px] w-full" onClick={() => { setPassoForma(false); setEscolhido(null); }}>Voltar</button>
          </div>
        )}
        {!pix && escolhido && !passoForma && (
          <div className="card mt-4 max-w-[640px] p-4" data-testid="passo-extras">
            <p className="text-[14px] font-bold [overflow-wrap:anywhere]">Plano {escolhido.nome}: {rotuloQuantidade(escolhido, qtd)}</p>
            <p className="mt-1 text-[13px]" style={{ color: "var(--muted)" }}>Você tem {conta.extras} {conta.extras === 1 ? "número extra" : "números extras"}. Escolha {qtd - 1 === 1 ? "o que fica" : `os ${qtd - 1} que ficam`} (os outros ficam desconectados até comprar de novo).</p>
            {conta.numerosExtras.map((n) => (
              <label key={n.id} className="mt-1 flex min-h-[44px] cursor-pointer items-center gap-2 text-[14px] [overflow-wrap:anywhere]">
                <input type="checkbox" className="h-5 w-5 shrink-0" checked={manter.includes(n.id)} disabled={!manter.includes(n.id) && manter.length >= qtd - 1}
                  onChange={(e) => setManter((m) => (e.target.checked ? [...m, n.id] : m.filter((x) => x !== n.id)))} />
                {n.rotulo}
              </label>
            ))}
            <p className="mt-1 text-[12px]" style={{ color: "var(--muted)" }}>O número principal sempre continua.</p>
            <button type="button" className="btn-primary mt-3 flex !min-h-[52px] w-full text-[15px]" disabled={enviando || manter.length !== qtd - 1} onClick={() => (temPassoForma(escolhido) ? setPassoForma(true) : void gerar(escolhido, qtd, manter))}>Continuar</button>
            <button type="button" className="btn-ghost mt-2 min-h-[44px] w-full" onClick={() => setEscolhido(null)}>Voltar</button>
          </div>
        )}
        {!pix && !escolhido && (
          <div className="mt-4" style={{ opacity: enviando ? 0.6 : 1, pointerEvents: enviando ? "none" : undefined }}>
            {planos.length === 0 ? (
              <div className="card p-5 text-[13px]" style={{ color: "var(--muted)" }}>Nenhum plano disponível no momento.</div>
            ) : (
              <TelaPlanos
                quantidadeInicial={quantidadeAtual}
                planos={planos.map((p) => ({ ...p, selo: p.id === conta.planoId ? "Seu plano" : p.selo, textoBotao: "Continuar para o pagamento" }))}
                onEscolher={escolher}
                desabilitado={enviando}
              />
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="login-glass rounded-[18px] p-4 max-w-[640px] mx-auto text-[#eaf6ff]">
        <h1 className="font-display text-[22px] font-extrabold text-white">{upgrade ? "Fazer upgrade" : "Renovar acesso"}</h1>
        <p className="text-[13px] text-slate-300 mt-1">
          Conta <b className="text-white">{conta.nome}</b> • plano atual <b className="text-white">{conta.pacote}</b> •{" "}
          {vencido ? "venceu em " : "vence em "}
          <b className="text-white">{venc.toLocaleDateString("pt-BR")}</b>
        </p>
        <p className="text-[12px] text-slate-400 mt-1">
          {upgrade
            ? "Escolha um plano igual ou maior. Você paga o valor cheio do plano e os dias que faltavam são somados. Usuários, leads e histórico continuam."
            : "Escolha o plano para renovar. Você pode manter o atual ou trocar. Usuários, leads e histórico continuam."}
        </p>
        {erro && (
          <div className="flex gap-2 text-[12px] font-semibold text-rose-200 bg-rose-500/15 border border-rose-400/30 rounded-xl p-2 mt-3">
            <TriangleAlert size={15} className="shrink-0" /> {erro}
          </div>
        )}
        {pix && <TelaPix pix={pix} />}
        {!pix && escolhido && passoForma && formas && (
          <div className="mt-3 space-y-2.5" data-testid="passo-forma">
            <p className="text-[13px] font-bold text-white">Plano {escolhido.nome}: {rotuloQuantidade(escolhido, qtd)}</p>
            {upgrade && (
              <div className="rounded-xl p-2.5 text-[12px] text-slate-200 leading-relaxed" style={{ background: "rgba(37,211,102,.10)", border: "1px solid rgba(37,211,102,.30)" }} data-testid="resumo-upgrade">
                Você paga <b className="text-white">{formatarReais(valorEscolhido(escolhido))}</b>{meses > mesesDeDias(escolhido.prazoDias) ? ` por ${rotuloMeses(meses)}` : ""}.
                {" "}Seu novo vencimento será <b className="text-white">{vencimentoUpgrade(conta, diasDoPrazo(escolhido, meses)).toLocaleDateString("pt-BR")}</b>
                {conta.gratis ? " (o plano começa hoje)." : venc > new Date() ? ` (os ${Math.ceil((venc.getTime() - Date.now()) / 86_400_000)} dias que faltavam foram somados).` : "."}
                {conta.sobraDisparos != null && escolhido.disparosPorPeriodo != null && conta.sobraDisparos > 0 && (
                  <> Os <b className="text-white">{conta.sobraDisparos.toLocaleString("pt-BR")} disparos</b> que sobraram passam para o novo período.</>
                )}
              </div>
            )}
            <SeletorPrazo plano={escolhido} valorDe={(m) => valorDe(escolhido, m)} meses={meses} onChange={setMeses} />
            {formas.asaas && <EscolhaPagamento formas={formas} valor={valorEscolhido(escolhido)}
              prazoDias={diasDoPrazo(escolhido, meses)} periodo={meses > mesesDeDias(escolhido.prazoDias) ? rotuloMeses(meses) : escolhido.periodo} valorPagamento={pagamento} onChange={setPagamento}
              documentoGuardado={conta.documentoFinal} />}
            <div className="flex gap-2">
              <button type="button" className="login-ghost-btn !px-3" onClick={() => { setPassoForma(false); setEscolhido(null); }}>Voltar</button>
              <button type="button" className="login-cta !py-2.5" disabled={enviando} onClick={() => void gerar(escolhido, qtd, manter)}>{enviando ? "Gerando…" : textoBotaoPagar(pagamento, !!formas.asaas)}</button>
            </div>
          </div>
        )}
        {!pix && escolhido && !passoForma && (
          <div className="mt-3" data-testid="passo-extras">
            <p className="text-[13px] font-bold text-white">Plano {escolhido.nome}: {rotuloQuantidade(escolhido, qtd)}</p>
            <p className="text-[12px] text-slate-300 mt-1">Você tem {conta.extras} {conta.extras === 1 ? "número extra" : "números extras"}. Escolha {qtd - 1 === 1 ? "o que fica" : `os ${qtd - 1} que ficam`} (os outros ficam desconectados até comprar de novo):</p>
            {conta.numerosExtras.map((n) => (
              <label key={n.id} className="flex items-center gap-2 text-[13px] text-slate-200 mt-1 cursor-pointer">
                <input type="checkbox" checked={manter.includes(n.id)} disabled={!manter.includes(n.id) && manter.length >= qtd - 1}
                  onChange={(e) => setManter((m) => (e.target.checked ? [...m, n.id] : m.filter((x) => x !== n.id)))} />
                {n.rotulo}
              </label>
            ))}
            <p className="text-[11px] text-slate-400 mt-1">O número principal sempre continua.</p>
            <p className="text-[13px] text-slate-200 mt-2">
              Total: <b className="text-white">{formatarReais(valorDe(escolhido, mesesDeDias(escolhido.prazoDias)))}</b>/{escolhido.periodo}
            </p>
            <div className="flex gap-2 mt-3">
              <button type="button" className="login-ghost-btn !px-3" onClick={() => setEscolhido(null)}>Voltar</button>
              <button type="button" className="login-cta !py-2.5" disabled={enviando || manter.length !== qtd - 1} onClick={() => (temPassoForma(escolhido) ? setPassoForma(true) : void gerar(escolhido, qtd, manter))}>{enviando ? "Gerando…" : temPassoForma(escolhido) ? "Continuar" : "Gerar PIX"}</button>
            </div>
          </div>
        )}
      </div>
      {!pix && !escolhido && (
        <div className="mt-4">
          {planos.length === 0 ? (
            <div className="login-glass rounded-[18px] p-5 max-w-[640px] mx-auto text-[13px] text-slate-300">Nenhum plano disponível no momento.</div>
          ) : (
            <div style={{ opacity: enviando ? 0.6 : 1, pointerEvents: enviando ? "none" : undefined }}>
              <PlanosComAbas
                quantidadeInicial={quantidadeAtual}
                planos={planos.map((p) => ({ ...p, selo: p.id === conta.planoId ? (upgrade ? "Seu plano" : "Seu plano atual") : p.selo, textoBotao: upgrade ? "Escolher este plano" : "Renovar com este plano" }))}
                onEscolher={escolher}
              />
            </div>
          )}
        </div>
      )}
    </>
  );
}
