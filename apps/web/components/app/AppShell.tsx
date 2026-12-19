"use client";

// Layout do app depois do login — segue a prévia:
// no PC, menu suspenso embaixo de "FilaPro Leads" (aba MENU; o Super Admin tem a aba própria em grupos), topo fixo,
// menu de baixo no celular (BarraInferior; as "pílulas" só ficam em Conversas IA) e aviso de expiração.
import FotoPerfil from "./FotoPerfil";
import DataHora from "./DataHora";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  Bot, Building2, ChartColumn, ChevronRight, Clock3, FolderOpen, MessageCircle,
  Lock, Moon, Play, Repeat, ScrollText, Send, Settings, ShieldCheck, Sun, Tag, TriangleAlert, Users, Wallet, CircleHelp,
} from "@/components/icons";
import { useTheme } from "@/lib/theme";
import { ehAreaSdr, type CargoMenu, type IconeMenu, type ItemMenu } from "@/lib/menu";
import { VERSAO_CURTA, VERSAO_DATA } from "@/lib/versao";
import AvisoExpiracao from "./AvisoExpiracao";
import ChipRenovacao from "./ChipRenovacao";
import PopupUpgrade from "./PopupUpgrade";
import FundoCircuitos from "./FundoCircuitos";
import { ToastProvider } from "./Toast";
import AvisoNovaVersao from "./AvisoNovaVersao";
import BarraInferior from "./BarraInferior";
import MenuAba from "./MenuAba";

const ICONES: Record<IconeMenu, (p: { size?: number }) => ReactNode> = {
  dashboard: (p) => <ChartColumn {...p} />,
  envio: (p) => <Send {...p} />,
  usuarios: (p) => <Users {...p} />,
  bot: (p) => <Bot {...p} />,
  pasta: (p) => <FolderOpen {...p} />,
  empresa: (p) => <Building2 {...p} />,
  play: (p) => <Play {...p} />,
  config: (p) => <Settings {...p} />,
  logs: (p) => <ScrollText {...p} />,
  whatsapp: (p) => <MessageCircle {...p} />,
  planos: (p) => <Tag {...p} />,
  pagamento: (p) => <Wallet {...p} />,
  ajuda: (p) => <CircleHelp {...p} />,
  sdr: (p) => <Repeat {...p} />,
};

const PERFIL: Record<CargoMenu, string> = {
  SUPERADMIN: "Perfil: Super Admin",
  ADMIN_EMPRESA: "Perfil: Administrador",
  USUARIO: "Perfil: Usuário",
};

export type DadosShell = {
  /** Tema calculado no servidor (cookie), usado já na primeira pintura */
  temaInicial?: "dark" | "light";
  nome: string;
  email: string;
  /** Quando a foto de perfil foi trocada (null = sem foto) */
  fotoEm?: string | null;
  cargo: CargoMenu;
  dias: number | null;
  expiraEm: string | null;
  /** Cobrança automática no cartão ligada (decisão #124): o selo vira "Renova em X dias"; o dono pode desligar */
  renovacaoAutomatica?: { podeDesligar: boolean } | null;
  /** Dono da conta (usuário Individual ou Admin da Empresa): pode fazer upgrade (decisão #125) */
  dono?: boolean;
  menu: ItemMenu[];
  /** Dentro do módulo SDR: o menu do SDR substitui o do FilaPro (decisão #256) */
  menuSdr?: ItemMenu[] | null;
  contadores?: Record<string, number>;
};

async function sair() {
  await fetch("/api/auth/sair", { method: "POST" });
  window.location.href = "/login";
}

export default function AppShell({ dados, children }: { dados: DadosShell; children: ReactNode }) {
  const pathname = usePathname();
  const { cargo, dias } = dados;
  // O menu (SDR ou FilaPro) é escolhido aqui, pelo endereço atual: o layout do servidor não roda de novo a cada clique, e antes o menu ficava errado (v1.130.7)
  const naAreaSdr = !!dados.menuSdr && ehAreaSdr(pathname);
  const menu = naAreaSdr ? dados.menuSdr! : dados.menu;
  // Tema escuro é o padrão do Super Admin (decisão #202); quem já escolheu um tema pelo botão mantém a escolha
  const { theme, toggleTheme } = useTheme(cargo === "SUPERADMIN" ? "dark" : "light", dados.temaInicial);
  // Destaca só o item mais específico (ex.: "/financeiro/contas" não acende também "/financeiro")
  const casa = (i: ItemMenu) => pathname === i.href || pathname.startsWith(i.href + "/");
  const maisEspecifico = menu.filter(casa).sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const ativo = (i: ItemMenu) => i.href === maisEspecifico;
  const admin = cargo !== "USUARIO";
  // Super Admin no PC: sem barra lateral; o menu vira a aba "Menu" no topo (suspenso ao passar o mouse) e o conteúdo usa a tela toda. Celular e tablet seguem como antes.
  const superAdmin = cargo === "SUPERADMIN";
  // Fundo animado do login (decisões #199, #201, #203, #204): em todas as telas e para todos os perfis; o tema claro é o do Super Admin (fundo de circuitos escurecido, decisão #258)
  const comFundo = true;
  // Popup "Fazer upgrade" (decisão #125)
  const [upgrade, setUpgrade] = useState(false);
  // Conversas IA no celular (estilo WhatsApp — decisão #285): sem a fileira do menu; o botão ☰ da barra de título a mostra
  const emConversas = pathname.startsWith("/conversas");
  // Em Conversas IA o menu de baixo aparece na lista (como nas outras telas); dentro de uma conversa aberta a tela de conversas o esconde (data-conversa-aberta no body)
  const [menuCel, setMenuCel] = useState(false);
  useEffect(() => { setMenuCel(false); }, [pathname]);
  // Menu suspenso do PC: abre ao passar o mouse e fecha um pouco depois de tirar (para não fechar sem querer ao descer até um item)
  const [menuAberto, setMenuAberto] = useState(false);
  const relogioMenu = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelarFechar = useCallback(() => { if (relogioMenu.current) { clearTimeout(relogioMenu.current); relogioMenu.current = null; } }, []);
  const abrirMenu = useCallback(() => { cancelarFechar(); setMenuAberto(true); }, [cancelarFechar]);
  const fecharMenu = useCallback(() => { cancelarFechar(); setMenuAberto(false); }, [cancelarFechar]);
  const agendarFecharMenu = useCallback(() => { cancelarFechar(); relogioMenu.current = setTimeout(() => setMenuAberto(false), 300); }, [cancelarFechar]);
  // Ao trocar de tela o menu fecha; ao sair do componente o relógio é limpo
  useEffect(() => { fecharMenu(); }, [pathname, fecharMenu]);
  useEffect(() => cancelarFechar, [cancelarFechar]);
  // Outras telas pedem o popup de upgrade por este evento (ex.: Campanhas no plano só de Redes Sociais — decisão #185)
  useEffect(() => { const f = () => setUpgrade(true); window.addEventListener("filapro:abrir-upgrade", f); return () => window.removeEventListener("filapro:abrir-upgrade", f); }, []);

  return (
    <ToastProvider>
      <AvisoNovaVersao />
      <div
        data-safe-area-inset-root
        style={{ boxSizing: "border-box", paddingTop: "var(--safe-area-inset-top)", minHeight: "100dvh", background: comFundo ? "transparent" : "var(--bg-app, var(--bg))" }}
        className={`overflow-x-clip ${comFundo ? "app-fundo-circuitos" : ""}`}
        data-fundo={comFundo ? "circuitos" : undefined}
      >
        {comFundo && <FundoCircuitos azul={theme === "dark"} />}
        <div className={`flex items-start ${comFundo ? "relative z-[1]" : ""}`}>

          <div className="flex-1 min-w-0 flex flex-col">
            {/* ===== Topo fixo ===== */}
            <header
              data-safe-area-sticky-top
              className={`topo-app ${emConversas ? "cm-barra " : ""}h-[52px] shrink-0 border-b px-3 sm:px-4 flex items-center gap-2 max-[359px]:gap-1 sticky z-40`}
              style={{ background: "var(--bg)", borderColor: "var(--border)", top: "var(--safe-area-inset-top)" }}
            >
              {/* Celular: o espaço da foto fica antes do nome da plataforma */}
              <div className="topo-app-foto md:hidden shrink-0"><FotoPerfil fotoEm={dados.fotoEm ?? null} pequena testid="foto-perfil-celular" /></div>
              {/* Super Admin (PC): aba "Menu" presa ao topo, invadindo um pouco a tela */}
              {superAdmin && <MenuAba menu={menu} pathname={pathname} ativo={ativo} contadores={dados.contadores} icone={(i, t) => ICONES[i]({ size: t })} />}
              {/* PC (todos menos o Super Admin, que tem a aba própria): o menu lateral virou o MENU SUSPENSO (pedido do dono, 15/12/2026).
                  Uma aba "MENU" fica embaixo de "FilaPro Leads"; passar o mouse (ou tocar/clicar, ou focar pelo teclado) faz o menu inteiro descer
                  por cima da tela; tirar o mouse faz ele sumir. A tela usa a largura toda. Celular e tablet seguem com o menu de baixo. */}
              {!superAdmin && (
                <div
                  className="menu-suspenso hidden lg:block absolute left-3 top-full z-50 w-[200px]"
                  data-testid="menu-suspenso"
                  onMouseEnter={abrirMenu}
                  onMouseLeave={agendarFecharMenu}
                  onFocus={abrirMenu}
                  onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) agendarFecharMenu(); }}
                  onKeyDown={(e) => { if (e.key === "Escape") fecharMenu(); }}
                >
                  {/* A aba: cor clara da paleta (a mesma do topo), cantos de baixo arredondados como os cartões */}
                  <button
                    type="button"
                    aria-haspopup="true"
                    aria-expanded={menuAberto}
                    aria-controls="menu-suspenso-painel"
                    data-testid="menu-suspenso-botao"
                    onClick={() => (menuAberto ? fecharMenu() : abrirMenu())}
                    className="w-full h-[30px] flex items-center justify-center text-[12px] font-extrabold tracking-[0.18em] rounded-b-xl"
                    style={{ background: "var(--side-bg)", color: "var(--side-title)", boxShadow: "0 6px 14px rgba(0,0,0,.35)" }}
                  >
                    MENU
                  </button>
                  {/* O menu inteiro desce por cima da tela; fechado, fica invisível (some também para o leitor de tela e o teclado) */}
                  <aside
                    id="menu-suspenso-painel"
                    data-aberto={menuAberto ? "1" : "0"}
                    className={`menu-lateral absolute left-0 top-0 w-[240px] flex flex-col p-3 rounded-b-xl max-h-[calc(100dvh-var(--safe-area-inset-top)-64px)] overflow-hidden transition-[clip-path,opacity,visibility] duration-200 ease-out ${menuAberto ? "visible opacity-100 [clip-path:inset(0_-60px_-60px_-60px)]" : "invisible pointer-events-none opacity-0 [clip-path:inset(0_-60px_100%_-60px)]"}`}
                    style={{ background: "var(--side-bg)", color: "var(--side-text)", boxShadow: "0 18px 40px rgba(0,0,0,.55)" }}
                  >
                    <div
                      className="rounded-lg px-2.5 py-2 text-[11px] font-bold flex items-center gap-1.5"
                      style={{ background: "var(--side-active-bg)", color: "var(--side-active-text)" }}
                    >
                      {admin ? <ShieldCheck size={14} /> : <Users size={14} />} {PERFIL[cargo]}
                    </div>

                    {/* Só a lista do menu rola (decisão #126) */}
                    <nav className="mt-2 space-y-0.5 flex-1 min-h-0 overflow-y-auto" aria-label="Menu principal" data-testid="menu-rolavel">
                      {menu.map((item, idx) => {
                        const anterior = idx > 0 ? menu[idx - 1] : undefined;
                        const novoGrupo = !anterior || anterior.grupo !== item.grupo;
                        const novoSub = item.subgrupo && item.subgrupo !== anterior?.subgrupo;
                        return (
                          <Fragment key={item.href}>
                            {novoGrupo && (
                              <div className="pt-2 pb-1 px-2.5 text-[10px] font-extrabold tracking-widest uppercase" style={{ color: "var(--side-title)" }}>
                                {item.grupo}
                              </div>
                            )}
                            {novoSub && (
                              <div className="pt-1.5 pb-0.5 px-2.5 text-[10px] font-bold tracking-wide" style={{ color: "var(--side-title)" }}>
                                {item.subgrupo}
                              </div>
                            )}
                            {item.bloqueado && !item.abreBloqueado ? (
                              // Item com cadeado (plano vencido): clicar abre os planos para o dono da conta (decisão #257)
                              <button
                                type="button"
                                tabIndex={menuAberto ? 0 : -1}
                                data-bloqueado="1"
                                onClick={() => dados.dono && setUpgrade(true)}
                                title={dados.dono ? "Bloqueado: plano vencido. Clique para ver os planos." : "Bloqueado: plano vencido. Fale com o administrador."}
                                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left font-bold text-[13px] opacity-50"
                                style={{ color: "var(--side-text)" }}
                              >
                                {ICONES[item.icone]({ size: 17 })}
                                {item.label}
                                <Lock size={13} className="ml-auto" />
                              </button>
                            ) : (
                            <Link
                              href={item.href}
                              tabIndex={menuAberto ? 0 : -1}
                              onClick={fecharMenu}
                              data-bloqueado={item.bloqueado ? "1" : undefined}
                              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left font-bold text-[13px] ${item.bloqueado ? "opacity-50" : ""}`}
                              style={ativo(item) ? { background: "var(--side-active-bg)", color: "var(--side-active-text)" } : { color: "var(--side-text)" }}
                            >
                              {ICONES[item.icone]({ size: 17 })}
                              {item.label}
                              {item.bloqueado && <Lock size={13} className="ml-auto" />}
                              {!!dados.contadores?.[item.href] && (
                                <span className="ml-auto rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none" style={{ background: "#e5484d", color: "#fff" }}>
                                  {dados.contadores[item.href]}
                                </span>
                              )}
                              {ativo(item) && !item.bloqueado && <ChevronRight size={15} className={dados.contadores?.[item.href] ? "" : "ml-auto"} />}
                            </Link>
                            )}
                          </Fragment>
                        );
                      })}
                    </nav>

                    {/* Rodapé do menu: "Voltar ao FilaPro" (no SDR) e a versão (decisão #100). O quadro "Espaço individual" e o Sair saíram: o Sair fica no topo (prévia aprovada em 15/12/2026) */}
                    <div className="shrink-0 pt-2 flex flex-col">
                      {naAreaSdr && (
                        <Link href="/dashboard" onClick={fecharMenu} tabIndex={menuAberto ? 0 : -1} className="btn-ghost mb-2 justify-center !py-2.5" data-testid="voltar-filapro">
                          ← Voltar ao FilaPro
                        </Link>
                      )}
                      <a href="/ajuda" tabIndex={menuAberto ? 0 : -1} className="mt-1 text-center text-[10px] font-bold" style={{ color: "var(--side-text)", opacity: 0.8 }} data-testid="versao-menu">
                        FilaPro Leads {VERSAO_CURTA}{VERSAO_DATA ? ` • ${VERSAO_DATA}` : ""}
                      </a>
                    </div>
                  </aside>
                </div>
              )}
              {/* Super Admin: nome da plataforma alinhado à esquerda, acima da aba "Menu" (pedido do dono 19/12/2026; antes tinha recuo de 156 px) */}
              <div className={`topo-app-id ${superAdmin ? "lg:w-[240px] lg:shrink-0" : "lg:w-[200px] lg:shrink-0"} flex items-center gap-1.5 min-w-0`}>
                {/* Em Conversas IA (celular e tablet, abaixo de 1024 px) o nome da plataforma é o botão do menu: toque para abrir/fechar */}
                {emConversas ? (
                  <button type="button" className="lg:cursor-default font-display text-[18px] font-extrabold leading-none tracking-tight whitespace-nowrap" aria-label="Abrir o menu" aria-expanded={menuCel} data-testid="menu-celular" onClick={() => setMenuCel((v) => !v)}>
                    Fila<span style={{ color: "var(--primary)" }}>Pro</span> Leads
                  </button>
                ) : (
                <span className="font-display text-[18px] font-extrabold leading-none tracking-tight whitespace-nowrap">
                  Fila<span style={{ color: "var(--primary)" }}>Pro</span> Leads
                </span>
                )}
              </div>
              {/* Foto do usuário: quadrado de cantos arredondados; sem foto mostra "Foto" para convidar a colocar (decisão #374) */}
              <div className="topo-app-foto hidden md:block"><FotoPerfil fotoEm={dados.fotoEm ?? null} /></div>
              <div className="topo-app-id hidden md:block leading-tight">
                <div className="text-[11px]" style={{ color: "var(--muted)" }}>
                  {cargo === "SUPERADMIN" ? "Super Admin • Acesso total agrupado" : cargo === "ADMIN_EMPRESA" ? "Administrador" : `Olá, ${dados.nome}`}
                </div>
                <div className="font-bold text-[12px] [overflow-wrap:anywhere]">{dados.email}</div>
                <DataHora />
              </div>
              {/* Conversas IA (celular): aqui entram a lupa e a engrenagem da tela (portal) */}
              {emConversas && <div id="barra-conversas-acoes" className="lg:hidden ml-auto flex items-center gap-1" />}
              <div className={`${emConversas ? "max-lg:hidden " : ""}ml-auto flex items-center gap-1.5 max-[359px]:gap-1 justify-end shrink-0`}>
                {/* Selo do vencimento: ao tocar, mostra a data e "Fazer upgrade" para o dono (decisões #124 e #125) */}
                {cargo !== "SUPERADMIN" && dias !== null && dias >= 0 && dados.expiraEm && (
                  <span><ChipRenovacao dias={dias} expiraEm={dados.expiraEm} automatica={!!dados.renovacaoAutomatica} dono={!!dados.dono} onUpgrade={() => setUpgrade(true)} /></span>
                )}
                {cargo !== "SUPERADMIN" && dias !== null && dias < 0 && (
                  <span className="chip" style={{ background: "#ffeef0", color: "#9e1d2f" }}>
                    <TriangleAlert size={12} /> Acesso expirado
                  </span>
                )}
                {admin && (
                  <span className="hidden sm:inline-flex chip" style={{ background: "var(--primary-soft)", color: "var(--primary-dark)" }}>
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Painel administrativo
                  </span>
                )}
                <button onClick={toggleTheme} className="topo-botao btn-ghost !p-2" aria-label="Alternar tema claro e escuro">
                  {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
                </button>
                <button onClick={sair} className="topo-botao btn-ghost !py-2 !px-2.5">
                  <Repeat size={14} />
                  <span className="max-sm:sr-only">Sair</span>
                </button>
              </div>
            </header>

            {/* ===== Menu no celular ===== */}
            <div
              data-safe-area-sticky-top
              className={`nao-imprimir lg:hidden ${!emConversas ? "hidden" : !menuCel ? "max-lg:hidden" : ""} flex px-3 pt-2 gap-1.5 overflow-x-auto pb-1 shrink-0 no-scrollbar sticky z-30`}
              style={{ background: "var(--bg)", top: "calc(var(--safe-area-inset-top) + 52px)" }}
            >
              {naAreaSdr && (
                <Link href="/dashboard" className="shrink-0 px-2.5 py-1.5 rounded-full text-[12px] font-bold border" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>← FilaPro</Link>
              )}
              {menu.map((item) => (
                item.bloqueado && !item.abreBloqueado ? (
                  <button type="button" key={item.href} onClick={() => dados.dono && setUpgrade(true)} className="shrink-0 px-2.5 py-1.5 rounded-full text-[12px] font-bold border opacity-50 inline-flex items-center gap-1" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
                    <Lock size={11} /> {item.label}
                  </button>
                ) : (
                <Link
                  key={item.href}
                  href={item.href}
                  className="shrink-0 px-2.5 py-1.5 rounded-full text-[12px] font-bold border"
                  style={
                    ativo(item)
                      ? { background: "var(--primary)", color: "#fff", borderColor: "var(--primary)" }
                      : { borderColor: "var(--border)", background: "var(--surface)" }
                  }
                >
                  {item.bloqueado && <Lock size={11} className="inline mr-1" />}{item.label}
                </Link>
                )
              ))}
            </div>

            <main className={`flex-1 p-3 sm:p-4 ${superAdmin ? "lg:pt-9" : "lg:[--menu-aba:34px] lg:pt-[calc(1rem+var(--menu-aba))]"} ${emConversas ? "" : "max-lg:pb-[calc(84px+env(safe-area-inset-bottom))]"}`}>
              {/* Conversas IA usa a largura toda no PC (prévia aprovada em 15/12/2026); as outras telas seguem com 1180 px */}
              <div className={`${superAdmin || emConversas ? "" : "max-w-[1180px] "}mx-auto w-full flex flex-col`}>
                {children}
              </div>
            </main>
            {/* Menu de baixo no celular (em Conversas IA some só dentro de uma conversa aberta, por CSS) */}
            {(
              <BarraInferior menu={menu} pathname={pathname} contadores={dados.contadores} icone={(i, t) => ICONES[i]({ size: t })}
                aoBloqueado={() => dados.dono && setUpgrade(true)} tema={theme} alternarTema={toggleTheme} sair={sair}
                versao={`FilaPro Leads ${VERSAO_CURTA}${VERSAO_DATA ? ` • ${VERSAO_DATA}` : ""}`} voltarFilapro={naAreaSdr} />
            )}
          </div>
        </div>

        {/* Com cobrança automática, o aviso "renove pelo link" não aparece (decisão #124, item g): o selo do topo mostra a renovação */}
        {cargo !== "SUPERADMIN" && dias !== null && dados.expiraEm && !dados.renovacaoAutomatica && <AvisoExpiracao dias={dias} expiraEm={dados.expiraEm} souAdmin={cargo === "ADMIN_EMPRESA"} onUpgrade={dados.dono ? () => setUpgrade(true) : undefined} />}
        {upgrade && <PopupUpgrade onFechar={() => setUpgrade(false)} />}
      </div>
    </ToastProvider>
  );
}
