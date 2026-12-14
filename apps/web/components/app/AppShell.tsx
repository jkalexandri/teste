"use client";

// Layout do app depois do login — segue a prévia:
// barra lateral fixa (logo fixa + perfil + menu por grupos), topo fixo,
// menu de baixo no celular (BarraInferior; as "pílulas" só ficam em Conversas IA) e aviso de expiração.
import FotoPerfil from "./FotoPerfil";
import DataHora from "./DataHora";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, useState, type ReactNode } from "react";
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
          {/* ===== Barra lateral fixa ===== */}
          <aside
            data-safe-area-sticky-top
            className={`menu-lateral hidden ${superAdmin ? "" : "lg:flex"} flex-col w-[232px] shrink-0 border-r p-3 sticky self-start h-[calc(100dvh-var(--safe-area-inset-top))] overflow-hidden`}
            style={{ borderColor: "var(--side-border)", background: "var(--side-bg)", top: "var(--safe-area-inset-top)" }}
          >
            {/* Cabeçalho fixo do menu (decisão #126) */}
            <div className="shrink-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
              <div className="font-display text-[20px] font-extrabold leading-none tracking-tight shrink-0 whitespace-nowrap" style={{ color: "var(--side-title)" }}>
                Fila<span style={{ color: "var(--side-pro)" }}>Pro</span> Leads
              </div>
              <div className="min-w-0">
                <div className="text-[11px] mt-0.5 leading-tight" style={{ color: "var(--side-muted)" }}>
                  {admin ? "Painel do Administrador" : "WhatsApp inteligente"}
                </div>
              </div>
            </div>
            <div
              className="mt-3 rounded-lg px-2.5 py-2 text-[11px] font-bold flex items-center gap-1.5"
              style={{ background: "var(--side-active-bg)", color: "var(--side-active-text)" }}
            >
              {admin ? <ShieldCheck size={14} /> : <Users size={14} />} {PERFIL[cargo]}
            </div>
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
                      <div className="pt-2 pb-1 px-2.5 text-[10px] font-extrabold tracking-widest uppercase" style={{ color: "var(--side-muted)" }}>
                        {item.grupo}
                      </div>
                    )}
                    {novoSub && (
                      <div className="pt-1.5 pb-0.5 px-2.5 text-[10px] font-bold tracking-wide" style={{ color: "var(--side-muted2)" }}>
                        {item.subgrupo}
                      </div>
                    )}
                    {item.bloqueado && !item.abreBloqueado ? (
                      // Item com cadeado (plano vencido): clicar abre os planos para o dono da conta (decisão #257)
                      <button
                        type="button"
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

            {/* Rodapé fixo do menu (decisão #126). O quadro continua para todos; saíram só os textos do Usuário e do Super Admin */}
            <div className="shrink-0 pt-2 flex flex-col">
              {naAreaSdr && (
                <Link href="/dashboard" className="btn-ghost mb-2 justify-center !py-2.5" data-testid="voltar-filapro">
                  ← Voltar ao FilaPro
                </Link>
              )}
              <div className="rounded-xl p-3" style={{ background: "var(--side-card)", color: "var(--side-text)" }}>
                <div className="flex items-center gap-1.5 font-bold text-[12px]">
                  <ShieldCheck size={14} /> {admin ? "Visão agregada" : "Espaço individual"}
                </div>
                {cargo === "ADMIN_EMPRESA" && (
                  <p className="text-[11px] leading-relaxed mt-1.5" style={{ color: "var(--side-muted)" }}>
                    O administrador vê contadores agregados da sua empresa. Admin não envia mensagens.
                  </p>
                )}
              </div>
            {/* Sair menor, à esquerda; ao lado fica o ícone flutuante do suporte (decisão #137) */}
            <button onClick={sair} className="btn-ghost mt-2 w-[150px] self-start justify-center !py-2.5">
              <Repeat size={14} /> Sair
            </button>
            {/* Versão do sistema (decisão #100) */}
            <a href="/ajuda" className="mt-2 text-center text-[10px]" style={{ color: "var(--side-muted2)" }} data-testid="versao-menu">
              FilaPro Leads {VERSAO_CURTA}{VERSAO_DATA ? ` • ${VERSAO_DATA}` : ""}
            </a>
            </div>
          </aside>

          <div className="flex-1 min-w-0 flex flex-col">
            {/* ===== Topo fixo ===== */}
            <header
              data-safe-area-sticky-top
              className={`topo-app ${emConversas ? "cm-barra " : ""}h-[52px] shrink-0 border-b px-3 sm:px-4 flex items-center gap-2 sticky z-40`}
              style={{ background: "var(--bg)", borderColor: "var(--border)", top: "var(--safe-area-inset-top)" }}
            >
              {/* Celular: o espaço da foto fica antes do nome da plataforma */}
              <div className="topo-app-foto md:hidden shrink-0"><FotoPerfil fotoEm={dados.fotoEm ?? null} pequena testid="foto-perfil-celular" /></div>
              {/* Super Admin (PC): aba "Menu" presa ao topo, invadindo um pouco a tela */}
              {superAdmin && <MenuAba menu={menu} pathname={pathname} ativo={ativo} contadores={dados.contadores} icone={(i, t) => ICONES[i]({ size: t })} />}
              <div className={`topo-app-id ${superAdmin ? "lg:ml-[156px]" : "lg:hidden"} flex items-center gap-1.5 min-w-0`}>
                {/* Em Conversas IA (celular) o nome da plataforma é o botão do menu: toque para abrir/fechar */}
                {emConversas ? (
                  <button type="button" className="md:cursor-default font-display text-[18px] font-extrabold leading-none tracking-tight whitespace-nowrap" aria-label="Abrir o menu" aria-expanded={menuCel} data-testid="menu-celular" onClick={() => setMenuCel((v) => !v)}>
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
              {emConversas && <div id="barra-conversas-acoes" className="md:hidden ml-auto flex items-center gap-1" />}
              <div className={`${emConversas ? "max-md:hidden " : ""}ml-auto flex items-center gap-1.5 justify-end shrink-0`}>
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
              className={`nao-imprimir lg:hidden ${!emConversas ? "hidden" : !menuCel ? "max-md:hidden" : ""} flex px-3 pt-2 gap-1.5 overflow-x-auto pb-1 shrink-0 no-scrollbar sticky z-30`}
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

            <main className={`flex-1 p-3 sm:p-4 ${superAdmin ? "lg:pt-9" : ""} ${emConversas ? "md:max-lg:pb-[calc(84px+env(safe-area-inset-bottom))]" : "max-lg:pb-[calc(84px+env(safe-area-inset-bottom))]"}`}>
              <div className={`${superAdmin ? "" : "max-w-[1180px] "}mx-auto w-full flex flex-col`}>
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
