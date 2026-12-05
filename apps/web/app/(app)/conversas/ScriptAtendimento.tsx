"use client";

// Botão "Script de Atendimento" do Conversas IA (decisão #243). Abre um popup para escrever o script que a IA segue ao atender os leads
// (como abrir a conversa, perguntas, objeções, quando chamar o consultor). Dois botões: Limpar (esvazia a caixa) e Salvar (grava).
import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { ScrollText, X } from "@/components/icons";
import { useToast } from "@/components/app/Toast";
import { salvarScriptAtendimento, salvarScriptPadraoConversas } from "./actions";

export default function ScriptAtendimento({ inicial, max, padrao: padraoInicial = "", superAdmin = false, individual = false }: { /** Conta Individual: o menu se chama "Usuário | IA" */ individual?: boolean; inicial: string; max: number; /** Script padrão definido pelo Super Admin (vazio = botão desativado) */ padrao?: string; /** O Super Admin também define o script padrão dos clientes */ superAdmin?: boolean }) {
  const toast = useToast();
  const [aberto, setAberto] = useState(false);
  const [salvo, setSalvo] = useState(inicial); // o que está gravado
  const [texto, setTexto] = useState(inicial); // o que está na caixa
  const [salvando, salvar] = useTransition();
  const [padrao, setPadrao] = useState(padraoInicial); // script padrão vigente (decisão #279)

  const abrir = () => { setTexto(salvo); setAberto(true); };
  const fechar = () => {
    if (texto !== salvo && !window.confirm("Há alterações que não foram salvas. Fechar mesmo assim?")) return;
    setAberto(false);
  };
  useEffect(() => {
    if (!aberto) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") fechar(); };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <button type="button" className="btn-ghost" onClick={abrir} data-testid="botao-script-atendimento" aria-haspopup="dialog">
        <ScrollText size={14} /> Script de Atendimento{salvo.trim() ? "" : " (vazio)"}
      </button>
      {aberto && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3" style={{ background: "rgba(10,20,15,.55)" }} role="dialog" aria-modal="true" aria-label="Script de Atendimento" onClick={fechar} data-testid="popup-script-atendimento">
          <div className="card w-full max-w-[860px] p-4 flex flex-col" style={{ height: "min(80vh, 680px)" }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display font-extrabold text-[16px]">Script de Atendimento</h2>
                <p className="help mt-0.5">Escreva como a IA deve atender os leads: como abrir a conversa, que perguntas fazer, como tratar objeções e quando chamar você. A IA segue este texto em todas as conversas. Os dados e preços continuam vindo da Ficha da IA ({individual ? "Usuário" : "Empresa"} | IA).</p>
              </div>
              <button type="button" className="btn-ghost !p-2 shrink-0" onClick={fechar} aria-label="Fechar"><X size={16} /></button>
            </div>
            <textarea className="input flex-1 mt-3 !text-[14px] leading-relaxed resize-none" value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={max} autoFocus
              placeholder="Ex.: 1) Cumprimente pelo nome e pergunte o que a pessoa procura. 2) Faça uma pergunta por vez. 3) Se perguntarem preço, explique o valor e ofereça agendar. 4) Se pedirem para falar com uma pessoa, avise que o consultor entra em contato."
              aria-label="Texto do script de atendimento" data-testid="texto-script-atendimento" />
            <div className="flex flex-wrap items-center justify-between gap-2 mt-3">
              <span className="text-[11px]" style={{ color: "var(--muted)" }} data-testid="contador-script">{texto.length.toLocaleString("pt-BR")} de {max.toLocaleString("pt-BR")} caracteres</span>
              <div className="flex gap-2">
                {/* Script padrão do Super Admin (decisão #279): só coloca o texto na caixa; vale depois de Salvar */}
                <button type="button" className="btn-ghost" disabled={!padrao.trim()} data-testid="script-padrao-botao"
                  title={padrao.trim() ? "Coloca o script padrão do FilaPro na caixa (você ainda ajusta e clica em Salvar)." : "O FilaPro ainda não definiu um script padrão."}
                  onClick={() => {
                    if (texto.trim() && texto.trim() !== padrao.trim() && !window.confirm("Substituir o texto da caixa pelo script padrão? O texto atual (ainda não salvo) será trocado.")) return;
                    setTexto(padrao.slice(0, max));
                  }}>Script padrão</button>
                {superAdmin && (
                  <button type="button" className="btn-ghost" disabled={salvando} data-testid="definir-script-padrao"
                    title="Grava o texto desta caixa como o script padrão de TODOS os clientes do Conversas IA (caixa vazia remove o script padrão)."
                    onClick={() => {
                      if (!window.confirm(texto.trim() ? "Definir o texto da caixa como o script padrão de todos os clientes?" : "A caixa está vazia: isto REMOVE o script padrão de todos os clientes. Continuar?")) return;
                      salvar(async () => { const r = await salvarScriptPadraoConversas(texto); toast(r.mensagem, r.ok ? "ok" : "erro"); if (r.ok) setPadrao(r.texto ?? ""); });
                    }}>Definir como script padrão</button>
                )}
                <button type="button" className="btn-ghost" onClick={() => setTexto("")} disabled={!texto} data-testid="limpar-script-atendimento" title="Esvazia a caixa. Clique em Salvar para apagar o script">Limpar</button>
                <button type="button" className="btn-primary" disabled={salvando} data-testid="salvar-script-atendimento"
                  onClick={() => salvar(async () => {
                    const r = await salvarScriptAtendimento(texto);
                    toast(r.mensagem, r.ok ? "ok" : "erro");
                    if (r.ok) { setSalvo(r.texto ?? ""); setTexto(r.texto ?? ""); setAberto(false); }
                  })}>{salvando ? "Salvando…" : "Salvar"}</button>
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
