"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatarReais } from "@/lib/planos";
import { useToast } from "@/components/app/Toast";
import { cancelarPedido, confirmarPagamento } from "./actions";

type Pedido = {
  id: string; codigo: string; renovacao: boolean; status: "AGUARDANDO" | "PAGO" | "CANCELADO" | "EXPIRADO";
  planoNome: string; modulo: "INDIVIDUAL" | "EMPRESARIAL"; usuarios: number | null; valor: number; forma: string;
  nome: string; email: string; whatsapp: string; empresaNome: string | null;
  criadoEm: string; expiraEm: string; confirmadoEm: string | null;
};

const ROTULO = { AGUARDANDO: "Aguardando", PAGO: "Pago", CANCELADO: "Cancelado", EXPIRADO: "Expirado" } as const;
const COR = {
  AGUARDANDO: { background: "#fff7e0", color: "#8a5a00" },
  PAGO: { background: "var(--primary-soft)", color: "var(--primary-dark)" },
  CANCELADO: { background: "#ffeef0", color: "#9e1d2f" },
  EXPIRADO: { background: "#f1f3f2", color: "#5b6b62" },
} as const;
const FILTROS = ["AGUARDANDO", "PAGO", "EXPIRADO", "CANCELADO", "TODOS"] as const;

const data = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default function ListaPedidos({ pedidos, busca, contagens, temMais, proximo }: { pedidos: Pedido[]; busca: string; contagens: Record<string, number>; temMais: boolean; proximo: number }) {
  const router = useRouter();
  const toast = useToast();
  const [filtro, setFiltro] = useState<(typeof FILTROS)[number]>("AGUARDANDO");
  const [pendente, iniciar] = useTransition();
  const [texto, setTexto] = useState(busca);
  const lista = filtro === "TODOS" ? pedidos : pedidos.filter((p) => p.status === filtro);

  function agir(fn: () => Promise<{ ok: boolean; mensagem: string }>, pergunta: string) {
    if (!window.confirm(pergunta)) return;
    iniciar(async () => {
      const r = await fn();
      toast(r.mensagem, r.ok ? "ok" : "erro");
      router.refresh();
    });
  }

  return (
    <div className="card p-3 mt-3">
      {/* Busca no banco (B1): código, nome, e-mail ou empresa */}
      <form className="flex gap-2 mb-2" onSubmit={(e) => { e.preventDefault(); router.push(texto.trim() ? `/pedidos?q=${encodeURIComponent(texto.trim())}` : "/pedidos"); }}>
        <input className="input !py-1.5 flex-1 max-w-[380px]" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar por código, nome, e-mail ou empresa" data-testid="busca-pedidos" />
        <button type="submit" className="btn-ghost !py-1.5">Buscar</button>
        {busca && <button type="button" className="btn-ghost !py-1.5" onClick={() => { setTexto(""); router.push("/pedidos"); }}>Limpar</button>}
      </form>
      <div className="flex flex-wrap gap-1.5">
        {FILTROS.map((f) => {
          const n = f === "TODOS" ? Object.values(contagens).reduce((a, b) => a + b, 0) : contagens[f] ?? 0;
          return (
            <button
              key={f}
              onClick={() => setFiltro(f)}
              className="px-2.5 py-1.5 rounded-full text-[11px] font-bold border"
              style={filtro === f ? { background: "var(--primary)", color: "#fff", borderColor: "var(--primary)" } : { borderColor: "var(--border)", background: "var(--surface)" }}
            >
              {f === "TODOS" ? "Todos" : ROTULO[f]} ({n})
            </button>
          );
        })}
      </div>
      {lista.length === 0 ? (
        <p className="text-[12px] mt-3" style={{ color: "var(--muted)" }}>Nenhum pedido neste filtro.</p>
      ) : (
        <div className="table-wrap mt-2">
          <table style={{ minWidth: 980 }}>
            <thead>
              <tr><th>Pedido</th><th>Data</th><th>Plano</th><th>Valor</th><th>Comprador</th><th>Status</th><th>Ações</th></tr>
            </thead>
            <tbody>
              {lista.map((p) => (
                <tr key={p.id}>
                  <td className="font-bold font-mono">
                    {p.codigo}
                    {p.renovacao && <span className="chip block mt-0.5 font-sans" style={{ background: "#eef2ff", color: "#3730a3" }}>Renovação</span>}
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>{data(p.criadoEm)}</td>
                  <td>
                    <b>{p.planoNome}</b>
                    <span className="block text-[11px]" style={{ color: "var(--muted)" }}>
                      {p.modulo === "EMPRESARIAL" ? `Business • ${p.usuarios ?? "—"} usuários` : "Individual"}
                    </span>
                  </td>
                  <td className="font-bold">{formatarReais(p.valor)}<span className="block text-[11px] font-semibold" style={{ color: "var(--muted)" }} data-testid="forma-pedido">{p.forma}</span></td>
                  <td>
                    <b>{p.nome}</b>
                    {p.empresaNome && <span className="block text-[11px]">{p.empresaNome}</span>}
                    <span className="block text-[11px]" style={{ color: "var(--muted)" }}>{p.email} • {p.whatsapp}</span>
                  </td>
                  <td>
                    <span className="chip" style={COR[p.status]}>{ROTULO[p.status]}</span>
                    {p.status === "AGUARDANDO" && <span className="block text-[11px] mt-0.5" style={{ color: "var(--muted)" }}>vence {data(p.expiraEm)}</span>}
                    {p.confirmadoEm && <span className="block text-[11px] mt-0.5" style={{ color: "var(--muted)" }}>em {data(p.confirmadoEm)}</span>}
                  </td>
                  <td>
                    {(p.status === "AGUARDANDO" || p.status === "EXPIRADO") && (
                      <div className="flex gap-1">
                        <button
                          className="btn-primary !py-1 !px-2 !text-[11px]"
                          disabled={pendente}
                          onClick={() => agir(() => confirmarPagamento(p.id), `Confirmar o pagamento de ${formatarReais(p.valor)} do pedido ${p.codigo}? A conta será criada e o acesso enviado para ${p.email}.`)}
                        >
                          Confirmar pagamento
                        </button>
                        <button
                          className="btn-ghost !py-1 !px-2 !text-[11px]"
                          disabled={pendente}
                          onClick={() => agir(() => cancelarPedido(p.id), `Cancelar o pedido ${p.codigo}?`)}
                        >
                          Cancelar
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {temMais && (
        <p className="text-[12px] mt-2" style={{ color: "var(--muted)" }}>
          Mostrando os mais recentes de cada status.{" "}
          <button className="underline font-bold" data-testid="ver-mais-pedidos" onClick={() => router.push(`/pedidos?${busca ? `q=${encodeURIComponent(busca)}&` : ""}mais=${proximo}`)}>Ver mais</button>
        </p>
      )}
    </div>
  );
}
