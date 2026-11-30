"use client";

// Tela da Roleta (decisão #198): endereço da empresa, participantes, fila de espera e histórico de entregas.
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { gerarEnderecoRoleta, salvarParticipantes } from "./actions";

type Pessoa = { id: string; nome: string; naRoleta: boolean; online: boolean; whatsapp: boolean; recebeuEm: string | null };
type Item = { id: string; nome: string; telefone: string; recebidoEm: string; semAtendimento: boolean };
type Entrega = { id: string; nome: string; telefone: string; para: string; quando: string };

const hora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
function espera(iso: string) {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

export default function TelaRoleta({ incluido, endereco, equipe, fila, historico }: { incluido: boolean; endereco: string | null; equipe: Pessoa[]; fila: Item[]; historico: Entrega[] }) {
  const router = useRouter();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const [marcados, setMarcados] = useState<Set<string>>(() => new Set(equipe.filter((p) => p.naRoleta).map((p) => p.id)));
  // Atualiza a cada 15 s (quem ficou online, fila e entregas)
  useEffect(() => { const t = setInterval(() => router.refresh(), 15_000); return () => clearInterval(t); }, [router]);

  if (!incluido) {
    return (
      <div className="card p-4 mt-3 max-w-[720px]" data-testid="roleta-fora-do-plano">
        <p className="text-[13px] font-bold">A roleta não está incluída no plano da empresa.</p>
        <p className="help mt-1">Ela faz parte dos planos <b>Business com Redes Sociais</b>: os leads das redes sociais são qualificados pela IA e distribuídos em rodízio para a equipe.</p>
      </div>
    );
  }
  const gerar = (novo: boolean) => {
    if (novo && !window.confirm("Gerar um endereço novo? O endereço atual para de funcionar na hora.")) return;
    iniciar(async () => { const r = await gerarEnderecoRoleta(); toast(r.mensagem, r.ok ? "ok" : "erro"); router.refresh(); });
  };
  const alternar = (id: string) => setMarcados((a) => { const n = new Set(a); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const elegiveis = equipe.filter((p) => p.naRoleta && p.online && p.whatsapp).length;
  return (
    <>
      <div className="card p-4 mt-3">
        <h2 className="font-display font-extrabold text-[16px]">Endereço de recebimento da empresa</h2>
        <p className="help">Coloque este endereço no Google Ads e no Facebook/Instagram (pelo Make ou Zapier). Quem tiver o endereço cadastra leads na empresa: não compartilhe.</p>
        {endereco ? (
          <div className="flex flex-wrap gap-2 mt-2">
            <input className="input flex-1 min-w-[260px] !text-[12px]" readOnly value={endereco} aria-label="Endereço de recebimento da roleta" data-testid="endereco-roleta" onFocus={(e) => e.currentTarget.select()} />
            <button type="button" className="btn-primary" onClick={() => navigator.clipboard.writeText(endereco).then(() => toast("Endereço copiado.", "ok"), () => toast("Selecione e copie o endereço.", "erro"))}>Copiar</button>
            <button type="button" className="btn-ghost" disabled={pendente} onClick={() => gerar(true)}>Gerar novo endereço</button>
          </div>
        ) : (
          <button type="button" className="btn-primary mt-2" disabled={pendente} onClick={() => gerar(false)} data-testid="gerar-endereco-roleta">Gerar o endereço da empresa</button>
        )}
      </div>

      <div className="card p-4 mt-3" data-testid="participantes">
        <h2 className="font-display font-extrabold text-[16px]">Participantes da roleta</h2>
        <p className="help">Marque quem recebe os leads das redes sociais. Só recebe quem está <b>logado</b> (usou o sistema nos últimos 2 minutos) e com o <b>WhatsApp conectado</b>; quem está fora mantém a vez. Quem entra agora vai para o final da fila. Disponíveis agora: <b data-testid="elegiveis">{elegiveis}</b>.</p>
        {equipe.length === 0 ? <p className="help mt-2">Ainda não há usuários na empresa.</p> : (
          <div className="grid gap-1.5 mt-2">
            {equipe.map((p) => (
              <label key={p.id} className="flex items-center gap-2 cursor-pointer rounded-lg px-2 py-1.5" style={{ border: "1px solid var(--border)" }}>
                <input type="checkbox" checked={marcados.has(p.id)} onChange={() => alternar(p.id)} className="w-4 h-4 accent-emerald-600" data-testid={`participa-${p.id}`} />
                <span className="font-bold text-[13px] flex-1">{p.nome}</span>
                <span className="chip" style={{ background: p.online ? "#e6f6ec" : "var(--surface-3)", color: p.online ? "#067647" : "var(--muted)" }}>{p.online ? "Logado" : "Fora"}</span>
                <span className="chip" style={{ background: p.whatsapp ? "#e6f6ec" : "var(--surface-3)", color: p.whatsapp ? "#067647" : "var(--muted)" }}>{p.whatsapp ? "WhatsApp conectado" : "WhatsApp desconectado"}</span>
              </label>
            ))}
          </div>
        )}
        <div className="flex justify-end mt-3">
          <button type="button" className="btn-primary" disabled={pendente} data-testid="salvar-participantes"
            onClick={() => iniciar(async () => { const r = await salvarParticipantes([...marcados]); toast(r.mensagem, r.ok ? "ok" : "erro"); router.refresh(); })}>{pendente ? "Salvando…" : "Salvar participantes"}</button>
        </div>
      </div>

      <div className="card p-4 mt-3" data-testid="fila-roleta">
        <h2 className="font-display font-extrabold text-[16px]">Fila de espera ({fila.length})</h2>
        <p className="help">Leads esperando alguém disponível. Depois de 2 horas sem ninguém, o lead é marcado como “sem atendimento” e você é avisado; ele continua na fila e sai assim que alguém ficar disponível.</p>
        {fila.length === 0 ? <p className="help mt-2">Nenhum lead esperando.</p> : (
          <ul className="mt-2 grid gap-1">
            {fila.map((a) => (
              <li key={a.id} className="flex items-center gap-2 text-[13px]"><b>{a.nome || "(sem nome)"}</b><span className="help">{a.telefone}</span><span className="help">há {espera(a.recebidoEm)}</span>
                {a.semAtendimento && <span className="chip" style={{ background: "#fef3f2", color: "#b42318" }}>Sem atendimento</span>}</li>
            ))}
          </ul>
        )}
      </div>

      <div className="card p-4 mt-3" data-testid="historico-roleta">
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
