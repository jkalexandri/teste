"use client";

// Tela "Sistema em atualização" (decisão #103): fica por cima de tudo e impede qualquer ação. O visual está em MaintenanceScreen.
// Confere a cada 3 s o andamento da atualização; quando a manutenção termina, recarrega a página e volta para a tela principal
// (o texto do chat do suporte fica guardado).
import { useEffect, useState } from "react";
import MaintenanceScreen from "@/components/app/MaintenanceScreen";

export default function TelaManutencao({ dispensar }: { dispensar?: { rotulo: string; acao: () => void } }) {
  const [progresso, setProgresso] = useState<number | null>(null);
  useEffect(() => {
    let vivo = true;
    const ver = async () => {
      const r = await fetch("/api/manutencao", { cache: "no-store" }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
      if (!vivo || !r) return;
      if (r.manutencao === false) { window.location.reload(); return; }
      setProgresso(typeof r.progresso === "number" ? r.progresso : null);
    };
    void ver();
    const t = setInterval(ver, 3_000);
    return () => { vivo = false; clearInterval(t); };
  }, []);
  return <MaintenanceScreen progresso={progresso} dispensar={dispensar} />;
}
