"use client";

// Painel "Pacotes de leads" (Módulo 5, #355): lista os pacotes com a quantidade de leads, renomeia, exclui pacote vazio
// e filtra a lista de leads por pacote. Os leads são movidos pela seleção na lista ("Mover para pacote…").
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { Pencil, X } from "@/components/icons";
import { excluirPacote, renomearPacote } from "./actions";

export type LinhaPacote = { id: string; nome: string; total: number; dono: string; href: string };

export default function PainelPacotes({ pacotes, mostraDono }: { pacotes: LinhaPacote[]; mostraDono: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const [aberto, setAberto] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const agir = (fn: () => Promise<{ ok: boolean; mensagem: string }>, depois?: () => void) =>
    iniciar(async () => { const r = await fn(); toast(r.mensagem, r.ok ? "ok" : "erro"); if (r.ok) depois?.(); router.refresh(); });

  return (
    <div className="card p-3 mt-3" data-testid="painel-pacotes">
      <div className="flex items-center gap-2">
        <h2 className="font-display font-bold text-[14px]">Pacotes de leads <span className="help">({pacotes.length})</span></h2>
        <span className="flex-1" />
        <button type="button" className="btn-ghost !py-1 !px-2.5 !text-[11px]" data-testid="pacotes-alternar" onClick={() => setAberto((v) => !v)}>{aberto ? "Recolher ▲" : "Abrir ▼"}</button>
      </div>
      <p className="help">Todo lead fica em um pacote. Renomeie aqui; para mudar leads de pacote, marque-os na lista e use “Mover para pacote…”.</p>
      {aberto && (
        <ul className="mt-2 grid gap-1">
          {pacotes.length === 0 && <li className="help">Nenhum pacote ainda: ele é criado quando você adiciona leads.</li>}
          {pacotes.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 rounded-lg px-2 py-1.5 text-[12px]" style={{ border: "1px solid var(--border)" }} data-testid="pacote-linha" data-nome={p.nome}>
              {editando === p.id ? (
                <>
                  <input className="input !py-1 !w-[220px]" maxLength={60} value={nome} onChange={(e) => setNome(e.target.value)} aria-label="Novo nome do pacote" data-testid="pacote-renomear-campo" autoFocus />
                  <button type="button" className="btn-primary !py-1 !px-2 !text-[11px]" disabled={pendente} data-testid="pacote-renomear-salvar" onClick={() => agir(() => renomearPacote(p.id, nome), () => setEditando(null))}>Salvar</button>
                  <button type="button" className="btn-ghost !py-1 !px-2 !text-[11px]" onClick={() => setEditando(null)}>Cancelar</button>
                </>
              ) : (
                <>
                  <Link href={p.href} className="font-bold underline" data-testid="pacote-ver-leads">{p.nome}</Link>
                  <span className="help">{p.total.toLocaleString("pt-BR")} {p.total === 1 ? "lead" : "leads"}{mostraDono ? ` • ${p.dono}` : ""}</span>
                  <span className="flex-1" />
                  <button type="button" className="btn-ghost !py-1 !px-1.5" aria-label={`Renomear o pacote ${p.nome}`} data-testid="pacote-renomear" onClick={() => { setEditando(p.id); setNome(p.nome); }}><Pencil size={13} /></button>
                  {p.total === 0 && (
                    <button type="button" className="btn-ghost !py-1 !px-1.5" disabled={pendente} aria-label={`Excluir o pacote vazio ${p.nome}`} data-testid="pacote-excluir"
                      onClick={() => { if (window.confirm(`Excluir o pacote vazio “${p.nome}”?`)) agir(() => excluirPacote(p.id)); }}><X size={13} /></button>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
