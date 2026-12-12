"use client";

// Data e hora de Brasília embaixo do e-mail, no topo (computador): "Sexta-feira, 11 de dezembro de 2026   |   22:27".
// Só aparece depois de carregar (evita diferença entre servidor e navegador) e se atualiza a cada 15 s.
import { useEffect, useState } from "react";

const TZ = "America/Sao_Paulo";

function formatar(d: Date) {
  const data = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(d);
  const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
  return { data: data.charAt(0).toUpperCase() + data.slice(1), hora };
}

export default function DataHora() {
  const [agora, setAgora] = useState<Date | null>(null);
  useEffect(() => {
    setAgora(new Date());
    const t = setInterval(() => setAgora(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);
  if (!agora) return <div className="text-[11px] h-[14px]" aria-hidden="true" />;
  const { data, hora } = formatar(agora);
  return (
    <div className="text-[11px] whitespace-nowrap" style={{ color: "var(--muted)" }} data-testid="data-hora">
      {data}<span className="mx-2" aria-hidden="true">|</span>{hora}
    </div>
  );
}
