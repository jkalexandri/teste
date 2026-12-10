"use client";

// Acompanha a importação de leads com teste de WhatsApp (decisão #213): barra de progresso enquanto o serviço testa os números
// e, no fim, o relatório (quantos entraram, quantos ficaram de fora e por quê), com o download dos que não têm WhatsApp.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import PopupPorCima from "@/components/app/PopupPorCima";

type Estado = {
  status: "VERIFICANDO" | "CONCLUIDA" | "ERRO";
  total: number; verificados: number; invalidos: number; erro: string | null; /** Fila ou teto diário de testes (Módulo 5, A3) */ aviso?: string | null;
  /** Estimativa de tempo (só em andamento): o popup explica quando a lista passa do teto diário de testes */
  estimativa?: { novos: number; excedeTeto: boolean; dias: number; concluiEm: string | null; texto: string } | null; liberados?: number; pausada?: boolean;
  resultado: null | { salvos: number; semWhatsapp: number; jaEram: number; repetidosNaLista: number; deOutroUsuario: number; acimaDoLimite: number; limite: string | null; temLista: boolean; idsNovos?: string[] };
};

export function textoRelatorio(e: Estado) {
  const r = e.resultado;
  if (!r) return "";
  const partes = [`${r.salvos.toLocaleString("pt-BR")} ${r.salvos === 1 ? "lead importado" : "leads importados"}`];
  if (r.semWhatsapp) partes.push(`${r.semWhatsapp.toLocaleString("pt-BR")} sem WhatsApp (não importados)`);
  if (e.invalidos) partes.push(`${e.invalidos.toLocaleString("pt-BR")} com número inválido`);
  if (r.jaEram) partes.push(`${r.jaEram.toLocaleString("pt-BR")} já estavam na sua lista`);
  if (r.repetidosNaLista) partes.push(`${r.repetidosNaLista.toLocaleString("pt-BR")} repetidos ignorados`);
  if (r.deOutroUsuario) partes.push(`${r.deOutroUsuario.toLocaleString("pt-BR")} já cadastrados por outro usuário da empresa`);
  if (r.acimaDoLimite) partes.push(`${r.acimaDoLimite.toLocaleString("pt-BR")} não couberam no ${r.limite ?? "limite"}`);
  return partes.join(" • ");
}

export default function ProgressoImportacao({ id, aoFechar, reaberta = false, aoConcluir }: { id: string; aoFechar: () => void; reaberta?: boolean; aoConcluir?: (r: { salvos: number; idsNovos: string[] }) => void }) {
  const router = useRouter();
  const toast = useToast();
  const [e, setE] = useState<Estado | null>(null);
  // Popup de estimativa (uma vez por importação nova): a lista não cabe no que resta do teto de hoje
  const [popup, setPopup] = useState<Estado["estimativa"] | null>(null);
  const popupVisto = useRef(false);
  // Reaberta (o usuário voltou à tela): só avisa se viu o andamento terminar agora, para não repetir o aviso a cada visita
  const avisou = useRef(false);
  const viuAndamento = useRef(false);

  useEffect(() => {
    let vivo = true;
    let t: ReturnType<typeof setTimeout>;
    const ler = async () => {
      try {
        const r = await fetch(`/api/importacoes/${id}`, { cache: "no-store" });
        if (r.ok) {
          const j = (await r.json()) as Estado;
          if (!vivo) return;
          setE(j);
          if (!popupVisto.current && !reaberta && j.status === "VERIFICANDO" && j.estimativa && !j.pausada) {
            popupVisto.current = true;
            if (j.estimativa.excedeTeto) setPopup(j.estimativa);
          }
          if (j.status === "VERIFICANDO") viuAndamento.current = true;
          if (j.status !== "VERIFICANDO") {
            if (!avisou.current) {
              avisou.current = true;
              if (reaberta && !viuAndamento.current) return;
              router.refresh();
              if (j.status === "CONCLUIDA") aoConcluir?.({ salvos: j.resultado?.salvos ?? 0, idsNovos: j.resultado?.idsNovos ?? [] });
              toast(j.status === "CONCLUIDA" ? textoRelatorio(j) : (j.erro ?? "A importação não foi concluída."), j.status === "CONCLUIDA" && (j.resultado?.salvos ?? 0) > 0 ? "ok" : "erro");
            }
            return;
          }
        }
      } catch { /* tenta de novo */ }
      if (vivo) t = setTimeout(ler, 1200);
    };
    void ler();
    return () => { vivo = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, router, toast, reaberta]);

  const janela = popup && (
    <PopupPorCima rotulo="Sua lista entrou na fila de validação" testid="popup-estimativa" onFechar={() => setPopup(null)}>
      <div className="card p-4 w-full max-w-[380px] text-center" role="alertdialog" aria-describedby="popup-estimativa-texto">
        <h3 className="font-display font-bold text-[15px]">Sua lista entrou na fila de validação</h3>
        <div id="popup-estimativa-texto" className="text-[13px] mt-2 grid gap-1.5">
          <p><b>{popup.novos.toLocaleString("pt-BR")}</b> números ainda vão ser testados no WhatsApp. Só depois de testado cada número é liberado no sistema (se não tiver WhatsApp, ele não entra).</p>
          <p data-testid="estimativa-tempo">Tempo estimado: <b>{popup.texto}</b>.</p>
          <p className="help">Por quê: o WhatsApp só deixa testar cerca de 500 números novos por dia em cada número. Passar disso parece comportamento automático e pode bloquear a sua conta. Por isso o teste continua sozinho nos dias seguintes.</p>
          <p className="help">Os leads com WhatsApp confirmado já ficam liberados para campanhas aos poucos. Acompanhe no fim da tela Leads; pode sair desta tela, a importação continua.</p>
        </div>
        <button type="button" className="btn-primary w-full mt-3" autoFocus data-testid="popup-estimativa-ok" onClick={() => setPopup(null)}>OK</button>
      </div>
    </PopupPorCima>
  );
  if (!e) return <div className="rounded-lg p-2.5 mt-2 text-[12px]" style={{ background: "var(--surface-3)", border: "1px solid var(--border)" }} data-testid="importacao-iniciando">Iniciando…</div>;
  // Lista longa (passa do teto do dia): a tela de importação fica livre; o andamento segue na lista do fim da tela Leads
  if (e.status === "VERIFICANDO" && (e.pausada || e.estimativa?.excedeTeto || e.aviso?.startsWith("Limite de testes")) && !popup) { queueMicrotask(aoFechar); return null; }
  const pct = e.total ? Math.min(100, Math.round((e.verificados / e.total) * 100)) : 0;
  if (e.status === "VERIFICANDO") {
    return (
      <div className="rounded-lg p-2.5 mt-2 text-[12px]" style={{ background: "var(--surface-3)", border: "1px solid var(--border)" }} data-testid="importacao-andamento" role="status">
        <b>Verificando o WhatsApp dos números…</b>
        <div className="h-1.5 rounded-full overflow-hidden mt-1.5" style={{ background: "var(--border)" }}><div className="h-full rounded-full" style={{ width: `${pct}%`, background: "var(--primary)", transition: "width .5s ease" }} /></div>
        <span data-testid="importacao-contagem">{e.verificados.toLocaleString("pt-BR")} de {e.total.toLocaleString("pt-BR")} ({pct}%)</span>
        {e.aviso && <p className="text-[12px] mt-1 font-semibold" style={{ color: "#8a5a00" }} data-testid="importacao-aviso">{e.aviso}</p>}
        <p className="help mt-1">Só entram como leads os números que têm WhatsApp, e entram aos poucos. Pode sair desta tela: a importação continua e o andamento aparece no fim da tela Leads.</p>
        {janela}
      </div>
    );
  }
  const ok = e.status === "CONCLUIDA";
  const salvos = e.resultado?.salvos ?? 0;
  return (
    <div className="rounded-lg p-2.5 mt-2 text-[12px]" role="status" data-testid="importacao-relatorio"
      style={{ background: ok && salvos > 0 ? "var(--primary-soft)" : "#fff1f1", color: ok && salvos > 0 ? undefined : "#9e1d2f" }}>
      <b className="block mb-0.5">{ok ? (salvos > 0 ? "Importação concluída" : "Nenhum lead foi importado") : "A importação não foi concluída"}</b>
      <span data-testid="importacao-resumo">{ok ? textoRelatorio(e) : e.erro}</span>
      <div className="flex flex-wrap gap-2 mt-2">
        {ok && e.resultado?.temLista && <a className="btn-ghost !py-1 !px-2 !text-[11px]" href={`/api/importacoes/${id}/nao-importados`} data-testid="baixar-sem-whatsapp">Baixar os {e.resultado.semWhatsapp.toLocaleString("pt-BR")} sem WhatsApp (planilha)</a>}
        <button type="button" className="btn-ghost !py-1 !px-2 !text-[11px]" onClick={aoFechar}>Fechar</button>
      </div>
    </div>
  );
}
