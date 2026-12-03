"use client";

import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { excluirRascunho } from "./actions";

export default function BotaoExcluirRascunho({ id }: { id: string }) {
  const toast = useToast();
  const router = useRouter();
  return (
    <button className="btn-ghost" onClick={async () => {
      if (!confirm("Excluir este rascunho? Leads vindos do FilaPro voltam para lá.")) return;
      const r = await excluirRascunho(id);
      toast(r.mensagem, r.ok ? "ok" : "erro");
      if (r.ok) router.refresh();
    }}>Excluir</button>
  );
}
