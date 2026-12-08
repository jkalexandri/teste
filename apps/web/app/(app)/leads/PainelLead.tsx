"use client";

// Painel do lead escolhido (decisão #366): usado ao lado da Lista e na gaveta do Funil.
// Reúne status, qualificação da IA, dados e as ações do lead (editar, inativar, enviar ao SDR, excluir), com as mesmas regras de antes.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { Pencil, X } from "@/components/icons";
import { FotoLead } from "@/components/app/FotoLead";
import { LISTA_STATUS, ORIGEM_LEAD, STATUS_LEAD, fimBloqueioSair } from "@/lib/leads-status";
import { alternarAtivoLead, editarLead, enviarLeadAoSdr, excluirLead, mudarStatusLead } from "./actions";
import { TEMPERATURA, data, type LinhaTabela, type Perfil, type Pode } from "./tipos";

export function ChipStatus({ status }: { status: keyof typeof STATUS_LEAD }) {
  const s = STATUS_LEAD[status];
  return <span className="chip" style={{ background: s.fundo, color: s.cor }}>{s.rotulo}</span>;
}

export default function PainelLead({ l, pode, perfil, sdrLiberado, mostraDono, mostraConta, onFechar }: {
  l: LinhaTabela | null; pode: Pode; perfil: Perfil; sdrLiberado: boolean; mostraDono: boolean; mostraConta: boolean; onFechar?: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const [editando, setEditando] = useState(false);
  const [erro, setErro] = useState("");
  if (!l) return <p className="text-[12.5px]" style={{ color: "var(--muted)" }}>Escolha um lead para ver os detalhes.</p>;
  const t = l.qualificacao ? TEMPERATURA[l.qualificacao] : null;

  function agir(fn: () => Promise<{ ok: boolean; mensagem: string }>) {
    iniciar(async () => { const r = await fn(); toast(r.mensagem, r.ok ? "ok" : "erro"); router.refresh(); });
  }
  // Quem pediu para sair só volta com confirmação (e só Admin/Individual/Super Admin — o servidor confere)
  function mudarStatus(novo: string) {
    if (l!.status === "PEDIU_SAIR" && novo !== "PEDIU_SAIR") {
      if (!pode.desfazerSaida) { toast("Este lead pediu para sair. Só o Admin da Empresa ou o usuário Individual pode reativá-lo.", "erro"); return; }
      if (!window.confirm(`O lead ${l!.codigo} pediu para sair e está bloqueado. Reativar mesmo assim? Ele volta a poder receber campanhas e mensagens.`)) return;
      agir(() => mudarStatusLead(l!.id, novo, true));
      return;
    }
    agir(() => mudarStatusLead(l!.id, novo));
  }

  return (
    <div className="grid gap-3.5" data-testid="painel-lead" data-codigo={l.codigo}>
      <div className="flex items-center gap-3">
        <FotoLead leadId={l.id} temFoto={l.temFoto} nome={l.nome} tamanho={46} />
        <div className="min-w-0 flex-1">
          <h2 className="font-display font-bold text-[17px] [overflow-wrap:anywhere]">{l.nome || <span style={{ color: "var(--muted)", fontWeight: 400 }}>(sem nome)</span>}</h2>
          <span className="text-[12.5px]" style={{ color: "var(--muted)" }}>{l.codigo} • {l.telefoneFmt}</span>
        </div>
        {onFechar && <button type="button" className="btn-ghost !p-1.5" onClick={onFechar} aria-label="Fechar o lead"><X size={14} /></button>}
      </div>

      <div className="flex flex-wrap gap-2">
        <button className="btn-ghost !py-1 !px-2.5 !text-[12px]" onClick={() => { setErro(""); setEditando(true); }}><Pencil size={11} /> Editar</button>
        <button className="btn-ghost !py-1 !px-2.5 !text-[12px]" disabled={pendente} onClick={() => agir(() => alternarAtivoLead(l.id))}>{l.ativo ? "Inativar" : "Reativar"}</button>
        {sdrLiberado && l.ativo && (
          <button className="btn-ghost !py-1 !px-2.5 !text-[12px]" disabled={pendente} data-testid="enviar-sdr"
            onClick={() => window.confirm(`Enviar o lead ${l.codigo} ao SDR? Ele sai do FilaPro Leads com todo o histórico e só volta se o SDR o resgatar.`) && agir(() => enviarLeadAoSdr(l.id))}>
            Enviar ao SDR
          </button>
        )}
        {pode.excluir && (
          <button className="btn-ghost !py-1 !px-2.5 !text-[12px]" style={{ color: "#b42318" }} disabled={pendente}
            onClick={() => window.confirm(`Excluir definitivamente o lead ${l.codigo}?`) && agir(() => excluirLead(l.id))}>Excluir</button>
        )}
      </div>

      <div className="pt-3" style={{ borderTop: "1px solid var(--border)" }}>
        <h3 className="text-[11px] font-bold uppercase tracking-wide mb-1.5" style={{ color: "var(--muted)" }}>Status</h3>
        <select className="input !py-1.5" value={l.status} disabled={pendente || !pode.mudarStatus} aria-label={`Status do lead ${l.codigo}`} onChange={(ev) => mudarStatus(ev.target.value)}>
          {LISTA_STATUS.map((s) => <option key={s} value={s}>{STATUS_LEAD[s].rotulo}</option>)}
        </select>
        {l.status === "PEDIU_SAIR" && l.pediuSairEm && (
          <p className="text-[11.5px] mt-1.5" style={{ color: "#9e1d2f" }}>Em {data(l.pediuSairEm)} • bloqueado até {data(fimBloqueioSair(new Date(l.pediuSairEm)).toISOString())}</p>
        )}
      </div>

      <div className="pt-3" style={{ borderTop: "1px solid var(--border)" }}>
        <h3 className="text-[11px] font-bold uppercase tracking-wide mb-1.5" style={{ color: "var(--muted)" }}>Qualificação da IA</h3>
        {t ? <span className="chip" style={{ background: t.fundo, color: t.cor }}>{t.rotulo}</span> : <p className="text-[12.5px]" style={{ color: "var(--muted)" }}>{l.qualificacao ?? "A IA qualifica depois que o lead responde."}</p>}
        {l.qualificacaoMotivo && (
          <div className="rounded-lg px-3 py-2 mt-2 text-[12.5px] leading-snug" style={{ background: "var(--surface-3)" }}>
            {l.qualificacaoMotivo}
            {l.qualificacaoEm && <span className="block text-[11px] mt-1" style={{ color: "var(--muted)" }}>Em {data(l.qualificacaoEm)}</span>}
          </div>
        )}
      </div>

      <div className="pt-3" style={{ borderTop: "1px solid var(--border)" }}>
        <h3 className="text-[11px] font-bold uppercase tracking-wide mb-1.5" style={{ color: "var(--muted)" }}>Dados</h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[12.5px]">
          <dt style={{ color: "var(--muted)" }}>Pacote</dt><dd className="text-right [overflow-wrap:anywhere]">{l.pacote}</dd>
          <dt style={{ color: "var(--muted)" }}>Origem</dt><dd className="text-right">{(l.origem && ORIGEM_LEAD[l.origem]) || "—"}</dd>
          <dt style={{ color: "var(--muted)" }}>Situação</dt><dd className="text-right">{l.ativo ? "Ativo" : "Inativo"}</dd>
          {mostraDono && <><dt style={{ color: "var(--muted)" }}>Usuário</dt><dd className="text-right [overflow-wrap:anywhere]">{l.usuario}</dd></>}
          {mostraConta && <><dt style={{ color: "var(--muted)" }}>Conta</dt><dd className="text-right [overflow-wrap:anywhere]">{l.conta}</dd></>}
        </dl>
      </div>

      {/* Editar lead */}
      {editando && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-3" style={{ background: "rgba(10,20,15,.55)" }} role="dialog" aria-modal="true" aria-label="Editar lead">
          <form className="card w-full max-w-[420px] p-4"
            onSubmit={(ev) => {
              ev.preventDefault();
              const fd = new FormData(ev.currentTarget);
              iniciar(async () => {
                const r = await editarLead(l.id, fd);
                if (!r.ok) { setErro(r.mensagem); return; }
                toast(r.mensagem);
                setEditando(false);
                router.refresh();
              });
            }}>
            <div className="flex items-start justify-between">
              <h2 className="font-display font-extrabold text-[16px]">Editar lead {l.codigo}</h2>
              <button type="button" className="btn-ghost !p-1.5" onClick={() => setEditando(false)} aria-label="Fechar"><X size={14} /></button>
            </div>
            <label className="label mt-3" htmlFor="ed-nome">Nome</label>
            <input id="ed-nome" name="nome" className="input" defaultValue={l.nome} placeholder="Nome do lead (pode ficar em branco)" />
            <label className="label mt-2" htmlFor="ed-tel">Telefone</label>
            {pode.editarTelefone ? (
              <input id="ed-tel" name="telefone" className="input" defaultValue={l.telefoneFmt} />
            ) : (
              <>
                <input id="ed-tel" className="input" value={l.telefoneFmt} disabled readOnly />
                <p className="help mt-0.5">Só o administrador da empresa altera o telefone.</p>
              </>
            )}
            {erro && <p className="text-[12px] font-semibold text-[#b42318] mt-2">{erro}</p>}
            <div className="flex justify-end gap-2 mt-3">
              <button type="button" className="btn-ghost" onClick={() => setEditando(false)}>Cancelar</button>
              <button className="btn-primary" disabled={pendente}>{pendente ? "Salvando…" : "Salvar"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
