"use client";

// Tela da Roleta SDR (decisão #265): participantes, fila de espera e últimas entregas.
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { salvarParticipantesSdr } from "./actions";

type Pessoa = { id: string; nome: string; permissao: boolean; naRoleta: boolean; online: boolean };
type Item = { id: string; nome: string; telefone: string; desde: string; semAtendimento: boolean };
type Entrega = { id: string; nome: string; telefone: string; para: string; quando: string };

const hora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
function espera(iso: string) {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

export default function TelaRoletaSdr({ equipe, fila, historico }: { equipe: Pessoa[]; fila: Item[]; historico: Entrega[] }) {
  const router = useRouter();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const [marcados, setMarcados] = useState<Set<string>>(() => new Set(equipe.filter((p) => p.naRoleta).map((p) => p.id)));
  // Atualiza a cada 15 s (quem ficou logado, fila e entregas)
  useEffect(() => { const t = setInterval(() => router.refresh(), 15_000); return () => clearInterval(t); }, [router]);
  const alternar = (id: string) => setMarcados((a) => { const n = new Set(a); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const disponiveis = equipe.filter((p) => p.naRoleta && p.permissao && p.online).length;
  return (
    <>
      <div className="card p-4 mt-3" data-testid="participantes-sdr">
        <h2 className="font-display font-extrabold text-[16px]">Participantes da Roleta SDR</h2>
        <p className="help">Marque quem recebe os leads interessados. Só aparece para marcar quem tem a permissão <b>SDR</b> (libere em Usuários). Recebe quem está <b>logado</b> (usou o sistema nos últimos 2 minutos); quem está fora mantém a vez. Quem entra agora vai para o final da fila. Sem participantes, o lead interessado fica com você. Disponíveis agora: <b data-testid="disponiveis-sdr">{disponiveis}</b>.</p>
        {equipe.length === 0 ? <p className="help mt-2">Ainda não há usuários na empresa.</p> : (
          <div className="grid gap-1.5 mt-2">
            {equipe.map((p) => (
              <label key={p.id} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 ${p.permissao ? "cursor-pointer" : "opacity-60"}`} style={{ border: "1px solid var(--border)" }}>
                <input type="checkbox" disabled={!p.permissao} checked={p.permissao && marcados.has(p.id)} onChange={() => alternar(p.id)} className="w-4 h-4 accent-emerald-600" data-testid={`participa-sdr-${p.id}`} />
                <span className="font-bold text-[13px] flex-1">{p.nome}</span>
                {!p.permissao && <span className="chip" style={{ background: "var(--surface-3)", color: "var(--muted)" }}>Sem permissão SDR</span>}
                <span className="chip" style={{ background: p.online ? "#e6f6ec" : "var(--surface-3)", color: p.online ? "#067647" : "var(--muted)" }}>{p.online ? "Logado" : "Fora"}</span>
              </label>
            ))}
          </div>
        )}
        <div className="flex justify-end mt-3">
          <button type="button" className="btn-primary" disabled={pendente} data-testid="salvar-participantes-sdr"
            onClick={() => iniciar(async () => { const r = await salvarParticipantesSdr([...marcados]); toast(r.mensagem, r.ok ? "ok" : "erro"); router.refresh(); })}>{pendente ? "Salvando…" : "Salvar participantes"}</button>
        </div>
      </div>

      <div className="card p-4 mt-3" data-testid="fila-roleta-sdr">
        <h2 className="font-display font-extrabold text-[16px]">Fila de espera ({fila.length})</h2>
        <p className="help">Leads interessados esperando um participante logado. Depois de 2 horas sem ninguém, o lead é marcado como “sem atendimento” e você é avisado; ele continua na fila.</p>
        {fila.length === 0 ? <p className="help mt-2">Nenhum lead esperando.</p> : (
          <ul className="mt-2 grid gap-1">
            {fila.map((a) => (
              <li key={a.id} className="flex items-center gap-2 text-[13px]"><b>{a.nome || "(sem nome)"}</b><span className="help">{a.telefone}</span><span className="help">há {espera(a.desde)}</span>
                {a.semAtendimento && <span className="chip" style={{ background: "#fef3f2", color: "#b42318" }}>Sem atendimento</span>}</li>
            ))}
          </ul>
        )}
      </div>

      <div className="card p-4 mt-3" data-testid="historico-roleta-sdr">
        <h2 className="font-display font-extrabold text-[16px]">Últimas entregas</h2>
        {historico.length === 0 ? <p className="help mt-2">Ainda não houve entregas.</p> : (
          <ul className="mt-2 grid gap-1">
            {historico.map((a) => <li key={a.id} className="text-[13px]"><b>{a.nome || "(sem nome)"}</b> <span className="help">{a.telefone}</span> → <b>{a.para}</b> <span className="help">• {hora(a.quando)}</span></li>)}
          </ul>
        )}
      </div>
    </>
  );
}
