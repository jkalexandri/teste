"use client";

// Escolha da forma de pagamento (decisão #115): PIX, cartão (à vista ou parcelado) ou boleto (+2%), pelo Asaas.
// Usada na compra (popup Planos) e na renovação. Com o Asaas desligado não aparece (o pedido sai no PIX manual).
import { useEffect, useState } from "react";
import { mascaraDocumento } from "@/lib/documento";
import { ACRESCIMO_BOLETO, cicloAutomatico, formatarReais, MAX_PARCELAS, NOME_CICLO, parcelamento, podeParcelar, valorDaForma, type FormaPagamento } from "@/lib/planos";

export type Formas = { asaas: boolean; jurosMes: number | null };
/** "automatica": cobrança automática no cartão (decisão #124), marcada por padrão (item a) */
export type Pagamento = { forma: FormaPagamento; parcelas: number; cpfCnpj: string; automatica: boolean };

/** Lê as formas ligadas (uma vez por tela). */
export function useFormas() {
  const [formas, setFormas] = useState<Formas | null>(null);
  useEffect(() => {
    fetch("/api/pagamento/formas").then((r) => r.json()).then(setFormas).catch(() => setFormas({ asaas: false, jurosMes: null }));
  }, []);
  return formas;
}

/** Texto do botão final conforme a forma. */
export const textoBotaoPagar = (p: Pagamento, asaas: boolean) =>
  !asaas || p.forma === "PIX" ? "Gerar PIX" : p.forma === "BOLETO" ? "Gerar boleto" : "Pagar com cartão";

export default function EscolhaPagamento({ formas, valor, prazoDias, periodo, valorPagamento, onChange, documentoGuardado, claro = false }: {
  formas: Formas;
  /** Valor do plano já com a quantidade, em centavos */
  valor: number;
  prazoDias: number;
  periodo: string;
  valorPagamento: Pagamento;
  onChange: (p: Pagamento) => void;
  /** Conta que já tem CPF/CNPJ guardado (renovação): mostra só o final e permite deixar em branco */
  documentoGuardado?: string | null;
  /** Tema claro (tela de Planos de quem está logado); sem isto, o visual escuro do login */
  claro?: boolean;
}) {
  if (!formas.asaas) return null;
  const k = claro
    ? { rotulo: "label", campo: "input", mudo: "text-[var(--muted)]", forte: "", caixa: { background: "var(--surface-3)", border: "1px solid var(--border)" }, on: { background: "var(--primary-soft)", border: "1.5px solid var(--primary)" }, off: { background: "var(--surface)", border: "1px solid var(--border)" } }
    : { rotulo: "login-label", campo: "login-input sem-icone", mudo: "text-slate-400", forte: "text-white", caixa: { background: "rgba(255,255,255,.04)", border: "1px solid rgba(255,255,255,.12)" }, on: { background: "rgba(37,211,102,.16)", border: "1px solid rgba(37,211,102,.6)", color: "#eaf6ff" }, off: { background: "rgba(255,255,255,.05)", border: "1px solid rgba(255,255,255,.14)", color: "#cfe8dc" } };
  const { forma, parcelas, cpfCnpj } = valorPagamento;
  const mudar = (p: Partial<Pagamento>) => onChange({ ...valorPagamento, ...p });
  // Cobrança automática (decisão #124): só no cartão e em plano de período fixo (item c); marcada, não parcela (item a)
  const ciclo = cicloAutomatico(prazoDias);
  const automatica = forma === "CARTAO" && !!ciclo && valorPagamento.automatica;
  const parcelavel = podeParcelar({ prazoDias }) && formas.jurosMes != null && !automatica;
  const total = valorDaForma(valor, forma, parcelas, formas.jurosMes);
  const opcoes: { id: FormaPagamento; titulo: string; detalhe: string }[] = [
    { id: "PIX", titulo: "PIX", detalhe: "Aprovação na hora" },
    { id: "CARTAO", titulo: "Cartão", detalhe: parcelavel ? `À vista ou até ${MAX_PARCELAS}x` : "À vista" },
    { id: "BOLETO", titulo: "Boleto", detalhe: `+${ACRESCIMO_BOLETO}% • 1 a 3 dias úteis` },
  ];

  return (
    <div className="space-y-2.5" data-testid="escolha-pagamento">
      <div>
        <label className={k.rotulo} htmlFor="ck-documento">CPF ou CNPJ de quem paga</label>
        <input id="ck-documento" className={k.campo} value={cpfCnpj} inputMode="numeric"
          onChange={(e) => mudar({ cpfCnpj: mascaraDocumento(e.target.value) })}
          placeholder={documentoGuardado ? `Já cadastrado (${documentoGuardado}) — deixe vazio para usar` : "000.000.000-00"} />
      </div>
      <div>
        <p className={k.rotulo}>Forma de pagamento</p>
        <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Forma de pagamento">
          {opcoes.map((o) => (
            <button key={o.id} type="button" role="radio" aria-checked={forma === o.id} data-testid={`forma-${o.id}`}
              onClick={() => mudar({ forma: o.id, parcelas: 1 })}
              className={claro ? "min-h-[48px] rounded-xl px-2 py-2 text-left" : "rounded-xl px-2 py-2 text-left"}
              style={forma === o.id ? k.on : k.off}>
              <span className="block text-[13px] font-extrabold">{o.titulo}</span>
              <span className={`block text-[10.5px] ${k.mudo} leading-tight`}>{o.detalhe}</span>
            </button>
          ))}
        </div>
      </div>
      {forma === "CARTAO" && ciclo && (
        <label className="flex gap-2 items-start cursor-pointer rounded-xl p-2" style={k.caixa}>
          <input type="checkbox" className="mt-0.5 w-4 h-4 accent-emerald-500 shrink-0" checked={valorPagamento.automatica} data-testid="cobranca-automatica"
            onChange={(e) => mudar({ automatica: e.target.checked, parcelas: 1 })} />
          <span>
            <span className={`block text-[12.5px] font-bold ${claro ? "" : "text-[#eaf6ff]"}`}>Cobrar automaticamente a cada período</span>
            <span className={`block text-[11px] ${k.mudo} leading-snug`}>Seu cartão será cobrado sozinho a cada {NOME_CICLO[ciclo]}, sempre à vista. Você pode desligar quando quiser.</span>
          </span>
        </label>
      )}
      {forma === "CARTAO" && parcelavel && (
        <div>
          <label className={k.rotulo} htmlFor="ck-parcelas">Parcelas</label>
          <select id="ck-parcelas" className={k.campo} value={parcelas} onChange={(e) => mudar({ parcelas: Number(e.target.value) })}>
            {Array.from({ length: MAX_PARCELAS }, (_, i) => i + 1).map((n) => {
              const p = parcelamento(valor, n, formas.jurosMes ?? 0);
              return (
                <option key={n} value={n}>
                  {n === 1 ? `À vista — ${formatarReais(valor)}` : `${n}x de ${formatarReais(p.parcela)} — total ${formatarReais(p.total)}${formas.jurosMes ? " (com juros)" : " (sem juros)"}`}
                </option>
              );
            })}
          </select>
        </div>
      )}
      <p className={`text-[12px] ${claro ? "" : "text-slate-300"}`} data-testid="total-forma">
        Total: <b className={k.forte}>{formatarReais(total)}</b>{/^\d/.test(periodo) ? " por " : "/"}{periodo}
        {forma === "BOLETO" && <span className={k.mudo}> (inclui {ACRESCIMO_BOLETO}% do boleto)</span>}
        {forma === "CARTAO" && parcelas > 1 && <span className={k.mudo}> em {parcelas}x de {formatarReais(parcelamento(valor, parcelas, formas.jurosMes ?? 0).parcela)}</span>}
      </p>
      {forma === "CARTAO" && <p className={`text-[11px] ${k.mudo}`}>Você vai digitar o cartão na página segura do Asaas. O FilaPro não vê nem guarda os dados do cartão.</p>}
    </div>
  );
}
