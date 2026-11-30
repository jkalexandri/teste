"use client";

// Recarrega os dados da tela (componentes do servidor) a cada N segundos, sem perder o que está aberto.
// Pausa com a aba escondida (economiza o servidor) e atualiza na hora quando a aba volta a ser vista (decisão #212).
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function AtualizarSozinho({ segundos }: { segundos: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden) router.refresh(); }, segundos * 1000);
    const aoVoltar = () => { if (!document.hidden) router.refresh(); };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", aoVoltar); };
  }, [router, segundos]);
  return null;
}
