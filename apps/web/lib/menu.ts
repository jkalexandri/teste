// Menu por perfil (docs/decisoes.md #17).
// Grupos na ordem: Principal, Vendas, Administrativo, Configurações, Sistema.
// Grupo sem itens para o perfil fica oculto.
export type CargoMenu = "SUPERADMIN" | "ADMIN_EMPRESA" | "USUARIO";

export type IconeMenu =
  | "dashboard" | "envio" | "usuarios" | "bot" | "pasta" | "empresa"
  | "play" | "config" | "logs" | "whatsapp" | "planos" | "pagamento" | "ajuda" | "sdr";

export type ItemMenu = {
  href: string;
  label: string;
  icone: IconeMenu;
  grupo: "Principal" | "Vendas" | "Atendimento IA" | "Reativação" | "Equipe" | "Administrativo" | "Configurações" | "Sistema";
  subgrupo?: string;
  /** Etapa em que o conteúdo da tela será entregue (decisão #20). */
  etapa: number;
  /** Permissão exigida do Usuário (decisão #47). Sem permissão = sempre liberado. */
  permissao?: Permissao;
  /** Item bloqueado para esta conta (cadeado): plano principal vencido ou SDR não contratado (decisão #256). Calculado em menuDoCargo. */
  bloqueado?: boolean;
  /** Só o dono da conta vê (Scripts e Simulador do SDR — decisão #260): a equipe usa o SDR pela Roleta */
  soDono?: boolean;
  /** Mesmo bloqueado, o item abre (é o caso do "SDR", que leva à tela de contratação). */
  abreBloqueado?: boolean;
};

/** O que a conta pode usar (vem de acessoDaConta, packages/db). Sem ele, nada fica bloqueado. */
export type AcessoMenu = { principal: boolean; sdr: boolean };

/** Permissões que o Admin da Empresa pode liberar para cada usuário (decisão #47). */
export const PERMISSOES = [
  { id: "leads", label: "Leads" },
  { id: "campanhas", label: "Campanhas" },
  { id: "conversas", label: "Conversas IA" },
  { id: "arquivos", label: "Arquivos" },
  // Decisão #452: as telas do Atendimento IA usam esta mesma permissão (era a do "Empresa | IA")
  { id: "empresa-ia", label: "Atendimento IA" },
  // Decisão #256: o SDR só vale para quem o Admin liberar (e só se a conta contratou o SDR)
  { id: "sdr", label: "SDR" },
] as const;
export type Permissao = (typeof PERMISSOES)[number]["id"];

export const ORDEM_GRUPOS = ["Principal", "Vendas", "Atendimento IA", "Reativação", "Equipe", "Administrativo", "Configurações", "Sistema"] as const;

// Decisão #452: grupo "Atendimento IA" (recepção e atendimento por produto). Substitui "Empresa | IA" e "Estilo de conversa" em Configurações.
// Três colunas no menu: Quem atende | O que ela sabe | Conferir. O Super Admin tem também "Suporte e Fale conosco".
const ATENDIMENTO_IA: ItemMenu[] = [
  { href: "/atendimento-ia/dados", label: "Dados da empresa", icone: "empresa", grupo: "Atendimento IA", subgrupo: "Quem atende", etapa: 9, permissao: "empresa-ia" },
  { href: "/atendimento-ia/recepcao", label: "Recepção", icone: "bot", grupo: "Atendimento IA", subgrupo: "Quem atende", etapa: 9, permissao: "empresa-ia" },
  { href: "/atendimento-ia/estilo", label: "Estilo de conversa", icone: "bot", grupo: "Atendimento IA", subgrupo: "Quem atende", etapa: 18, permissao: "empresa-ia" },
  { href: "/atendimento-ia/produtos", label: "Produtos", icone: "pasta", grupo: "Atendimento IA", subgrupo: "O que ela sabe", etapa: 9, permissao: "empresa-ia" },
  { href: "/atendimento-ia/testar", label: "Testar atendimento", icone: "play", grupo: "Atendimento IA", subgrupo: "Conferir", etapa: 9, permissao: "empresa-ia" },
];

const USUARIO: ItemMenu[] = [
  { href: "/dashboard", label: "Dashboard", icone: "dashboard", grupo: "Principal", etapa: 3 },
  { href: "/campanhas", label: "Campanhas", icone: "envio", grupo: "Vendas", etapa: 8, permissao: "campanhas" },
  { href: "/leads", label: "Leads", icone: "usuarios", grupo: "Vendas", etapa: 7, permissao: "leads" },
  { href: "/conversas", label: "Conversas IA", icone: "bot", grupo: "Vendas", etapa: 10, permissao: "conversas" },
  { href: "/arquivos", label: "Arquivos", icone: "pasta", grupo: "Vendas", etapa: 8, permissao: "arquivos" },
  // Decisão #256: módulo SDR (fica no menu, com cadeado, para quem não contratou)
  { href: "/sdr", label: "SDR", icone: "sdr", grupo: "Reativação", etapa: 17, permissao: "sdr", abreBloqueado: true },
  ...ATENDIMENTO_IA,
  { href: "/whatsapp", label: "WhatsApp", icone: "whatsapp", grupo: "Configurações", etapa: 6 },
  // Decisões #81, #82 e #94: avisos e leads de anúncios
  { href: "/avisos", label: "Avisos", icone: "logs", grupo: "Configurações", etapa: 10 },
  { href: "/aparencia", label: "Aparência", icone: "config", grupo: "Configurações", etapa: 19 },
  { href: "/leads-anuncios", label: "Leads de anúncios", icone: "play", grupo: "Configurações", etapa: 10, permissao: "leads" },
  // Decisão #101: manual do próprio perfil
  // Decisão #166: a verificação em duas etapas vale para todos os perfis
  { href: "/seguranca", label: "Segurança", icone: "config", grupo: "Sistema", etapa: 14 },
  { href: "/ajuda", label: "Ajuda", icone: "ajuda", grupo: "Sistema", etapa: 12 },
];

const ADMIN_EMPRESA: ItemMenu[] = [
  { href: "/dashboard", label: "Dashboard", icone: "dashboard", grupo: "Principal", etapa: 3 },
  { href: "/todos-os-disparos", label: "Todos os disparos", icone: "envio", grupo: "Vendas", etapa: 8 },
  // Decisão #56: o Admin da Empresa vê e cuida dos leads de todos os usuários da empresa.
  { href: "/leads", label: "Leads", icone: "usuarios", grupo: "Vendas", etapa: 7 },
  // Decisão #371 (muda a #92): o Admin NÃO vê as conversas da equipe; esta tela lista só as que o usuário compartilhou por um tempo
  { href: "/conversas", label: "Conversas IA", icone: "bot", grupo: "Vendas", etapa: 10 },
  { href: "/sdr", label: "SDR", icone: "sdr", grupo: "Reativação", etapa: 17, abreBloqueado: true },
  { href: "/usuarios", label: "Usuários", icone: "usuarios", grupo: "Administrativo", etapa: 5 },
  { href: "/empresas", label: "Empresas", icone: "empresa", grupo: "Administrativo", etapa: 4 },
  // Decisão #452: o Admin da Empresa tem o Atendimento IA da empresa (sem a trava de permissão, que é só do Usuário)
  ...ATENDIMENTO_IA.map(({ permissao: _p, ...i }) => i),
  { href: "/configuracoes", label: "Configurações", icone: "config", grupo: "Configurações", etapa: 12 },
  // Decisão #81: o Admin recebe os avisos de todos os usuários da empresa
  { href: "/avisos", label: "Avisos", icone: "logs", grupo: "Configurações", etapa: 10 },
  { href: "/aparencia", label: "Aparência", icone: "config", grupo: "Configurações", etapa: 19 },
  // Decisão #198: roleta dos leads das redes sociais (só quem tem plano Business com Redes Sociais; a tela explica quando não tem)
  { href: "/roleta", label: "Roleta", icone: "usuarios", grupo: "Configurações", etapa: 13 },
  { href: "/logs", label: "Logs", icone: "logs", grupo: "Sistema", etapa: 12 },
  // Decisão #166: a verificação em duas etapas vale para todos os perfis
  { href: "/seguranca", label: "Segurança", icone: "config", grupo: "Sistema", etapa: 14 },
  { href: "/ajuda", label: "Ajuda", icone: "ajuda", grupo: "Sistema", etapa: 12 },
];

const SUPERADMIN: ItemMenu[] = [
  { href: "/dashboard", label: "Dashboard", icone: "dashboard", grupo: "Principal", etapa: 3 },
  // Decisão #102: quem está online, suporte em tempo real e mensagens aos usuários
  { href: "/online", label: "Online", icone: "usuarios", grupo: "Principal", etapa: 13 },
  { href: "/atendimento", label: "Atendimento", icone: "ajuda", grupo: "Principal", etapa: 13 },
  { href: "/comunicados", label: "Mensagens aos usuários", icone: "envio", grupo: "Principal", etapa: 13 },
  // Decisão #33: pedidos de compra por PIX com confirmação manual.
  { href: "/pedidos", label: "Pedidos", icone: "pagamento", grupo: "Vendas", etapa: 4 },
  { href: "/todos-os-disparos", label: "Todos os disparos", icone: "envio", grupo: "Vendas", etapa: 8 },
  { href: "/disparos-por-usuarios", label: "Disparos por usuários", icone: "usuarios", grupo: "Vendas", etapa: 8 },
  { href: "/campanhas", label: "Campanhas", icone: "play", grupo: "Vendas", etapa: 8 },
  { href: "/leads", label: "Leads", icone: "usuarios", grupo: "Vendas", etapa: 7 },
  // Decisão #92: o Super Admin vê todas as conversas e responde as dele
  { href: "/conversas", label: "Conversas IA", icone: "bot", grupo: "Vendas", etapa: 10 },
  { href: "/arquivos", label: "Arquivos", icone: "pasta", grupo: "Vendas", etapa: 8 },
  { href: "/empresas", label: "Empresas", icone: "empresa", grupo: "Administrativo", etapa: 4 },
  { href: "/usuarios-individuais", label: "Usuários Individuais", icone: "usuarios", grupo: "Administrativo", etapa: 4 },
  { href: "/despesas-ia", label: "Despesas com IA", icone: "dashboard", grupo: "Administrativo", etapa: 9 },
  { href: "/relatorios/empresarial", label: "Relatório Business", icone: "empresa", grupo: "Administrativo", subgrupo: "Relatório", etapa: 11 },
  { href: "/relatorios/individual", label: "Relatório Individual", icone: "usuarios", grupo: "Administrativo", subgrupo: "Relatório", etapa: 11 },
  { href: "/relatorios/leads-empresarial", label: "Leads Business", icone: "usuarios", grupo: "Administrativo", subgrupo: "Relatório", etapa: 11 },
  { href: "/relatorios/lead-individual", label: "Lead Individual", icone: "usuarios", grupo: "Administrativo", subgrupo: "Relatório", etapa: 11 },
  // Decisão #96: relatório de campanhas por conta e período
  { href: "/relatorios/campanhas", label: "Relatório de campanhas", icone: "envio", grupo: "Administrativo", subgrupo: "Relatório", etapa: 11 },
  // Decisão #106: gestão financeira (só o Super Admin)
  { href: "/financeiro", label: "Painel financeiro", icone: "pagamento", grupo: "Administrativo", subgrupo: "Financeiro", etapa: 16 },
  { href: "/financeiro/lancamentos", label: "Lançamentos", icone: "pagamento", grupo: "Administrativo", subgrupo: "Financeiro", etapa: 16 },
  { href: "/financeiro/contas", label: "Contas a pagar e receber", icone: "pagamento", grupo: "Administrativo", subgrupo: "Financeiro", etapa: 16 },
  { href: "/financeiro/fixas", label: "Despesas fixas", icone: "pagamento", grupo: "Administrativo", subgrupo: "Financeiro", etapa: 16 },
  { href: "/financeiro/relatorios", label: "Relatórios financeiros", icone: "pagamento", grupo: "Administrativo", subgrupo: "Financeiro", etapa: 16 },
  { href: "/financeiro/configuracoes", label: "Configurações financeiras", icone: "config", grupo: "Administrativo", subgrupo: "Financeiro", etapa: 16 },
  // Decisão #27: Super Admin configura os planos e a forma de pagamento.
  { href: "/planos", label: "Planos", icone: "planos", grupo: "Configurações", etapa: 4 },
  { href: "/pagamento", label: "Pagamento", icone: "pagamento", grupo: "Configurações", etapa: 4 },
  // Decisão #320: IPs (proxies) dos números de WhatsApp dos clientes — só o Super Admin
  { href: "/ips", label: "IPs dos WhatsApp", icone: "config", grupo: "Configurações", etapa: 20 },
  // Decisões #74, #296 e #452: o Super Admin tem o próprio Atendimento IA (paridade) e as orientações do suporte e do Fale conosco
  ...ATENDIMENTO_IA.map(({ permissao: _p, ...i }) => i),
  { href: "/atendimento-ia/suporte", label: "Suporte e Fale conosco", icone: "ajuda", grupo: "Atendimento IA", subgrupo: "Conferir", etapa: 9 },
  // Decisão #97: logos da marca para baixar
  { href: "/logos", label: "Logos", icone: "pasta", grupo: "Configurações", etapa: 11 },
  // Decisão #88: dados do responsável na Política de Privacidade e nos Termos
  { href: "/dados-legais", label: "Dados legais", icone: "logs", grupo: "Configurações", etapa: 9 },
  // Decisão #51: WhatsApp da plataforma (avisos do sistema).
  { href: "/numero-plataforma", label: "Número da plataforma", icone: "whatsapp", grupo: "Configurações", etapa: 6 },
  // Decisão #62: o Super Admin também envia, pelo próprio WhatsApp.
  { href: "/whatsapp", label: "Meu WhatsApp", icone: "whatsapp", grupo: "Configurações", etapa: 6 },
  // Decisão #94: o Super Admin também tem avisos e endereço de anúncios
  { href: "/avisos", label: "Avisos", icone: "logs", grupo: "Configurações", etapa: 10 },
  { href: "/aparencia", label: "Aparência", icone: "config", grupo: "Configurações", etapa: 19 },
  { href: "/leads-anuncios", label: "Leads de anúncios", icone: "play", grupo: "Configurações", etapa: 10 },
  // Decisão #65: faixa global de horário, feriados e a janela do Super Admin.
  { href: "/regras-envio", label: "Regras de envio", icone: "config", grupo: "Configurações", etapa: 8 },
  // Decisões #72 e #77: IA trocável e despesas com IA
  { href: "/inteligencia-artificial", label: "Inteligência Artificial", icone: "bot", grupo: "Configurações", etapa: 9 },
  // Decisão #99: o Super Admin vê os logs de todas as contas
  { href: "/logs", label: "Logs", icone: "logs", grupo: "Sistema", etapa: 12 },
  // Decisão #105: verificação em duas etapas do Super Admin
  { href: "/seguranca", label: "Segurança", icone: "config", grupo: "Sistema", etapa: 14 },
  { href: "/ajuda", label: "Ajuda", icone: "ajuda", grupo: "Sistema", etapa: 12 },
];

/** Nome da tela pelo endereço (usado no menu Online — decisão #102). */
export function nomeDaTela(pathname: string | null | undefined): string {
  if (!pathname) return "—";
  const todos = [...SUPERADMIN, ...ADMIN_EMPRESA, ...USUARIO];
  const achado = todos.filter((i) => pathname === i.href || pathname.startsWith(i.href + "/")).sort((a, b) => b.href.length - a.href.length)[0];
  return achado?.label ?? pathname;
}

// ===== Módulo SDR (decisão #256) =====
// Quem entra em /sdr vê o menu do SDR (no lugar do menu do FilaPro), com "Voltar ao FilaPro" no rodapé do menu.
// As telas de cada item chegam por etapas; até lá abrem uma página avisando em que etapa ficam prontas.
const SDR_MENU: ItemMenu[] = [
  { href: "/sdr", label: "Dashboard SDR", icone: "dashboard", grupo: "Principal", etapa: 1 },
  { href: "/sdr/scripts", label: "Scripts", icone: "pasta", grupo: "Reativação", etapa: 2, soDono: true },
  { href: "/sdr/treinamento", label: "Treinamento da IA", icone: "bot", grupo: "Reativação", etapa: 2, soDono: true },
  { href: "/sdr/acoes", label: "Ações", icone: "play", grupo: "Reativação", etapa: 3, soDono: true },
  { href: "/sdr/leads", label: "Leads", icone: "usuarios", grupo: "Reativação", etapa: 5 },
  { href: "/sdr/fila", label: "Fila de envio", icone: "envio", grupo: "Reativação", etapa: 5, soDono: true },
  { href: "/sdr/painel", label: "Painel", icone: "dashboard", grupo: "Reativação", etapa: 5 },
  { href: "/sdr/atendimento", label: "Painel de Atendimento", icone: "bot", grupo: "Reativação", etapa: 5 },
  { href: "/sdr/whatsapp", label: "WhatsApp do SDR", icone: "whatsapp", grupo: "Reativação", etapa: 4, soDono: true },
  { href: "/sdr/configuracoes", label: "Configurações", icone: "config", grupo: "Reativação", etapa: 6, soDono: true },
  { href: "/sdr/conversas", label: "Conversas IA", icone: "bot", grupo: "Reativação", etapa: 5 },
];
const SDR_MENU_ADMIN: ItemMenu[] = [...SDR_MENU];

/** O endereço é do módulo SDR? */
export const ehAreaSdr = (pathname: string) => pathname === "/sdr" || pathname.startsWith("/sdr/");

/** Menu do SDR conforme o perfil (o Super Admin não usa o SDR). */
export function menuSdr(cargo: CargoMenu, dono = true): ItemMenu[] {
  if (cargo === "SUPERADMIN") return [];
  return ORDEM_GRUPOS.flatMap((g) => (cargo === "ADMIN_EMPRESA" ? SDR_MENU_ADMIN : SDR_MENU).filter((i) => i.grupo === g && (dono || !i.soDono)));
}

/** Telas que continuam liberadas mesmo com o plano principal vencido (conta só com o SDR). */
const SEMPRE_LIBERADAS = ["/seguranca", "/ajuda"];

/** Marca os cadeados do menu do FilaPro: plano principal vencido bloqueia tudo (menos Segurança e Ajuda); sem SDR contratado, o item SDR fica com cadeado. */
function aplicarAcesso(itens: ItemMenu[], acesso?: AcessoMenu): ItemMenu[] {
  if (!acesso) return itens;
  return itens.map((i) => {
    if (i.href === "/sdr") return acesso.sdr ? i : { ...i, bloqueado: true };
    if (!acesso.principal && !SEMPRE_LIBERADAS.includes(i.href)) return { ...i, bloqueado: true };
    return i;
  });
}

export function menuDoCargo(cargo: CargoMenu, permissoes?: string[], acesso?: AcessoMenu): ItemMenu[] {
  const todos = cargo === "SUPERADMIN" ? SUPERADMIN : cargo === "ADMIN_EMPRESA" ? ADMIN_EMPRESA : USUARIO;
  // Usuário: só as telas liberadas pelo Admin (decisão #47).
  const itens = permissoes ? todos.filter((i) => !i.permissao || permissoes.includes(i.permissao)) : todos;
  // Ordena pelos grupos, mantendo a ordem interna de cada grupo.
  return aplicarAcesso(ORDEM_GRUPOS.flatMap((g) => itens.filter((i) => i.grupo === g)), acesso);
}

/** O perfil pode abrir esta rota? Itens com cadeado não abrem (exceto a tela de contratação do SDR em /sdr). */
export function rotaPermitida(cargo: CargoMenu, pathname: string, permissoes?: string[], acesso?: AcessoMenu): boolean {
  if (ehAreaSdr(pathname)) {
    if (cargo === "SUPERADMIN") return false;
    if (cargo === "USUARIO" && permissoes && !permissoes.includes("sdr")) return false;
    // /sdr abre sempre (mostra a contratação quando o SDR está bloqueado); as demais telas só com o SDR em dia
    return pathname === "/sdr" || !acesso || acesso.sdr;
  }
  const item = menuDoCargo(cargo, permissoes, acesso).find((i) => pathname === i.href || pathname.startsWith(i.href + "/"));
  return !!item && !item.bloqueado;
}

export function itemDaRota(cargo: CargoMenu, pathname: string, permissoes?: string[], acesso?: AcessoMenu): ItemMenu | undefined {
  return menuDoCargo(cargo, permissoes, acesso).find((i) => pathname === i.href || pathname.startsWith(i.href + "/"));
}

/** Para onde mandar quem abriu uma tela que não pode: o Dashboard, ou o SDR quando só ele está liberado. */
export const telaInicial = (acesso?: AcessoMenu) => (acesso && !acesso.principal ? "/sdr" : "/dashboard");
