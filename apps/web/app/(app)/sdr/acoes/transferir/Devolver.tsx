"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { formatarTelefone } from "@/lib/telefone";
import { devolverAoFilaPro } from "../transferencia";

type L = { id: string; nome: string; telefone: string; acao: string; veioDoFilaPro: boolean };

export default function Devolver({ leads }: { leads: L[] }) {
  const toast = useToast();
  const router = useRouter();
  const [marcados, setMarcados] = useState<string[]>([]);
  const [ocupado, setOcupado] = useState(false);
  async function devolver() {
    setOcupado(true);
    const r = await devolverAoFilaPro(marcados);
    setOcupado(false);
    toast(r.mensagem, r.ok ? "ok" : "erro");
    if (r.ok) { setMarcados([]); router.refresh(); }
  }
  return (
    <div className="card p-4 mt-3" data-testid="devolver">
      <p className="help mb-2">Leads do SDR com status <b>Sem interesse</b> podem voltar ao FilaPro (ficam ativos de novo lá). Leads que ainda estão em conversa ou aguardando nunca voltam.</p>
      {leads.length === 0 ? <p className="help">Nenhum lead com status Sem interesse.</p> : (
        <>
          <div className="max-h-96 overflow-y-auto border border-[var(--border)] rounded-[10px]">
            {leads.map((l) => (
              <label key={l.id} className="flex items-center gap-2 px-2 py-1 text-[12.5px] border-b border-[var(--border)] last:border-0" data-testid="dv-linha">
                <input type="checkbox" checked={marcados.includes(l.id)} onChange={(e) => setMarcados(e.target.checked ? [...marcados, l.id] : marcados.filter((x) => x !== l.id))} />
                <b>{l.nome}</b> <span>{formatarTelefone(l.telefone)}</span> <span className="help ml-auto">{l.acao}{l.veioDoFilaPro ? " · veio do FilaPro" : ""}</span>
              </label>
            ))}
          </div>
          <button className="btn-primary mt-2" disabled={ocupado || !marcados.length} onClick={devolver} data-testid="devolver-btn">Devolver {marcados.length || ""} ao FilaPro</button>
        </>
      )}
    </div>
  );
}
