"use client";

// Botão do link "Desligar cobrança automática" (decisão #273): pede confirmação e chama a rota.
import { useState } from "react";

export default function BotaoDesligar({ token }: { token: string }) {
  const [enviando, setEnviando] = useState(false);
  const [r, setR] = useState<{ ok: boolean; mensagem: string } | null>(null);
  async function desligar() {
    if (!window.confirm("Desligar a cobrança automática no cartão?")) return;
    setEnviando(true);
    try {
      const x = await fetch("/api/desligar-cobranca", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) });
      const j = await x.json().catch(() => ({}));
      setR({ ok: !!j.ok || /já está desligada/.test(String(j.mensagem ?? "")), mensagem: String(j.mensagem ?? j.erro ?? "Não foi possível desligar agora. Tente de novo em instantes.") });
    } catch { setR({ ok: false, mensagem: "Não foi possível desligar agora. Tente de novo em instantes." }); }
    setEnviando(false);
  }
  if (r?.ok) return <p className="mt-3 font-bold text-emerald-300" data-testid="desligada-ok">{r.mensagem}</p>;
  return (
    <div className="mt-3">
      <button type="button" className="btn-primary" disabled={enviando} onClick={desligar} data-testid="desligar-botao">{enviando ? "Desligando…" : "Desligar cobrança automática"}</button>
      {r && <p className="mt-2 font-bold text-red-300" data-testid="desligar-erro">{r.mensagem}</p>}
    </div>
  );
}
