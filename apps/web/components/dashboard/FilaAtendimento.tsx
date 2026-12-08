"use client";

// Fila de atendimento do Dashboard (decisão #364): conversas em que o lead escreveu e ninguém respondeu ainda.
// Quentes primeiro, depois mornos; dentro de cada grupo, quem espera há mais tempo. Os botões só filtram a lista já carregada.
import { useState } from "react";
import Link from "next/link";
import { STATUS_LEAD, type StatusLeadId } from "@/lib/leads-status";

export type ItemFilaTela = {
  id: string; nome: string; telefone: string; temperatura: string | null; status: string; iaPausada: boolean; naoLidas: number;
  texto: string; tipo: string; desde: string; dono: string | null; chip: string | null; campanha: string | null;
};
const TEMP: Record<string, { rotulo: string; fundo: string; cor: string }> = {
  QUENTE: { rotulo: "Quente", fundo: "#ffeef0", cor: "#b42318" },
  MORNO: { rotulo: "Morno", fundo: "#fff7e0", cor: "#8a5a00" },
  FRIO: { rotulo: "Frio", fundo: "#eef2ff", cor: "#3730a3" },
};
const TIPO: Record<string, string> = { imagem: "📷 Imagem", audio: "🎤 Áudio", video: "🎬 Vídeo", documento: "📄 Documento", outro: "Mensagem" };

/** "22 min", "2 h 10", "3 d" */
function espera(iso: string, agora: number) {
  const min = Math.max(0, Math.round((agora - new Date(iso).getTime()) / 60_000));
  if (min < 60) return `${min} min`;
  if (min < 1440) return `${Math.floor(min / 60)} h${min % 60 ? ` ${String(min % 60).padStart(2, "0")}` : ""}`;
  return `${Math.floor(min / 1440)} d`;
}

export default function FilaAtendimento({ itens, total, quentes, pausadas, naoLidas, agora, soLeitura }: {
  itens: ItemFilaTela[]; total: number; quentes: number; pausadas: number; naoLidas: number; agora: number; soLeitura: boolean;
}) {
  const [ver, setVer] = useState<"todos" | "quentes" | "pausadas" | "naolidos">("todos");
  const lista = itens.filter((i) => ver === "todos" || (ver === "quentes" && i.temperatura === "QUENTE") || (ver === "pausadas" && i.iaPausada) || (ver === "naolidos" && i.naoLidas > 0)).slice(0, 6);
  const abas = [["todos", `Todos (${total})`], ["quentes", `Quentes (${quentes})`], ["pausadas", `IA pausada (${pausadas})`], ["naolidos", `Não lidos (${naoLidas})`]] as const;
  return (
    <div data-testid="fila-atendimento">
      <div className="flex flex-wrap gap-1.5 mb-2.5" role="group" aria-label="Filtro da fila">
        {abas.map(([k, rotulo]) => (
          <button key={k} type="button" aria-pressed={ver === k} data-testid={`fila-aba-${k}`} onClick={() => setVer(k)}
            className="rounded-full px-3 py-1 text-[12px] font-bold whitespace-nowrap"
            style={{ border: `1px solid ${ver === k ? "var(--primary)" : "var(--border)"}`, background: ver === k ? "var(--primary-soft)" : "transparent", color: ver === k ? "var(--primary)" : "var(--muted)" }}>{rotulo}</button>
        ))}
      </div>
      {lista.length === 0 ? (
        <p className="text-[13px] py-3" style={{ color: "var(--muted)" }} data-testid="fila-vazia">
          {total === 0 ? "Ninguém esperando resposta agora. Quando um lead escrever e ainda não tiver resposta, ele aparece aqui." : "Nenhuma conversa neste filtro."}
        </p>
      ) : (
        <ul className="grid gap-2" data-testid="fila-lista">
          {lista.map((i) => {
            const t = i.temperatura ? TEMP[i.temperatura] : null;
            const s = STATUS_LEAD[i.status as StatusLeadId];
            return (
              <li key={i.id} className="grid grid-cols-[4px_minmax(0,1fr)_auto] gap-2.5 items-center rounded-xl pr-3 py-2.5 overflow-hidden" style={{ background: "var(--surface-3)" }} data-testid="fila-item">
                <i className="self-stretch rounded-r" style={{ background: i.temperatura === "QUENTE" ? "#b42318" : i.temperatura === "MORNO" ? "#8a5a00" : "#3730a3" }} aria-hidden />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <b className="text-[13.5px] [overflow-wrap:anywhere]">{i.nome || i.telefone}</b>
                    {t && <span className="chip" style={{ background: t.fundo, color: t.cor }}>{t.rotulo}</span>}
                    {!t && s && <span className="chip" style={{ background: s.fundo, color: s.cor }}>{s.rotulo}</span>}
                    {i.iaPausada
                      ? <span className="chip" style={{ background: "#fff7e0", color: "#8a5a00" }}>IA pausada</span>
                      : <span className="chip" style={{ background: "#e3f6ea", color: "#067647" }}>IA respondendo</span>}
                  </div>
                  <span className="block text-[12.5px] truncate mt-0.5" style={{ color: "var(--muted)" }}>{i.texto ? `“${i.texto}”` : TIPO[i.tipo] ?? "Mensagem"}</span>
                  {(i.campanha || i.dono || i.chip || i.iaPausada) && <span className="block text-[11px] mt-0.5" style={{ color: "var(--muted)" }}>{[i.campanha, i.dono && `Usuário: ${i.dono}`, i.chip, i.iaPausada && "Você assumiu a conversa"].filter(Boolean).join(" • ")}</span>}
                </div>
                <div className="grid gap-1 justify-items-end">
                  <span className="text-[11px] font-extrabold" style={{ color: i.temperatura === "QUENTE" ? "#b42318" : "var(--muted)" }}>espera {espera(i.desde, agora)}</span>
                  <Link href={`/conversas?lead=${i.id}`} className="btn-ghost !py-1 !px-2.5 !text-[12px]" data-testid="fila-abrir">{soLeitura ? "Ver" : "Abrir"}</Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-[11.5px] mt-2.5" style={{ color: "var(--muted)" }}>Ordem: quentes primeiro, depois mornos; dentro de cada grupo, quem espera há mais tempo. Mostra as 6 primeiras.</p>
    </div>
  );
}
