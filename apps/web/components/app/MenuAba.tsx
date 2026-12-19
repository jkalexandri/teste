"use client";

// Menu em aba (PC, todos os perfis — pedido do dono em 19/12/2026; antes só o Super Admin): uma aba "MENU" presa ao topo que invade um pouco a tela.
// Passar o mouse (ou tocar/clicar, ou focar pelo teclado) abre a lista de grupos por cima do conteúdo, sem empurrar nada.
// Passar o mouse num grupo abre, ao lado, o quadro com as telas dele em colunas (ex.: Administrativo → Contas | Relatório | Financeiro).
// Tirar o mouse fecha tudo depois de um pequeno atraso, para não fechar sem querer ao ir de um quadro para o outro.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Building2, ChartColumn, ChevronRight, Layers, Lock, Repeat, Send, Settings, ShieldCheck, Users } from "@/components/icons";
import type { IconeMenu, ItemMenu } from "@/lib/menu";

const ATRASO_FECHAR_MS = 300;
/** Máximo de telas por coluna quando o grupo não tem subgrupos (a lista é repartida em colunas iguais) */
const MAX_POR_COLUNA = 6;
/** Título da coluna das telas sem subgrupo, quando o grupo também tem subgrupos (ex.: Administrativo → "Contas") */
const TITULO_SEM_SUBGRUPO: Record<string, string> = { Administrativo: "Contas" };
const ICONE_GRUPO: Record<string, ReactNode> = {
  Principal: <Layers size={17} />, Vendas: <Send size={17} />, Reativação: <Repeat size={17} />, Equipe: <Users size={17} />,
  Administrativo: <Building2 size={17} />, Configurações: <Settings size={17} />, Sistema: <ShieldCheck size={17} />,
};

type Coluna = { titulo?: string; itens: ItemMenu[] };
type Grupo = { nome: string; colunas: Coluna[]; qtd: number };

/** Monta os grupos na ordem do menu. O Dashboard fica fora: é um atalho direto no topo da lista. */
function montarGrupos(menu: ItemMenu[]): Grupo[] {
  const porGrupo = new Map<string, ItemMenu[]>();
  for (const i of menu) {
    if (i.href === "/dashboard") continue;
    porGrupo.set(i.grupo, [...(porGrupo.get(i.grupo) ?? []), i]);
  }
  return [...porGrupo.entries()].map(([nome, itens]) => {
    const subs = [...new Set(itens.map((i) => i.subgrupo).filter(Boolean))] as string[];
    let colunas: Coluna[];
    if (subs.length === 0) {
      // Sem subgrupos: reparte em colunas iguais (sem inventar títulos)
      const n = Math.ceil(itens.length / MAX_POR_COLUNA);
      const tam = Math.ceil(itens.length / n);
      colunas = Array.from({ length: n }, (_, k) => ({ itens: itens.slice(k * tam, (k + 1) * tam) }));
    } else {
      colunas = [];
      const soltos = itens.filter((i) => !i.subgrupo);
      if (soltos.length) colunas.push({ titulo: TITULO_SEM_SUBGRUPO[nome] ?? nome, itens: soltos });
      for (const s of subs) colunas.push({ titulo: s, itens: itens.filter((i) => i.subgrupo === s) });
    }
    return { nome, colunas, qtd: itens.length };
  });
}

export default function MenuAba({ menu, pathname, ativo, contadores, icone, perfil, aoBloqueado, voltarFilapro, versao }: {
  menu: ItemMenu[];
  /** Etiqueta do perfil no alto da lista (ex.: "Perfil: Usuário"); o Super Admin não usa */
  perfil?: ReactNode;
  /** Item com cadeado (plano vencido) que não abre a tela: o clique chama isto (abre os planos para o dono da conta, decisão #257) */
  aoBloqueado?: () => void;
  /** Na área do SDR: mostra "← Voltar ao FilaPro" no fim da lista */
  voltarFilapro?: boolean;
  /** Texto da versão no rodapé da lista (decisão #100); o Super Admin não usa */
  versao?: string;
  pathname: string;
  /** Diz se o item é o da tela atual (mesma regra do menu lateral) */
  ativo: (i: ItemMenu) => boolean;
  contadores?: Record<string, number>;
  icone: (i: IconeMenu, tamanho: number) => ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  const [grupoAberto, setGrupoAberto] = useState<string | null>(null);
  // Item embaixo do mouse no quadro: a marca branca acompanha o mouse; sem mouse em cima, volta para a tela aberta
  const [itemSobre, setItemSobre] = useState<string | null>(null);
  const marcado = (item: ItemMenu) => (itemSobre ? itemSobre === item.href : ativo(item));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const grupos = useMemo(() => montarGrupos(menu), [menu]);
  const dashboard = menu.find((i) => i.href === "/dashboard");

  const cancelar = useCallback(() => { if (timer.current) { clearTimeout(timer.current); timer.current = null; } }, []);
  const abrir = useCallback(() => { cancelar(); setAberto(true); }, [cancelar]);
  const fechar = useCallback(() => { cancelar(); setAberto(false); setGrupoAberto(null); }, [cancelar]);
  const agendarFechar = useCallback(() => { cancelar(); timer.current = setTimeout(() => { setAberto(false); setGrupoAberto(null); }, ATRASO_FECHAR_MS); }, [cancelar]);

  // Ao trocar de tela o menu fecha; ao sair do componente o relógio é limpo
  useEffect(() => { fechar(); }, [pathname, fechar]);
  useEffect(() => cancelar, [cancelar]);

  const grupoAtual = grupos.find((g) => g.nome === grupoAberto);
  // Contador de pendências (vermelho) somado por grupo, para aparecer mesmo com o quadro fechado
  const pendentes = (g: Grupo) => g.colunas.flatMap((c) => c.itens).reduce((s, i) => s + (contadores?.[i.href] ?? 0), 0);

  const linkItem = (item: ItemMenu) => {
    const qtd = contadores?.[item.href];
    // Item com cadeado que não abre a tela (plano vencido): vira botão que abre os planos
    if (item.bloqueado && !item.abreBloqueado) {
      return (
        <button
          key={item.href}
          type="button"
          tabIndex={aberto ? 0 : -1}
          data-bloqueado="1"
          data-href={item.href}
          onClick={() => { fechar(); aoBloqueado?.(); }}
          onMouseEnter={() => setItemSobre(item.href)}
          onMouseLeave={() => setItemSobre(null)}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left font-bold text-[13px] min-w-0 opacity-50"
          style={itemSobre === item.href ? { background: "var(--side-active-bg)", color: "var(--side-active-text)" } : { color: "var(--side-text)" }}
        >
          {icone(item.icone, 17)}
          <span className="min-w-0 [overflow-wrap:anywhere]">{item.label}</span>
          <Lock size={13} className="ml-auto shrink-0" />
        </button>
      );
    }
    return (
      <Link
        key={item.href}
        href={item.href}
        tabIndex={aberto ? 0 : -1}
        onClick={fechar}
        data-bloqueado={item.bloqueado ? "1" : undefined}
        className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left font-bold text-[13px] min-w-0 ${item.bloqueado ? "opacity-50" : ""}`}
        onMouseEnter={() => setItemSobre(item.href)}
        onMouseLeave={() => setItemSobre(null)}
        style={marcado(item) ? { background: "var(--side-active-bg)", color: "var(--side-active-text)" } : { color: "var(--side-text)" }}
      >
        {icone(item.icone, 17)}
        <span className="min-w-0 [overflow-wrap:anywhere]">{item.label}</span>
        {item.bloqueado && <Lock size={13} className="ml-auto shrink-0" />}
        {!!qtd && (
          <span className="ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none tabular-nums" style={{ background: "#e5484d", color: "#fff" }}>{qtd}</span>
        )}
      </Link>
    );
  };

  return (
    <div
      className="menu-aba hidden lg:flex flex-col absolute left-4 top-full z-50"
      data-testid="menu-aba"
      onMouseEnter={abrir}
      onMouseLeave={agendarFechar}
      onFocus={abrir}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) agendarFechar(); }}
      onKeyDown={(e) => { if (e.key === "Escape") fechar(); }}
    >
      {/* A aba: igual à aba "MENU" dos outros perfis (letras espaçadas, cantos de baixo levemente arredondados), com a largura do painel (240 px). Pedidos do dono, 19/12/2026 */}
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={aberto}
        aria-controls="menu-aba-painel"
        data-testid="menu-aba-botao"
        onClick={() => (aberto ? fechar() : abrir())}
        className="w-[240px] h-[30px] flex items-center justify-center text-[12px] font-extrabold tracking-[0.18em] rounded-b-xl"
        style={{ background: "var(--side-bg)", color: "var(--side-title)", boxShadow: "0 6px 14px rgba(0,0,0,.35)" }}
      >
        MENU
      </button>

      {/* Lista de grupos: desce por cima da tela e da própria aba (clip-path), como o menu dos outros perfis; um nome embaixo do outro */}
      <nav
        id="menu-aba-painel"
        aria-label="Menu principal"
        aria-hidden={!aberto}
        data-testid="menu-aba-painel"
        data-aberto={aberto ? "1" : "0"}
        className={`absolute left-0 top-0 w-[240px] rounded-b-xl px-2 py-2 transition-[clip-path,opacity] duration-200 ease-out ${aberto ? "opacity-100 [clip-path:inset(0_-1200px_-1200px_-1200px)]" : "pointer-events-none opacity-0 [clip-path:inset(0_-1200px_100%_-1200px)]"}`}
        style={{ background: "var(--side-bg)", boxShadow: "0 18px 40px rgba(0,0,0,.55)" }}
      >
        {perfil && (
          <div className="mb-1 rounded-lg px-2.5 py-2 text-[11px] font-bold flex items-center gap-1.5" style={{ background: "var(--side-active-bg)", color: "var(--side-active-text)" }} data-testid="menu-aba-perfil">
            {perfil}
          </div>
        )}
        {dashboard && (
          <Link
            href={dashboard.href}
            tabIndex={aberto ? 0 : -1}
            onClick={fechar}
            onMouseEnter={() => { setGrupoAberto(null); setItemSobre(dashboard.href); }}
            onMouseLeave={() => setItemSobre(null)}
            className="w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded-lg text-left font-bold text-[14px]"
            style={marcado(dashboard) ? { background: "var(--side-active-bg)", color: "var(--side-active-text)" } : { color: "var(--side-text)" }}
            data-testid="menu-aba-dashboard"
          >
            <ChartColumn size={17} /> {dashboard.label}
          </Link>
        )}
        {grupos.map((g) => {
          const sel = grupoAberto === g.nome;
          const pend = pendentes(g);
          return (
            <button
              key={g.nome}
              type="button"
              tabIndex={aberto ? 0 : -1}
              aria-haspopup="true"
              aria-expanded={sel}
              data-testid={`menu-aba-grupo-${g.nome}`}
              onMouseEnter={() => setGrupoAberto(g.nome)}
              onFocus={() => setGrupoAberto(g.nome)}
              onClick={() => setGrupoAberto(sel ? null : g.nome)}
              className="w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded-lg text-left font-bold text-[14px] min-w-0"
              style={sel ? { background: "var(--side-card)", color: "var(--side-title)" } : { color: "var(--side-text)" }}
            >
              {ICONE_GRUPO[g.nome]}
              <span className="min-w-0 [overflow-wrap:anywhere]">{g.nome}</span>
              {!!pend && !sel && <span className="ml-auto shrink-0 w-2 h-2 rounded-full" style={{ background: "#e5484d" }} aria-label={`${pend} pendente(s)`} />}
              <ChevronRight size={15} className={`${pend && !sel ? "" : "ml-auto "}shrink-0`} />
            </button>
          );
        })}

        {/* Rodapé: "Voltar ao FilaPro" (na área do SDR) e a versão (decisão #100) */}
        {(voltarFilapro || versao) && (
          <div className="pt-2 flex flex-col" onMouseEnter={() => setGrupoAberto(null)}>
            {voltarFilapro && (
              <Link href="/dashboard" onClick={fechar} tabIndex={aberto ? 0 : -1} className="btn-ghost mb-2 justify-center !py-2.5" data-testid="voltar-filapro">← Voltar ao FilaPro</Link>
            )}
            {versao && (
              <a href="/ajuda" tabIndex={aberto ? 0 : -1} className="mt-1 text-center text-[10px] font-bold" style={{ color: "var(--side-text)", opacity: 0.8 }} data-testid="versao-menu">{versao}</a>
            )}
          </div>
        )}

        {/* Quadro do grupo: abre ao lado da lista, com as telas em colunas */}
        {grupoAtual && (
          <div
            data-testid="menu-aba-quadro"
            data-grupo={grupoAtual.nome}
            className="absolute left-full top-0 -ml-px max-h-[calc(100dvh-96px)] overflow-y-auto rounded-xl border px-4 py-3 flex gap-6"
            style={{ background: "var(--side-bg)", borderColor: "var(--side-border)" }}
          >
            {grupoAtual.colunas.map((c, k) => (
              <div key={c.titulo ?? k} className="w-[220px] min-w-0">
                {c.titulo && (
                  <div className="pb-1.5 px-2.5 text-[10px] font-extrabold tracking-widest uppercase [overflow-wrap:anywhere]" style={{ color: "var(--side-muted)" }}>{c.titulo}</div>
                )}
                <div className="space-y-0.5">{c.itens.map(linkItem)}</div>
              </div>
            ))}
          </div>
        )}
      </nav>
    </div>
  );
}
