// Peças comuns das duas telas de monitoramento do Super Admin (decisão #325).
import type { Farol } from "@/lib/monitor-plataforma";

export const COR_FAROL: Record<Farol, string> = { ok: "#16a34a", atencao: "#d99a00", critico: "#e5484d" };
export const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const usd = (v: number) => `US$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "America/Sao_Paulo" });

/** "hoje 03:30", "ontem 21:30" ou "05/12 03:30" (horário de Brasília). */
export function quandoCurto(iso: string | null, agora = new Date()): string | null {
  if (!iso) return null;
  const d = new Date(iso); const f = (x: Date) => x.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const hm = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  if (f(d) === f(agora)) return `hoje ${hm}`;
  if (f(d) === f(new Date(agora.getTime() - 86400_000))) return `ontem ${hm}`;
  return `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" })} ${hm}`;
}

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
