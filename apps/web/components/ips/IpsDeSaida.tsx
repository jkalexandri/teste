"use client";

// Botão "IPs de saída" (decisão #415): abre um popup só para o Super Admin com os números de WhatsApp agrupados em
// Plataforma, Individual e Empresa, e o filtro por saída: IP da Plataforma, IP da VPS ou IP do WhatsApp (o IP do gestor, de cada cliente).
// Em cima ficam os IPs reais medidos a cada 10 minutos. Só leitura. Celular: folha de baixo. Textos quebram linha (nunca estouram).
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { DadosSaida, GrupoSaida, NumeroSaida, SaidaTipo } from "@/lib/saida-ips";

type Filtro = "todos" | "plataforma" | "vps" | "gestor";
const FILTROS: { id: Filtro; nome: string; curto: string }[] = [
  { id: "todos", nome: "Todos", curto: "Todos" },
  { id: "plataforma", nome: "IP da Plataforma", curto: "Plataforma" },
  { id: "vps", nome: "IP da VPS", curto: "VPS" },
  { id: "gestor", nome: "IP do WhatsApp", curto: "WhatsApp" },
];
const GRUPOS: { id: GrupoSaida; nome: string }[] = [{ id: "plataforma", nome: "Plataforma" }, { id: "individual", nome: "Individual" }, { id: "empresa", nome: "Empresa" }];

const COR = {
  ok: { ponto: "#16a34a", fundo: "#e8f7ee", texto: "#18864b" },
  vps: { ponto: "#6b7280", fundo: "#eef0f3", texto: "#4b5563" },
  atencao: { ponto: "#eab308", fundo: "#fdf3d8", texto: "#8a5a00" },
  problema: { ponto: "#dc2626", fundo: "#ffeef0", texto: "#b42318" },
};
const COR_SAIDA: Record<SaidaTipo, typeof COR.ok> = { plataforma: COR.ok, gestor: COR.ok, vps: COR.vps, aguardando: COR.atencao };
const NOME_SAIDA: Record<SaidaTipo, string> = { plataforma: "IP da Plataforma", gestor: "IP do WhatsApp", vps: "IP da VPS", aguardando: "Aguardando IP" };

const hora = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : null);
function ha(iso: string | null) {
  if (!iso) return "—";
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return min < 60 ? `${min} min` : min < 1440 ? `${Math.floor(min / 60)} h` : `${Math.floor(min / 1440)} d`;
}

export default function IpsDeSaida({ dados, className = "btn-ghost !py-2.5 !px-4 !text-[13px]", style }: { dados: DadosSaida; className?: string; style?: React.CSSProperties }) {
  const [aberto, setAberto] = useState(false);
  const [filtro, setFiltro] = useState<Filtro>("todos");
  useEffect(() => {
    if (!aberto) return;
    const f = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [aberto]);

  const conta = (f: Filtro) => (f === "todos" ? dados.numeros.length : dados.numeros.filter((n) => n.saida === f).length);
  const visiveis = useMemo(() => dados.numeros.filter((n) => filtro === "todos" || n.saida === filtro), [dados.numeros, filtro]);
  const ipPlat = dados.resumo.find((r) => r.chave === "plataforma");
  const ipVps = dados.resumo.find((r) => r.chave === "vps");
  const medidoEm = dados.resumo.map((r) => r.medidoEm).filter(Boolean).sort().pop() ?? null;
  const alertas = dados.resumo.filter((r) => r.aviso);

  const popup = aberto && typeof document !== "undefined" && createPortal(
    <div role="dialog" aria-modal="true" aria-label="IPs de saída" className="fixed inset-0 z-[70] flex items-end justify-center lg:items-center" style={{ background: "rgba(0,0,0,.45)" }} onClick={() => setAberto(false)} data-testid="popup-ips-saida">
      <div className="card flex max-h-[88vh] w-full max-w-[880px] flex-col rounded-b-none p-4 sm:p-5 lg:rounded-b-[inherit]" style={{ paddingBottom: "max(16px, env(safe-area-inset-bottom))" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <b className="font-display text-[17px]">IPs de saída</b>
            <p className="help [overflow-wrap:anywhere]" data-testid="ips-reais">
              {ipPlat ? `Plataforma ${ipPlat.ipReal || "—"} • ` : ""}VPS {ipVps?.ipReal || "—"}{medidoEm ? ` • medido às ${hora(medidoEm)}` : ""}
            </p>
          </div>
          <button type="button" className="h-[44px] shrink-0 px-2 text-[14px] font-bold" style={{ color: "var(--muted)" }} onClick={() => setAberto(false)} data-testid="fechar-ips-saida">Fechar</button>
        </div>
        {alertas.map((a) => <p key={a.chave} className="mt-1 text-[12.5px] font-bold [overflow-wrap:anywhere]" style={{ color: COR[a.estado === "problema" ? "problema" : "atencao"].texto }}>{a.titulo}: {a.aviso}</p>)}

        {/* Filtro por saída: vale para todos os grupos */}
        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por saída" data-testid="filtros-saida">
          {FILTROS.map((f) => {
            const on = filtro === f.id;
            return (
              <button key={f.id} type="button" aria-pressed={on} data-testid={`filtro-${f.id}`} onClick={() => setFiltro(f.id)}
                className="min-h-[40px] rounded-full border px-3.5 text-[13px] font-bold [overflow-wrap:anywhere]"
                style={on ? { background: "var(--primary)", color: "#fff", borderColor: "var(--primary)" } : { borderColor: "var(--border)", background: "transparent" }}>
                <span className="sm:hidden">{f.curto}</span><span className="hidden sm:inline">{f.nome}</span> <span className="tabular-nums">({conta(f.id)})</span>
              </button>
            );
          })}
        </div>

        <div className="mt-2 min-h-0 flex-1 overflow-y-auto" data-testid="lista-ips-saida">
          {visiveis.length === 0 && <p className="help py-4">Nenhum número nesta saída.</p>}
          {GRUPOS.map((g) => {
            const doGrupo = visiveis.filter((n) => n.grupo === g.id);
            if (!doGrupo.length) return null;
            // Empresa: um subtítulo por empresa
            const empresas = g.id === "empresa" ? [...new Set(doGrupo.map((n) => n.empresa))] : [""];
            return (
              <section key={g.id} data-testid={`grupo-${g.id}`}>
                <h4 className="mt-3 text-[14px] font-extrabold">{g.nome} <span className="tabular-nums" style={{ color: "var(--muted)" }}>({doGrupo.length})</span></h4>
                {empresas.map((emp) => (
                  <div key={emp || "_"}>
                    {emp && <p className="mt-2 text-[12.5px] font-bold [overflow-wrap:anywhere]" style={{ color: "var(--muted)" }}>{emp} ({doGrupo.filter((n) => n.empresa === emp).length})</p>}
                    <ul>{doGrupo.filter((n) => !emp || n.empresa === emp).map((n) => <Linha key={n.id} n={n} />)}</ul>
                  </div>
                ))}
              </section>
            );
          })}
        </div>
      </div>
    </div>,
    document.body,
  );

  return (
    <>
      <button type="button" className={className} style={style} onClick={() => setAberto(true)} data-testid="abrir-ips-saida">IPs de saída</button>
      {popup}
    </>
  );
}

function Linha({ n }: { n: NumeroSaida }) {
  const c = COR_SAIDA[n.saida];
  return (
    <li className="flex min-w-0 items-center gap-2.5 py-2.5" style={{ borderTop: "1px solid var(--border)" }} data-testid="linha-ip-saida" data-saida={n.saida}>
      <span aria-hidden className="shrink-0 rounded-full" style={{ width: 10, height: 10, background: c.ponto }} />
      <div className="min-w-0 flex-1">
        <div className="text-[13.5px] font-bold [overflow-wrap:anywhere]">{n.dono}</div>
        <div className="text-[12px] [overflow-wrap:anywhere]" style={{ color: "var(--muted)" }}>
          {n.numero} • {n.status === "CONECTADO" ? `conectado há ${ha(n.conectadoEm)}` : n.status.toLowerCase()}{n.trocando ? " • trocando de IP" : ""}
        </div>
      </div>
      <span className="max-w-[42%] shrink-0 rounded-full px-2.5 py-0.5 text-center text-[12px] font-bold [overflow-wrap:anywhere]" style={{ background: c.fundo, color: c.texto }} title={n.rotulo}>
        <span className="sm:hidden">{n.saida === "plataforma" ? "Plataforma" : n.saida === "gestor" ? "WhatsApp" : n.saida === "vps" ? "VPS" : "Aguardando"}</span>
        <span className="hidden sm:inline">{NOME_SAIDA[n.saida]}</span>
      </span>
    </li>
  );
}
