// Marcas de entrega nas mensagens enviadas (decisão #288): ✓ enviada (e as antigas, sem informação), ✓✓ entregue, ✓✓ azul = lida.
// Usado nas Conversas IA e no histórico do SDR.
export function Marcas({ n }: { n: number }) {
  const lida = n >= 3, entregue = n >= 2;
  return <span className="ml-1 font-bold" style={{ color: lida ? "#34b7f1" : "#8696a0" }} data-testid="marcas-entrega" data-entrega={lida ? "lida" : entregue ? "entregue" : "enviada"}
    aria-label={lida ? "Lida" : entregue ? "Entregue" : "Enviada"}>{entregue ? "✓✓" : "✓"}</span>;
}
