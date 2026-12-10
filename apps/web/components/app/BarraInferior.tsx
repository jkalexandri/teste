"use client";

// Menu de baixo no celular (pedido do dono, v. desenho aprovado): 4 atalhos + botão central "Criar" + "Mais".
// Substitui a fileira de abas que rolava de lado no topo. Só aparece abaixo de 1024 px (no computador vale a barra lateral).
// Atalhos: Início, Leads e Conversas (quando o perfil tem a tela); o botão central abre Campanhas (quando o perfil tem);
// "Mais" abre uma folha com TODO o menu do perfil (por grupos), o tema e o Sair — assim o Super Admin e o Admin da Empresa ficam com o mesmo menu completo.
// Em Conversas IA o menu de baixo some (a caixa de escrever ocupa o fundo da tela).
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Lock, Moon, Plus, Repeat, Sun } from "@/components/icons";
import type { ItemMenu } from "@/lib/menu";

const ROTULO_CURTO: Record<string, string> = { "/dashboard": "Início", "/conversas": "Conversas", "/leads": "Leads" };

export default function BarraInferior({ menu, pathname, contadores, icone, aoBloqueado, tema, alternarTema, sair, versao, voltarFilapro }: {
  menu: ItemMenu[]; pathname: string; contadores?: Record<string, number>;
  icone: (i: ItemMenu["icone"], tamanho: number) => ReactNode;
  /** Item com cadeado (plano vencido): o dono vê os planos */
  aoBloqueado: () => void;
  tema: "light" | "dark"; alternarTema: () => void; sair: () => void; versao: string; voltarFilapro: boolean;
}) {
  const [mais, setMais] = useState(false);
  // Cores sólidas (as variáveis do app são translúcidas sobre o fundo de circuitos e deixariam o menu transparente)
  const fundo = tema === "dark" ? "#0b1713" : "#f4f6f5";
  const fundoBloco = tema === "dark" ? "#16271f" : "#e4ece7";
  const fundoAtivo = tema === "dark" ? "#123826" : "#d6f1e1";
  useEffect(() => { setMais(false); }, [pathname]);
  useEffect(() => {
    if (!mais) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMais(false); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [mais]);

  const casa = (h: string) => pathname === h || pathname.startsWith(h + "/");
  const por = (h: string) => menu.find((i) => i.href === h);
  // Atalhos fixos; se o menu do perfil (ex.: dentro do SDR) não tiver pelo menos 2 deles, usa os primeiros itens do menu
  let atalhos = ["/dashboard", "/leads", "/conversas"].map(por).filter((i): i is ItemMenu => !!i);
  if (atalhos.length < 2) atalhos = menu.slice(0, 3);
  const criar = por("/campanhas");
  const criarLiberado = !!criar && !criar.bloqueado;
  const [a1, a2, a3] = atalhos;
  const naTelaDeAtalho = atalhos.some((i) => casa(i.href)) || (criarLiberado && casa("/campanhas"));

  const Atalho = ({ item }: { item: ItemMenu }) => {
    const ativo = casa(item.href);
    const n = contadores?.[item.href] ?? 0;
    const corpo = (
      <>
        {icone(item.icone, 22)}
        {n > 0 && <span className="absolute -top-0.5 left-1/2 ml-1.5 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-extrabold leading-4 text-center" style={{ background: "#e5484d", color: "#fff" }}>{n > 99 ? "99+" : n}</span>}
        <span className="truncate max-w-full">{ROTULO_CURTO[item.href] ?? item.label}</span>
      </>
    );
    const cls = "relative flex flex-col items-center gap-0.5 text-[11px] font-bold pt-1 min-w-0";
    const cor = { color: ativo ? "var(--primary-dark)" : "var(--muted)" };
    return item.bloqueado && !item.abreBloqueado
      ? <button type="button" className={`${cls} opacity-50`} style={cor} onClick={aoBloqueado}>{corpo}</button>
      : <Link href={item.href} className={cls} style={cor} aria-current={ativo ? "page" : undefined}>{corpo}</Link>;
  };

  return (
    <>
      <nav className="nao-imprimir lg:hidden fixed inset-x-0 bottom-0 z-40 border-t" aria-label="Menu principal" data-testid="barra-inferior"
        style={{ background: fundo, borderColor: "var(--border)", paddingBottom: "env(safe-area-inset-bottom)", boxShadow: "0 -6px 18px rgba(0,0,0,.08)" }}>
        <div className="grid grid-cols-5 items-end px-1.5 pt-1.5 pb-2 max-w-[520px] mx-auto">
          {a1 ? <Atalho item={a1} /> : <span />}
          {a2 ? <Atalho item={a2} /> : <span />}
          {criarLiberado ? (
            <Link href="/campanhas" className="flex flex-col items-center gap-0.5 text-[11px] font-bold -mt-6" style={{ color: "var(--primary-dark)" }} data-testid="botao-criar">
              <span className="w-[54px] h-[54px] rounded-[18px] grid place-items-center text-white" style={{ background: "var(--primary)", boxShadow: "0 8px 20px rgba(14,159,90,.4)" }}><Plus size={24} /></span>
              Criar
            </Link>
          ) : (a3 ? <Atalho item={a3} /> : <span />)}
          {criarLiberado && a3 ? <Atalho item={a3} /> : <span />}
          <button type="button" className="relative flex flex-col items-center gap-0.5 text-[11px] font-bold pt-1" style={{ color: mais || !naTelaDeAtalho ? "var(--primary-dark)" : "var(--muted)" }}
            onClick={() => setMais((m) => !m)} aria-expanded={mais} data-testid="barra-mais">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
            Mais
          </button>
        </div>
      </nav>

      {mais && (
        <div className="lg:hidden fixed inset-0 z-[85]" data-testid="folha-mais">
          <button type="button" className="absolute inset-0 w-full h-full" style={{ background: "rgba(8,16,12,.5)" }} aria-label="Fechar o menu" onClick={() => setMais(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[82dvh] overflow-y-auto rounded-t-[22px] p-4" style={{ background: fundo, paddingBottom: "calc(20px + env(safe-area-inset-bottom))", boxShadow: "0 -12px 40px rgba(0,0,0,.25)" }} role="dialog" aria-label="Menu">
            <div className="mx-auto w-10 h-1 rounded-full mb-3" style={{ background: "var(--border)" }} />
            {voltarFilapro && <Link href="/dashboard" className="btn-ghost w-full justify-center mb-3 !py-2.5">← Voltar ao FilaPro</Link>}
            {/* Todo o menu do perfil em blocos de 3 colunas (ícone em cima, nome embaixo), por grupo */}
            {(() => {
              const grupos: { titulo: string; itens: ItemMenu[] }[] = [];
              for (const item of menu) {
                const titulo = item.subgrupo ? `${item.grupo} • ${item.subgrupo}` : item.grupo;
                const g = grupos[grupos.length - 1];
                if (g && g.titulo === titulo) g.itens.push(item); else grupos.push({ titulo, itens: [item] });
              }
              return grupos.map((g) => (
                <section key={g.titulo} aria-label={g.titulo}>
                  <h3 className="pt-3 pb-1.5 px-1 text-[12px] font-extrabold" style={{ color: "var(--muted)" }}>{g.titulo}</h3>
                  <div className="grid grid-cols-3 gap-2">
                    {g.itens.map((item) => {
                      const ativo = casa(item.href);
                      const n = contadores?.[item.href] ?? 0;
                      const corpo = (
                        <>
                          <span className="relative">{icone(item.icone, 22)}
                            {item.bloqueado && <Lock size={11} className="absolute -right-2 -top-1" />}
                            {n > 0 && <span className="absolute -right-3 -top-2 rounded-full px-1 text-[10px] font-extrabold leading-4" style={{ background: "#e5484d", color: "#fff" }}>{n}</span>}
                          </span>
                          <span className="text-[12px] font-bold leading-tight text-center [overflow-wrap:anywhere]">{item.label}</span>
                        </>
                      );
                      const cls = `flex flex-col items-center justify-center gap-1.5 rounded-2xl px-1.5 py-3 min-h-[76px] ${item.bloqueado ? "opacity-50" : ""}`;
                      const est = ativo ? { background: fundoAtivo, color: "var(--primary-dark)" } : { background: fundoBloco, color: "var(--text)" };
                      return item.bloqueado && !item.abreBloqueado
                        ? <button key={item.href} type="button" className={cls} style={est} onClick={() => { setMais(false); aoBloqueado(); }}>{corpo}</button>
                        : <Link key={item.href} href={item.href} className={cls} style={est}>{corpo}</Link>;
                    })}
                  </div>
                </section>
              ));
            })()}
            <div className="grid grid-cols-2 gap-2 mt-4">
              <button type="button" className="btn-ghost justify-center !py-2.5" onClick={alternarTema}>{tema === "light" ? <Moon size={15} /> : <Sun size={15} />} {tema === "light" ? "Tema escuro" : "Tema claro"}</button>
              <button type="button" className="btn-ghost justify-center !py-2.5" onClick={sair}><Repeat size={14} /> Sair</button>
            </div>
            <p className="text-center text-[10.5px] mt-3" style={{ color: "var(--muted-2, var(--muted))" }}>{versao}</p>
          </div>
        </div>
      )}
    </>
  );
}
