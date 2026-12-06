"use client";

import { useState, useTransition } from "react";
import { salvarConfigSdr } from "./actions";

export default function FormConfigSdr({ ligado: l0, horas: h0, acaoId: a0, acoes }: { ligado: boolean; horas: number; acaoId: string; acoes: { id: string; nome: string; status: string }[] }) {
  const [ligado, setLigado] = useState(l0);
  const [horas, setHoras] = useState(h0);
  const [acaoId, setAcaoId] = useState(acoes.some((a) => a.id === a0) ? a0 : "");
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, iniciar] = useTransition();
  return (
    <div className="card p-4 mt-3 grid gap-3 max-w-[560px]" data-testid="config-sdr">
      <label className="flex items-center gap-2 text-[13.5px] font-bold">
        <input type="checkbox" checked={ligado} onChange={(e) => setLigado(e.target.checked)} data-testid="cfg-ligado" /> Enviar leads frios do FilaPro ao SDR automaticamente
      </label>
      <div>
        <label className="label" htmlFor="cfg-horas">Horas sem retorno do lead (padrão 120)</label>
        <input id="cfg-horas" type="number" min={1} max={8760} className="input" value={horas} onChange={(e) => setHoras(Number(e.target.value))} data-testid="cfg-horas" />
        <p className="help">Conta a partir da última mensagem enviada ao lead. Só entra quem nunca respondeu, não pediu para sair e não comprou.</p>
      </div>
      <div>
        <label className="label" htmlFor="cfg-acao">Ação padrão (recebe os leads frios)</label>
        <select id="cfg-acao" className="input" value={acaoId} onChange={(e) => setAcaoId(e.target.value)} data-testid="cfg-acao">
          <option value="">— escolha —</option>
          {acoes.map((a) => <option key={a.id} value={a.id}>{a.nome}{a.status === "PAUSADA" ? " (pausada)" : ""}</option>)}
        </select>
        <p className="help">Sem Ação padrão ativa nenhum lead é enviado, nem pelo automático nem pelo botão “Enviar ao SDR” da lista de Leads. O lead enviado some do FilaPro Leads e só volta se o SDR o resgatar.</p>
      </div>
      <div className="flex items-center gap-3">
        <button className="btn-primary" disabled={ocupado} data-testid="cfg-salvar" onClick={() => iniciar(async () => { const r = await salvarConfigSdr(ligado, horas, acaoId); setMsg({ ok: r.ok, texto: r.mensagem }); })}>Salvar</button>
        {msg && <span className="text-[13px]" style={{ color: msg.ok ? "#047857" : "#b42318" }} data-testid="cfg-msg">{msg.texto}</span>}
      </div>
    </div>
  );
}
