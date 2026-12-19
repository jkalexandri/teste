"use client";

// "Como qualificar os leads" na tela Recepção (decisão #452; antes ficava em Dados da empresa). Vale para todos os produtos.
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import CampoTextoGrande from "@/components/app/CampoTextoGrande";
import { salvarComoQualificar } from "../actions";

export default function ComoQualificar({ inicial, max, sugestao, podeEditar }: { inicial: string; max: number; sugestao: string; podeEditar: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  return (
    <form data-testid="como-qualificar"
      onSubmit={(e) => {
        e.preventDefault();
        const texto = String(new FormData(e.currentTarget).get("comoQualificar") ?? "");
        iniciar(async () => { const r = await salvarComoQualificar(texto); toast(r.mensagem, r.ok ? "ok" : "erro"); if (r.ok) router.refresh(); });
      }}>
      <fieldset disabled={!podeEditar || pendente} className="min-w-0">
        <CampoTextoGrande id="rec-qualificar" name="comoQualificar" rotulo="Como qualificar os leads" valorInicial={inicial} maxLength={max} sugestao={sugestao || undefined}
          placeholder="Ex.: pergunte o bairro, o valor que pretende investir e quando quer se mudar."
          ajuda="Orientação que a IA segue em todas as conversas, na recepção e em todos os produtos. Vazio = critério geral (interesse, prazo e orçamento)." />
      </fieldset>
      <p className="help mt-1">Vale para todos os produtos. Vazio = a IA usa o critério geral (interesse, prazo e orçamento).</p>
      {podeEditar && <div className="flex justify-end mt-2"><button type="submit" className="btn-ghost" disabled={pendente} data-testid="salvar-como-qualificar">{pendente ? "Salvando…" : "Salvar"}</button></div>}
    </form>
  );
}
