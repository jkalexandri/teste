// Número(s) de WhatsApp usado(s) em cada campanha (pedido do dono, 04/12/2026; decisão #278).
// `Campanha.sessoes` guarda os ids dos números escolhidos (rodízio, decisão #79); vazio = o número principal (id = id do usuário).

type Sessao = { id: string; apelido: string; numero: string | null; ultimoNumero?: string | null; status?: string };

/** Número compacto no modelo do dono (decisão #278): "+55 11 9.3284-9999" (cabe na linha da tabela). Fora do padrão brasileiro: "+dígitos". */
export function numeroCompacto(digitos: string) {
  const m = digitos.match(/^55(\d{2})(9?)(\d{4})(\d{4})$/);
  return m ? `+55 ${m[1]} ${m[2] ? `${m[2]}.` : ""}${m[3]}-${m[4]}` : `+${digitos}`;
}

/** Número de cada WhatsApp da campanha, sem limite próprio, até 10 (rodízio, decisão #79). Sem número lido ainda: "WhatsApp principal"/"WhatsApp". */
export function numerosDaCampanha(sessoes: string[], usuarioId: string, todas: Sessao[]): string[] {
  const ids = (sessoes.length ? sessoes : [usuarioId]).slice(0, 10);
  return ids.map((id) => {
    const s = todas.find((x) => x.id === id);
    const n = s?.numero ?? s?.ultimoNumero; // desconectado: usa o último número conhecido (decisão #414)
    if (n) return numeroCompacto(n);
    return id === usuarioId ? "WhatsApp principal" : "WhatsApp";
  });
}

/** Para cada WhatsApp da campanha (mesma ordem de numerosDaCampanha): true = está desconectado agora. */
export function numerosDesconectados(sessoes: string[], usuarioId: string, todas: Sessao[]): boolean[] {
  const ids = (sessoes.length ? sessoes : [usuarioId]).slice(0, 10);
  return ids.map((id) => todas.find((x) => x.id === id)?.status !== "CONECTADO");
}

export type NumeroAnterior = { texto: string; em: string; /** true = foi excluído da campanha (e não só trocado) */ excluido: boolean };

/** Números que já saíram da campanha em trocas (do mais novo para o mais antigo). Lê o JSON gravado, ignorando o que vier malformado. */
export function numerosAnteriores(json: unknown): NumeroAnterior[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((x) => {
    const o = x as { numero?: unknown; em?: unknown; tipo?: unknown };
    return typeof o?.numero === "string" && o.numero && typeof o?.em === "string" ? [{ texto: numeroCompacto(o.numero), em: o.em, excluido: o.tipo === "excluido" }] : [];
  });
}
