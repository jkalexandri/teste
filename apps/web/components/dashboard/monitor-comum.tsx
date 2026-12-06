// Peças comuns das duas telas de monitoramento do Super Admin (decisão #325).
import type { Farol } from "@/lib/monitor-plataforma";

export const COR_FAROL: Record<Farol, string> = { ok: "#16a34a", atencao: "#d99a00", critico: "#e5484d" };
export const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
/** Custo em dólar quando não há cotação configurada. */
export const brlUsd = (v: number) => `US$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const usd = (v: number) => `US$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "America/Sao_Paulo" });

/** Mini-gráfico de linha (sem biblioteca): recebe a série e a cor. */
export function Spark({ valores, cor, w = 150, h = 34 }: { valores: number[]; cor: string; w?: number; h?: number }) {
  const v = valores.length > 1 ? valores : [0, ...valores, 0];
  const mx = Math.max(...v), mn = Math.min(...v), r = mx - mn || 1;
  const pts = v.map((y, i) => `${((i * w) / (v.length - 1)).toFixed(1)},${(h - 2 - ((y - mn) / r) * (h - 6)).toFixed(1)}`).join(" ");
  return <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden><polyline points={pts} fill="none" stroke={cor} strokeWidth={2} strokeLinejoin="round" /></svg>;
}

export const rotuloEvento: Record<string, { texto: string; cor: string }> = {
  WHATSAPP: { texto: "WhatsApp", cor: "#d99a00" }, PAGAMENTOS: { texto: "Pagamento", cor: "#2563eb" }, SENHA: { texto: "Segurança", cor: "#d99a00" },
};
