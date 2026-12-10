"use client";

// Tela "Sistema em atualização" (decisão #103): fica por cima de tudo e impede qualquer ação. O visual está em MaintenanceScreen.
// Confere a cada 3 s o andamento da atualização. Quando a manutenção termina, a barra completa os 100 % (e todas as etapas acendem)
// e só depois, após uma pausa para dar para ver, recarrega a página e volta para a tela principal (o texto do chat do suporte fica guardado).
import { useEffect, useState } from "react";
import MaintenanceScreen from "@/components/app/MaintenanceScreen";

// Quanto tempo a tela fica mostrando 100 % antes de sair
const PAUSA_100_MS = 3_000;
// A barra sobe de 1 em 1 %, nunca passando do ponto real informado pelo atualizar.sh (um passo a cada 70 ms)
const PASSO_MS = 70;

export default function TelaManutencao({ dispensar }: { dispensar?: { rotulo: string; acao: () => void } }) {
  const [alvo, setAlvo] = useState<number | null>(null); // ponto real da atualização
  const [progresso, setProgresso] = useState<number | null>(null); // o que a barra mostra (sobe de 1 em 1 %)
  const [terminou, setTerminou] = useState(false);
  // Sobe 1 % por vez até alcançar o ponto real; sem ponto real, não mostra porcentagem
  useEffect(() => {
    if (alvo === null) { setProgresso(null); return; }
    const t = setInterval(() => setProgresso((v) => { const atual = v ?? 0; return atual < alvo ? atual + 1 : atual; }), PASSO_MS);
    return () => clearInterval(t);
  }, [alvo]);
  // Terminou: só recarrega depois que a barra chegou nos 100 % e ficou um tempo à vista
  useEffect(() => {
    if (terminou && progresso === 100) { const t = setTimeout(() => window.location.reload(), PAUSA_100_MS); return () => clearTimeout(t); }
  }, [terminou, progresso]);
  useEffect(() => {
    let vivo = true;
    let fim = false;
    const ver = async () => {
      const r = await fetch("/api/manutencao", { cache: "no-store" }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
      if (!vivo || !r) return;
      if (r.manutencao === false) {
        if (!fim) { fim = true; setTerminou(true); setAlvo(100); }
        return;
      }
      if (fim) return;
      setAlvo(typeof r.progresso === "number" ? r.progresso : null);
    };
    void ver();
    const t = setInterval(ver, 3_000);
    return () => { vivo = false; clearInterval(t); };
  }, []);
  return <MaintenanceScreen progresso={progresso} dispensar={dispensar} />;
}
