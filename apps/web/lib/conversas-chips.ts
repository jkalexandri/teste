// Conversas IA separadas por chip (pedido do dono, 04/12/2026; decisão #282).
// Quem tem mais de um WhatsApp vê abas "Todos | chip 1 | chip 2…": cada chip tem a sua cor e filtra as conversas do número.
import { numeroCompacto } from "./campanha-numeros";

/** Cores dos chips, na ordem dos números (o 1º é sempre o WhatsApp principal) */
export const CORES_CHIP = ["#0f9d58", "#7a4de8", "#e8710a", "#1a73e8", "#d6336c", "#0e9aa7"];

export type SessaoChip = { id: string; apelido: string; numero: string | null };
export type Chip = { id: string; rotulo: string; numero: string | null; cor: string; fundo: string; conversas: number; naoLidas: number };

/** Monta os chips do usuário. Menos de 2 números = sem abas (a tela fica como era). O principal tem id = id do usuário. */
export function montarChips(usuarioId: string, sessoes: SessaoChip[]): Chip[] {
  if (sessoes.length < 2) return [];
  const principal = sessoes.find((s) => s.id === usuarioId);
  const extras = sessoes.filter((s) => s.id !== usuarioId);
  const ordenadas = principal ? [principal, ...extras] : sessoes;
  return ordenadas.map((s, i) => {
    const cor = CORES_CHIP[i % CORES_CHIP.length]!;
    const base = s.id === usuarioId ? "WhatsApp principal" : `WhatsApp ${i + 1}`;
    return { id: s.id, rotulo: s.apelido && s.apelido.trim().toLowerCase() !== "principal" ? `${base} — ${s.apelido}` : base, numero: s.numero ? numeroCompacto(s.numero) : null, cor, fundo: `${cor}1f`, conversas: 0, naoLidas: 0 };
  });
}

/** Chip de uma conversa: sem número gravado = o principal (decisão #95) */
export const chipDaConversa = (sessaoId: string | null, usuarioId: string) => sessaoId ?? usuarioId;

/** Filtro do banco para o chip escolhido (vazio = todos). O principal também pega as conversas antigas sem número gravado. */
export function filtroDoChip(chipId: string, usuarioId: string) {
  if (!chipId) return null;
  return chipId === usuarioId ? { OR: [{ sessaoId: null }, { sessaoId: usuarioId }] } : { sessaoId: chipId };
}
