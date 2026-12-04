"use client";

// Botão Pausar / Retomar da lista de Ações do SDR (decisão #270).
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { pausarAcao, retomarAcao } from "./controle";

export default function BotaoPausar({ id, status }: { id: string; status: "ATIVA" | "PAUSADA" }) {
  const router = useRouter();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const pausar = status === "ATIVA";
  const clicar = () => {
    if (pausar && !window.confirm("Pausar esta Ação? O SDR para de enviar e de responder os leads dela até você retomar.")) return;
    iniciar(async () => { const r = await (pausar ? pausarAcao(id) : retomarAcao(id)); toast(r.mensagem, r.ok ? "ok" : "erro"); router.refresh(); });
  };
  return <button type="button" className="btn-ghost" disabled={pendente} onClick={clicar} data-testid={pausar ? "pausar-acao" : "retomar-acao"}>{pausar ? "Pausar" : "Retomar"}</button>;
}
