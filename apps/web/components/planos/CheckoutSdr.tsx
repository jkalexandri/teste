"use client";

// Compra do plano SDR (decisão #257). Três jeitos:
//  • logado (dentro do sistema): só escolhe a forma de pagamento — a conta vem da sessão;
//  • "Já sou cliente" (popup Planos): e-mail + senha (+ código da verificação em duas etapas) — o SDR é ligado à conta;
//  • "Quero só o SDR" (popup Planos): conta nova só com o SDR, Individual ou Business.
import { useState } from "react";
import { ChevronRight, TriangleAlert } from "@/components/icons";
import TelaPix, { type DadosPix } from "./TelaPix";
import EscolhaPagamento, { textoBotaoPagar, useFormas, type Pagamento } from "./EscolhaPagamento";
import SeletorPrazo from "./SeletorPrazo";
import { formatarReais, rotuloMeses, valorDoPlano, type PlanoPublico } from "@/lib/planos";

type Modo = "cliente" | "novo";

function mascaraFone(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export default function CheckoutSdr({ plano, onVoltar, logado = false }: { plano: PlanoPublico; onVoltar?: () => void; logado?: boolean }) {
  const [modo, setModo] = useState<Modo>("cliente");
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [codigo2fa, setCodigo2fa] = useState("");
  const [pede2fa, setPede2fa] = useState(false);
  const [recuperacao, setRecuperacao] = useState(false);
  const [whatsapp, setWhatsapp] = useState("");
  const [tipoConta, setTipoConta] = useState<"INDIVIDUAL" | "EMPRESARIAL">("INDIVIDUAL");
  const [empresaNome, setEmpresaNome] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [pix, setPix] = useState<DadosPix | null>(null);
  const formas = useFormas();
  // Cobrança automática não existe para o SDR nesta etapa: o prazo de 15 dias esconde a opção
  const [pagamento, setPagamento] = useState<Pagamento>({ forma: "PIX", parcelas: 1, cpfCnpj: "", automatica: false });
  // Prazo (decisão #319): 1, 3, 6 ou 12 meses de SDR (30 dias por mês)
  const [meses, setMeses] = useState(1);
  // Valor do prazo escolhido; com o flag ligado inclui o IP do SDR (decisão #320)
  const planoSdr = { ...plano, prazoDias: 30 };
  const valorDe = (m: number) => valorDoPlano(planoSdr, 1, m);
  const valor = valorDe(meses);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    setEnviando(true);
    const corpo = logado
      ? { logado: true }
      : modo === "cliente"
        ? { modo, email, senha, codigo2fa, recuperacao }
        : { modo, nome, email, whatsapp, tipoConta, empresaNome };
    const r = await fetch("/api/sdr/pedido", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...corpo, meses, ...(formas?.asaas ? pagamento : {}) }),
    });
    const d = await r.json().catch(() => ({}));
    setEnviando(false);
    if (!r.ok) {
      if (d.pede2fa) setPede2fa(true);
      setErro(d.erro || "Não foi possível concluir. Tente novamente.");
      return;
    }
    setPix(d);
  }

  return (
    <div className="login-glass rounded-[24px] p-5 w-full max-w-[480px] mx-auto text-[#eaf6ff]" data-testid="checkout-sdr">
      {onVoltar && (
        <button onClick={onVoltar} className="flex items-center gap-1 text-[13px] font-bold text-slate-300">
          <ChevronRight className="rotate-180" size={15} /> Voltar aos planos
        </button>
      )}
      <h3 className="font-display text-[22px] font-extrabold mt-2 text-white">Plano {plano.nome}</h3>
      <p className="text-[13px] text-slate-400">{formatarReais(valor)} • válido por {meses === 1 ? "30 dias" : rotuloMeses(meses)}, separado do seu plano principal</p>

      {pix ? (
        <TelaPix pix={pix} />
      ) : (
        <form onSubmit={enviar} className="mt-4 space-y-2.5">
          {!logado && (
            <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="Como você quer contratar">
              {([["cliente", "Já sou cliente"], ["novo", "Quero só o SDR"]] as const).map(([id, rotulo]) => (
                <button key={id} type="button" role="tab" aria-selected={modo === id} data-testid={`sdr-modo-${id}`}
                  onClick={() => { setModo(id); setErro(""); setPede2fa(false); }}
                  className="rounded-xl px-2 py-2 text-[13px] font-bold border"
                  style={modo === id ? { background: "rgba(37,211,102,.18)", borderColor: "rgba(37,211,102,.55)" } : { borderColor: "rgba(255,255,255,.18)" }}>
                  {rotulo}
                </button>
              ))}
            </div>
          )}

          {!logado && modo === "cliente" && (
            <>
              <p className="text-[12px] text-slate-300">Informe o e-mail e a senha da sua conta para ligar o SDR ao seu plano atual.</p>
              <div>
                <label className="login-label" htmlFor="sdr-email">E-mail de acesso</label>
                <input id="sdr-email" type="email" className="login-input sem-icone" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
              </div>
              <div>
                <label className="login-label" htmlFor="sdr-senha">Senha</label>
                <input id="sdr-senha" type="password" className="login-input sem-icone" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" />
              </div>
              {pede2fa && (
                <div data-testid="sdr-2fa">
                  <label className="login-label" htmlFor="sdr-2fa">{recuperacao ? "Código de recuperação" : "Código do app autenticador (6 dígitos)"}</label>
                  <input id="sdr-2fa" className="login-input sem-icone" value={codigo2fa} onChange={(e) => setCodigo2fa(e.target.value)} inputMode={recuperacao ? "text" : "numeric"} autoComplete="one-time-code" />
                  <button type="button" className="text-[11px] underline text-slate-300 mt-1" onClick={() => { setRecuperacao(!recuperacao); setCodigo2fa(""); }}>
                    {recuperacao ? "Usar o código do aplicativo" : "Perdi o celular: usar código de recuperação"}
                  </button>
                </div>
              )}
            </>
          )}

          {!logado && modo === "novo" && (
            <>
              <p className="text-[12px] text-slate-300">Cria uma conta só com o SDR. As outras telas do FilaPro ficam com cadeado até você contratar um plano.</p>
              <div className="grid grid-cols-2 gap-2">
                {([["INDIVIDUAL", "Individual", "Só eu uso"], ["EMPRESARIAL", "Empresa (Business)", "Com equipe e Roleta"]] as const).map(([id, t, d]) => (
                  <button key={id} type="button" data-testid={`sdr-tipo-${id}`} onClick={() => setTipoConta(id)} className="rounded-xl px-2 py-2 text-left border"
                    style={tipoConta === id ? { background: "rgba(37,211,102,.18)", borderColor: "rgba(37,211,102,.55)" } : { borderColor: "rgba(255,255,255,.18)" }}>
                    <b className="text-[13px] block">{t}</b><span className="text-[11px] text-slate-400">{d}</span>
                  </button>
                ))}
              </div>
              <div>
                <label className="login-label" htmlFor="sdr-nome">Seu nome</label>
                <input id="sdr-nome" className="login-input sem-icone" value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" />
              </div>
              {tipoConta === "EMPRESARIAL" && (
                <div>
                  <label className="login-label" htmlFor="sdr-empresa">Nome da empresa</label>
                  <input id="sdr-empresa" className="login-input sem-icone" value={empresaNome} onChange={(e) => setEmpresaNome(e.target.value)} autoComplete="organization" />
                </div>
              )}
              <div>
                <label className="login-label" htmlFor="sdr-email-novo">E-mail (será o seu login)</label>
                <input id="sdr-email-novo" type="email" className="login-input sem-icone" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
              </div>
              <div>
                <label className="login-label" htmlFor="sdr-whats">WhatsApp</label>
                <input id="sdr-whats" className="login-input sem-icone" value={whatsapp} onChange={(e) => setWhatsapp(mascaraFone(e.target.value))} placeholder="(11) 90000-0000" inputMode="tel" />
              </div>
            </>
          )}

          <SeletorPrazo plano={planoSdr} valorDe={valorDe} meses={meses} onChange={setMeses} />
          {formas && <EscolhaPagamento formas={formas} valor={valor} prazoDias={15} periodo={meses === 1 ? "30 dias" : rotuloMeses(meses)} valorPagamento={pagamento} onChange={setPagamento} />}
          {erro && (
            <div className="flex gap-2 text-[12px] font-semibold text-rose-200 bg-rose-500/15 border border-rose-400/30 rounded-xl p-2" role="alert">
              <TriangleAlert size={15} className="shrink-0" /> {erro}
            </div>
          )}
          <button className="login-cta !py-3" type="submit" disabled={enviando || !formas} data-testid="sdr-pagar">
            {enviando ? "Enviando…" : textoBotaoPagar(pagamento, !!formas?.asaas)}
          </button>
          <p className="text-[11px] text-slate-400 text-center leading-snug">
            Ao continuar, você concorda com os{" "}
            <a href="/termos" target="_blank" rel="noreferrer" className="underline text-slate-300">Termos de Uso</a> e a{" "}
            <a href="/privacidade" target="_blank" rel="noreferrer" className="underline text-slate-300">Política de Privacidade</a>.
          </p>
        </form>
      )}
    </div>
  );
}
