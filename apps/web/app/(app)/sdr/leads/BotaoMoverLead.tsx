"use client";

// Mover lead para outra Ação (decisão #315): popup com Listbox das Ações Ativas/Pausadas.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import ListboxAcao, { type OpcaoAcao } from "@/components/app/ListboxAcao";
import { moverLead } from "../acoes/mover";

export default function BotaoMoverLead({ leadId, nomeLead, acaoAtualId, acaoAtual, destinos }: { leadId: string; nomeLead: string; acaoAtualId: string; acaoAtual: string; destinos: OpcaoAcao[] }) {
  const toast = useToast();
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [destino, setDestino] = useState("");
  const [ocupado, setOcupado] = useState(false);
  // A Ação atual aparece desabilitada (o lead já está nela)
  const opcoes = destinos.map((d) => (d.id === acaoAtualId ? { ...d, selo: "Já está aqui", desabilitada: true } : d));
  function fechar() { setAberto(false); setDestino(""); }
  async function mover() {
    setOcupado(true);
    const r = await moverLead(leadId, destino);
    setOcupado(false);
    toast(r.mensagem, r.ok ? "ok" : "erro");
    if (r.ok) { fechar(); router.refresh(); }
  }
  return (
    <>
      <button className="btn-ghost !py-1 !px-2.5 text-[12px]" onClick={() => setAberto(true)} data-testid="mover-lead">Mover</button>
      {aberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3" style={{ background: "rgba(10,20,15,.55)" }} role="dialog" aria-modal="true" aria-label="Mover lead para outra Ação" data-testid="popup-mover-lead">
          <div className="card p-5 w-full max-w-[540px] text-left">
            <h2 className="font-display font-extrabold text-[18px]">Mover lead para outra Ação</h2>
            <p className="help mt-1">{nomeLead || "(sem nome)"} · hoje em <b>{acaoAtual}</b></p>
            <label className="label mt-3 block">Mover para a Ação</label>
            <ListboxAcao opcoes={opcoes} valor={destino} onChange={setDestino} vazio="— escolha a Ação de destino —" testid="destino-mover" />
            <p className="mt-3 rounded-lg p-3 text-[13px]" style={{ background: "#f3fbf6", border: "1px solid #cfe9d8" }}>O lead leva o <b>histórico e o status</b>. O SDR continua a conversa na Ação nova, com o script e o horário dela.</p>
            <div className="flex justify-end gap-2 mt-4">
              <button className="btn-ghost" onClick={fechar}>Cancelar</button>
              <button className="btn-primary" disabled={!destino || ocupado} onClick={mover} data-testid="confirmar-mover">{ocupado ? "Movendo…" : "Mover lead"}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
