"use client";

// Lista "Importações em andamento" no fim da tela Leads: uma linha por pacote com o total da lista, quanto já está liberado para campanhas,
// quanto falta testar no WhatsApp, o descarte e o tempo que falta, com barra de progresso. A lista some quando a importação termina.
// Sem barra de rolagem: o que não couber em uma linha usa até 2 linhas. Sem conexão com o WhatsApp: popup com OK para continuar.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import PopupPorCima from "@/components/app/PopupPorCima";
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

/** Colunas da linha compacta (computador): pacote | liberados | falta | descartados | total | tempo | progresso */
const COLUNAS = "lg:grid-cols-[minmax(0,1.5fr)_70px_70px_minmax(0,1.1fr)_70px_minmax(0,1.5fr)_minmax(120px,1.2fr)]";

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

  // O aviso aparece uma vez por sessão para cada importação pausada (OK = ciente). A importação continua sozinha quando o WhatsApp conectar.
  const jaVisto = (id: string) => { try { return sessionStorage.getItem(`imp-pausa-visto:${id}`) === "1"; } catch { return false; } };
  const pausada = itens.find((i) => i.pausada && !dispensados.has(i.id) && !jaVisto(i.id));
  const confirmar = () => {
    if (!pausada) return;
    try { sessionStorage.setItem(`imp-pausa-visto:${pausada.id}`, "1"); } catch { /* sem armazenamento: só nesta tela */ }
    setDispensados((d) => new Set(d).add(pausada.id));
  };

  if (!itens.length) return null;
  return (
    <section className="card p-3 mt-3" data-testid="importacoes-andamento" aria-label="Importações em andamento">
      <h2 className="font-display font-bold text-[14px]">Importações em andamento <span className="help">({itens.length})</span></h2>
      <p className="help">Os leads com WhatsApp confirmado já ficam liberados para campanhas; os outros números ainda estão na fila de teste. A linha some quando a importação termina.</p>
      {/* Cabeçalho único (só no computador): as linhas abaixo seguem as mesmas colunas */}
      <div className={`hidden lg:grid ${COLUNAS} gap-x-3 px-2.5 mt-2 help !text-[10.5px]`} aria-hidden="true">
        <span>Pacote</span><span>Liberados</span><span>Falta testar</span><span>Descartados</span><span>Total</span><span>Tempo que falta</span><span>Progresso</span>
      </div>
      <ul className="mt-1 grid gap-1.5">
        {itens.map((i) => {
          const tempo = i.pausada ? "Pausada: sem conexão com o WhatsApp" : i.naFila ? `Na fila · ${i.estimativa.texto}` : i.estimativa.texto;
          const desc = textoDescarte(i.detalhe);
          return (
            <li key={i.id} className="rounded-lg px-2.5 py-2" style={{ border: "1px solid var(--border)", background: "var(--surface-3)" }} data-testid="importacao-linha" data-pacote={i.pacote}>
              {/* Computador: tudo em uma linha de colunas; celular: nome + % no topo, barra, e os números em até 2 linhas */}
              <div className={`grid grid-cols-1 ${COLUNAS} gap-x-3 gap-y-1 items-center text-[12px]`}>
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <b className="text-[13px] leading-tight line-clamp-2 min-w-0" data-testid="imp-pacote">{i.pacote}</b>
                  <b className="lg:hidden tabular-nums shrink-0" data-testid="imp-pct-cel">{i.pct}%</b>
                </div>
                <span className="hidden lg:block font-bold tabular-nums" style={{ color: "var(--primary)" }} data-testid="imp-liberados">{n(i.liberados)}</span>
                <span className="hidden lg:block font-bold tabular-nums" data-testid="imp-faltam">{n(i.faltam)}</span>
                <span className="hidden lg:block min-w-0" data-testid="imp-descartados"><b className="tabular-nums">{n(i.descartados)}</b>{desc ? <span className="help !text-[10.5px] leading-tight line-clamp-2 block">{desc}</span> : null}</span>
                <span className="hidden lg:block tabular-nums" data-testid="imp-total">{n(i.totalLista)}</span>
                <span className="hidden lg:block line-clamp-2 leading-tight min-w-0" style={i.pausada ? { color: "#9e1d2f", fontWeight: 600 } : undefined} data-testid="imp-tempo">{tempo}</span>
                <div className="flex items-center gap-2 min-w-0">
                  <div className="h-2 rounded-full overflow-hidden flex-1" style={{ background: "var(--border)" }} role="progressbar" aria-valuenow={i.pct} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full rounded-full" style={{ width: `${i.pct}%`, background: "var(--primary)", transition: "width .5s ease" }} />
                  </div>
                  <b className="hidden lg:block tabular-nums w-[34px] text-right" data-testid="imp-pct">{i.pct}%</b>
                </div>
                {/* Só no celular: números em texto corrido (até 2 linhas) e o tempo */}
                <p className="lg:hidden leading-snug line-clamp-2 text-[11.5px]">
                  <b style={{ color: "var(--primary)" }}>{n(i.liberados)}</b> liberados · <b>{n(i.faltam)}</b> faltam · <b>{n(i.descartados)}</b> descartados{desc ? ` (${desc})` : ""} · {n(i.totalLista)} no total
                </p>
                <p className="lg:hidden help !text-[11px] leading-snug line-clamp-2" style={i.pausada ? { color: "#9e1d2f", fontWeight: 600 } : undefined}>{tempo}</p>
              </div>
            </li>
          );
        })}
      </ul>
      {pausada && (
        <PopupPorCima rotulo="Sem conexão com o WhatsApp" testid="popup-sem-conexao" onFechar={confirmar}>
          <div className="card p-4 w-full max-w-[360px] text-center" role="alertdialog" aria-describedby="popup-sem-conexao-texto">
            <h3 className="font-display font-bold text-[15px]" style={{ color: "#9e1d2f" }}>Sem conexão com o WhatsApp</h3>
            <p id="popup-sem-conexao-texto" className="text-[13px] mt-2">
              A importação do pacote <b>{pausada.pacote}</b> está parada porque o WhatsApp não está conectado. Nada foi perdido: os {n(pausada.liberados)} leads já testados continuam liberados e os {n(pausada.faltam)} que faltam esperam.
            </p>
            <p className="help mt-1.5">Conecte o WhatsApp (menu WhatsApp): a importação continua sozinha, de onde parou, assim que ele estiver conectado.</p>
            <button type="button" className="btn-primary w-full mt-3" autoFocus data-testid="popup-sem-conexao-ok" onClick={confirmar}>OK</button>
          </div>
        </PopupPorCima>
      )}
    </section>
  );
}
