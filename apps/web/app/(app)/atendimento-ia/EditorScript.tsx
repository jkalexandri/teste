"use client";

// Editor de script do Atendimento IA (decisão #452): usado no script da Recepção e no script de cada produto.
// Caixa grande na própria tela, contador, "Voltar ao anterior" e "Salvar". Na Recepção também "Script padrão" (decisão #279) e,
// para o Super Admin, "Definir como script padrão".
import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";

type R = { ok: boolean; mensagem: string; texto?: string };

export default function EditorScript(p: {
  id: string; titulo: string; rotulo: string; ajuda: ReactNode; inicial: string; max: number; podeEditar: boolean;
  temAnterior: boolean; placeholder: string; testid: string;
  /** Selo ao lado do título (ex.: "em uso", "próprio", "usa o da recepção") */
  selo?: ReactNode;
  salvar: (texto: string) => Promise<R>;
  voltar: () => Promise<R>;
  /** Script padrão do FilaPro (só na Recepção): coloca o texto na caixa */
  padrao?: string;
  /** Super Admin: grava a caixa como script padrão de todos os clientes */
  definirPadrao?: (texto: string) => Promise<R>;
}) {
  const router = useRouter();
  const toast = useToast();
  const [texto, setTexto] = useState(p.inicial);
  const [salvo, setSalvo] = useState(p.inicial);
  const [anterior, setAnterior] = useState(p.temAnterior);
  const [padrao, setPadrao] = useState(p.padrao ?? "");
  const [pendente, iniciar] = useTransition();
  const mudou = texto !== salvo;
  const rodar = (acao: () => Promise<R>, depois?: (r: R) => void) => iniciar(async () => {
    const r = await acao();
    toast(r.mensagem, r.ok ? "ok" : "erro");
    if (r.ok) { depois?.(r); router.refresh(); }
  });
  return (
    <div className="card p-4 flex flex-col min-w-0" data-testid={p.testid}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display font-extrabold text-[16px] [overflow-wrap:anywhere]">{p.titulo}</h2>
        {p.selo}
      </div>
      <label className="label mt-2" htmlFor={p.id}>{p.rotulo}</label>
      <textarea id={p.id} className="input min-h-[240px] lg:min-h-[300px] !text-[14px] leading-relaxed" value={texto} onChange={(e) => setTexto(e.target.value)}
        maxLength={p.max} disabled={!p.podeEditar} placeholder={p.placeholder} data-testid={`${p.testid}-texto`} />
      <div className="flex flex-wrap items-center justify-between gap-2 mt-1">
        <span className="text-[11px]" style={{ color: "var(--muted)" }}>{texto.length.toLocaleString("pt-BR")} de {p.max.toLocaleString("pt-BR")} letras{mudou ? " • alterações não salvas" : ""}</span>
      </div>
      <p className="help mt-1">{p.ajuda}</p>
      {p.podeEditar && (
        <div className="flex flex-wrap justify-end gap-2 mt-3">
          {p.padrao !== undefined && (
            <button type="button" className="btn-ghost" disabled={!padrao.trim() || pendente} data-testid="script-padrao-botao"
              title={padrao.trim() ? "Coloca o script padrão do FilaPro na caixa (você ainda ajusta e clica em Salvar)." : "O FilaPro ainda não definiu um script padrão."}
              onClick={() => {
                if (texto.trim() && texto.trim() !== padrao.trim() && !window.confirm("Substituir o texto da caixa pelo script padrão? O texto atual (ainda não salvo) será trocado.")) return;
                setTexto(padrao.slice(0, p.max));
              }}>Script padrão</button>
          )}
          {p.definirPadrao && (
            <button type="button" className="btn-ghost" disabled={pendente} data-testid="definir-script-padrao"
              title="Grava o texto desta caixa como o script padrão de TODOS os clientes (caixa vazia remove o script padrão)."
              onClick={() => {
                if (!window.confirm(texto.trim() ? "Definir o texto da caixa como o script padrão de todos os clientes?" : "A caixa está vazia: isto REMOVE o script padrão de todos os clientes. Continuar?")) return;
                rodar(() => p.definirPadrao!(texto), (r) => setPadrao(r.texto ?? ""));
              }}>Definir como script padrão</button>
          )}
          <button type="button" className="btn-ghost" disabled={!anterior || pendente} data-testid={`${p.testid}-voltar`}
            title={anterior ? "Volta ao texto salvo antes deste (dá para desfazer clicando de novo)." : "Ainda não há texto anterior guardado."}
            onClick={() => {
              if (mudou && !window.confirm("Há alterações não salvas na caixa. Voltar ao texto anterior mesmo assim?")) return;
              rodar(p.voltar, (r) => { setTexto(r.texto ?? ""); setSalvo(r.texto ?? ""); setAnterior(true); });
            }}>Voltar ao anterior</button>
          <button type="button" className="btn-primary" disabled={!mudou || pendente} data-testid={`${p.testid}-salvar`}
            onClick={() => rodar(() => p.salvar(texto), (r) => { setTexto(r.texto ?? ""); if ((r.texto ?? "") !== salvo) setAnterior(true); setSalvo(r.texto ?? ""); })}>
            {pendente ? "Salvando…" : "Salvar"}
          </button>
        </div>
      )}
    </div>
  );
}
