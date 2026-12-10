"use client";

// Lista "Importações em andamento" no fim da tela Leads: uma linha por pacote com o total da lista, quanto já está liberado para campanhas,
// quanto falta testar no WhatsApp, o descarte e o tempo que falta, com barra de progresso. A lista some quando a importação termina.
// Sem barra de rolagem: o que não couber em uma linha usa até 2 linhas. Sem conexão com o WhatsApp: popup com OK para continuar.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import PopupPorCima from "@/components/app/PopupPorCima";
import { retomarImportacao } from "./actions";
import type { ItemImportacao } from "@/lib/importacoes-painel";

const n = (v: number) => v.toLocaleString("pt-BR");

/** Texto do descarte (1 a 2 linhas): só o que existe */
function textoDescarte(d: ItemImportacao["detalhe"]) {
  const p: string[] = [];
  if (d.semWhatsapp) p.push(`${n(d.semWhatsapp)} sem WhatsApp`);
  if (d.invalidos) p.push(`${n(d.invalidos)} inválidos`);
  if (d.repetidos) p.push(`${n(d.repetidos)} repetidos`);
  if (d.acimaDoLimite) p.push(`${n(d.acimaDoLimite)} acima do limite`);
  return p.join(" • ");
}

/** Número grande com a etiqueta embaixo (e uma linha de detalhe opcional, até 2 linhas) */
function Numero({ rotulo, valor, detalhe, cor, testid }: { rotulo: string; valor: string; detalhe?: string; cor?: string; testid: string }) {
  return (
    <div className="min-w-0 rounded-lg px-2.5 py-2" style={{ background: "var(--surface-2, #fff)", border: "1px solid var(--border)" }} data-testid={testid}>
      <div className="font-display font-bold text-[20px] leading-none tabular-nums" style={cor ? { color: cor } : undefined}>{valor}</div>
      <div className="help !text-[11px] leading-tight mt-1">{rotulo}</div>
      {detalhe ? <div className="help !text-[10.5px] leading-tight line-clamp-2 mt-0.5">{detalhe}</div> : null}
    </div>
  );
}

export default function ImportacoesEmAndamento({ inicial }: { inicial: ItemImportacao[] }) {
  const router = useRouter();
  const toast = useToast();
  const nomes = useRef(new Map(inicial.map((i) => [i.id, i.pacote])));
  const [itens, setItens] = useState(inicial);
  const [dispensados, setDispensados] = useState<Set<string>>(new Set()); // pausas já confirmadas (OK) e ainda não refletidas pelo servidor
  const ultimo = useRef(inicial.reduce((s, i) => s + i.liberados, 0) + "|" + inicial.map((i) => i.id).join());

  useEffect(() => {
    let vivo = true;
    let t: ReturnType<typeof setTimeout>;
    const ler = async () => {
      try {
        const r = await fetch("/api/importacoes/painel", { cache: "no-store" });
        if (r.ok && vivo) {
          const j = (await r.json()) as { itens: ItemImportacao[] };
          // Sumiu da lista = terminou: avisa
          for (const [id, nome] of nomes.current) if (!j.itens.some((i) => i.id === id)) { toast(`Importação do pacote “${nome}” terminou. Os leads já estão na sua lista.`, "ok"); nomes.current.delete(id); }
          for (const i of j.itens) nomes.current.set(i.id, i.pacote);
          setItens(j.itens);
          setDispensados((d) => new Set([...d].filter((id) => j.itens.some((i) => i.id === id && i.pausada))));
          // Entrou lead novo ou a importação terminou: atualiza a lista de leads
          const marca = j.itens.reduce((s, i) => s + i.liberados, 0) + "|" + j.itens.map((i) => i.id).join();
          if (marca !== ultimo.current) { ultimo.current = marca; router.refresh(); }
        }
      } catch { /* tenta de novo */ }
      if (vivo) t = setTimeout(ler, 4000);
    };
    t = setTimeout(ler, 4000);
    return () => { vivo = false; clearTimeout(t); };
  }, [router, toast]);

  const pausada = itens.find((i) => i.pausada && !dispensados.has(i.id));
  const confirmar = async () => {
    if (!pausada) return;
    setDispensados((d) => new Set(d).add(pausada.id));
    await retomarImportacao(pausada.id);
  };

  if (!itens.length) return null;
  return (
    <section className="card p-3 mt-3" data-testid="importacoes-andamento" aria-label="Importações em andamento">
      <h2 className="font-display font-bold text-[14px]">Importações em andamento <span className="help">({itens.length})</span></h2>
      <p className="help">Os leads com WhatsApp confirmado já ficam liberados para campanhas; os outros números ainda estão na fila de teste. A linha some quando a importação termina.</p>
      <ul className="mt-2 grid gap-2">
        {itens.map((i) => (
          <li key={i.id} className="rounded-xl p-3" style={{ border: "1px solid var(--border)", background: "var(--surface-3)" }} data-testid="importacao-linha" data-pacote={i.pacote}>
            {/* Topo: nome do pacote e o tempo que falta (até 2 linhas cada) */}
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <div className="min-w-0 flex-1 basis-[180px]" data-testid="imp-pacote">
                <div className="help !text-[10.5px] leading-tight">Pacote</div>
                <div className="font-display font-bold text-[15px] leading-tight line-clamp-2">{i.pacote}</div>
              </div>
              <div className="min-w-0 flex-1 basis-[180px] sm:text-right" data-testid="imp-tempo">
                <div className="help !text-[10.5px] leading-tight">Tempo que falta</div>
                <div className="font-bold text-[13px] leading-tight line-clamp-2" style={i.pausada ? { color: "#9e1d2f" } : undefined}>{i.pausada ? "Pausada: sem conexão com o WhatsApp" : i.estimativa.texto}</div>
                {i.naFila && !i.pausada ? <div className="help !text-[10.5px] leading-tight line-clamp-2">Na fila: outra importação sua vem antes</div> : null}
              </div>
            </div>
            {/* Barra grossa com o percentual */}
            <div className="flex items-center gap-2 mt-2.5">
              <div className="h-3 rounded-full overflow-hidden flex-1" style={{ background: "var(--border)" }} role="progressbar" aria-valuenow={i.pct} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full rounded-full" style={{ width: `${i.pct}%`, background: "var(--primary)", transition: "width .5s ease" }} />
              </div>
              <span className="text-[13px] font-bold tabular-nums w-[38px] text-right" data-testid="imp-pct">{i.pct}%</span>
            </div>
            {/* Quatro números grandes */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 mt-2.5">
              <Numero testid="imp-liberados" rotulo="Liberados para campanhas" valor={n(i.liberados)} cor="var(--primary)" />
              <Numero testid="imp-faltam" rotulo="Falta testar" valor={n(i.faltam)} />
              <Numero testid="imp-descartados" rotulo="Descartados" valor={n(i.descartados)} detalhe={textoDescarte(i.detalhe)} />
              <Numero testid="imp-total" rotulo="Total da lista" valor={n(i.totalLista)} />
            </div>
          </li>
        ))}
      </ul>
      {pausada && (
        <PopupPorCima rotulo="Sem conexão com o WhatsApp" testid="popup-sem-conexao" onFechar={confirmar}>
          <div className="card p-4 w-full max-w-[360px] text-center" role="alertdialog" aria-describedby="popup-sem-conexao-texto">
            <h3 className="font-display font-bold text-[15px]" style={{ color: "#9e1d2f" }}>Sem conexão com o WhatsApp</h3>
            <p id="popup-sem-conexao-texto" className="text-[13px] mt-2">
              A importação do pacote <b>{pausada.pacote}</b> parou porque o seu WhatsApp não está conectado. Nada foi perdido: os {n(pausada.liberados)} leads já testados continuam liberados e os {n(pausada.faltam)} que faltam esperam.
            </p>
            <p className="help mt-1.5">Reconecte o WhatsApp (menu WhatsApp) e clique em OK: a importação continua de onde parou.</p>
            <button type="button" className="btn-primary w-full mt-3" autoFocus data-testid="popup-sem-conexao-ok" onClick={confirmar}>OK</button>
          </div>
        </PopupPorCima>
      )}
    </section>
  );
}
