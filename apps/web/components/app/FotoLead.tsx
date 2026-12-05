// Foto do perfil do WhatsApp do lead (decisão #283). Sem foto, mostra a inicial do nome (ou um ícone de pessoa).
export function FotoLead({ leadId, temFoto, nome, tamanho = 36, cor }: { leadId: string; temFoto: boolean; nome: string; tamanho?: number; /** Cor do chip (só aparece no celular das Conversas IA — decisão #285) */ cor?: string }) {
  const estilo = { width: tamanho, height: tamanho, minWidth: tamanho } as const;
  if (temFoto) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`/api/leads/${leadId}/foto`} alt="" loading="lazy" className="rounded-full object-cover shrink-0" style={estilo} data-testid="foto-lead" />;
  }
  const inicial = nome.trim().charAt(0).toUpperCase();
  return (
    <span className="foto-inicial rounded-full shrink-0 inline-flex items-center justify-center font-bold" aria-hidden
      style={{ ...estilo, background: "var(--primary-soft)", color: "var(--primary)", fontSize: tamanho * 0.42, ...(cor ? ({ "--cor-chip": cor, "--cor-chip-txt": "#fff" } as React.CSSProperties) : {}) }}>{inicial || "👤"}</span>
  );
}
