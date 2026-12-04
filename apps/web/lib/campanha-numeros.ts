// Número(s) de WhatsApp usado(s) em cada campanha (pedido do dono, 04/12/2026; decisão #278).
// `Campanha.sessoes` guarda os ids dos números escolhidos (rodízio, decisão #79); vazio = o número principal (id = id do usuário).
import { formatarTelefone } from "@/lib/telefone";

type Sessao = { id: string; apelido: string; numero: string | null };

/** Texto de cada número da campanha: "+55 (11) 93284-9999" (e o apelido, se houver). Sem número lido ainda: "WhatsApp principal". */
export function numerosDaCampanha(sessoes: string[], usuarioId: string, todas: Sessao[]): string[] {
  const ids = sessoes.length ? sessoes : [usuarioId];
  return ids.map((id) => {
    const s = todas.find((x) => x.id === id);
    const nome = id === usuarioId ? "WhatsApp principal" : "WhatsApp";
    if (!s) return nome;
    const apelido = s.apelido.trim();
    if (s.numero) return `${formatarTelefone(s.numero)}${apelido ? ` (${apelido})` : ""}`;
    return apelido ? `${nome} — ${apelido}` : nome;
  });
}
