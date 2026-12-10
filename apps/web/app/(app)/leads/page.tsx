// Leads (etapa 7). Uma tela para os três perfis (decisão #56):
// Usuário → só os próprios leads; Admin da Empresa → leads de todos os usuários da empresa;
// Super Admin → todos, com filtro por empresa / usuário individual / os próprios.
import { senhaPendente } from "@/lib/auth/cofre-estado";
import { redirect } from "next/navigation";
import { prisma, Cargo, Modulo, StatusLead, type Prisma } from "@filapro/db";
import { obterSessao } from "@/lib/auth/session";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import Cabecalho from "@/components/app/Cabecalho";
import { donosPermitidos, filtroDaLista, permissoesLeads, type Ator } from "@/lib/leads";
import { LISTA_STATUS } from "@/lib/leads-status";
import { formatarTelefone } from "@/lib/telefone";
import ListaLeads from "./ListaLeads";
import FunilLeads, { type ColunaFunil } from "./FunilLeads";
import GavetaAdicionar from "./GavetaAdicionar";
import FiltroTemperatura from "./FiltroTemperatura";
import type { LinhaTabela } from "./tipos";
import AdicionarLeads from "./AdicionarLeads";
import ImportacoesEmAndamento from "./ImportacoesEmAndamento";
import { painelImportacoes } from "@/lib/importacoes-painel";
import PainelPacotes from "./PainelPacotes";
import BotaoAdicionarCelular from "./BotaoAdicionarCelular";
import { protegerTela } from "@/lib/auth/tela";
import Link from "next/link";
import { Lock } from "@/components/icons";
import CofreCadeado, { AcessoAberto } from "@/components/app/CofreCadeado";
import { cofreLiberado } from "@/lib/auth/cofre";

export const dynamic = "force-dynamic";
const POR_PAGINA = 15;
/** Leads mostrados em cada coluna do Funil (os mais recentes) */
const LIMITE_FUNIL = 5;

type Busca = { visao?: string; quadro?: string; q?: string; usuario?: string; conta?: string; status?: string; situacao?: string; pacote?: string; qualificacao?: string; pagina?: string; ordem?: string; dir?: string };

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Busca> }) {
  await protegerTela(); // trava da tela antes de qualquer dado (decisão #130)
  const s = await obterSessao();
  if (!s) redirect("/login");
  const u = s.usuario;
  const empresaSdr = u.empresaId ? await prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { sdrAte: true } }) : null;
  const a: Ator = { id: u.id, cargo: u.cargo, empresaId: u.empresaId, empresa: u.empresa ? { modulo: u.empresa.modulo } : null };
  const f = await searchParams;
  const pagina = Math.max(1, parseInt(f.pagina || "1", 10) || 1);
  const visao: "lista" | "funil" = f.visao === "funil" ? "funil" : "lista";

  // Super Admin (decisão #214): os leads dele ficam separados dos dos demais usuários, que só abrem com a senha do cofre
  const sa = u.cargo === Cargo.SUPERADMIN;
  const quadro: "meus" | "usuarios" | null = sa ? (f.quadro === "usuarios" ? "usuarios" : "meus") : null;
  const liberado = cofreLiberado(s);
  // Filtro da lista (o mesmo da exportação em CSV — Módulo 5, M5)
  const q = (f.q || "").trim();
  const { escopo, where } = filtroDaLista(a, quadro, f);

  const abas = sa && (
    <div className="flex flex-wrap gap-2 mt-3" role="tablist" aria-label="Quadros de leads">
      <Link href="/leads?quadro=meus" role="tab" aria-selected={quadro === "meus"} data-testid="aba-meus" className={quadro === "meus" ? "btn-primary" : "btn-ghost"}>Meus leads</Link>
      <Link href="/leads?quadro=usuarios" role="tab" aria-selected={quadro === "usuarios"} data-testid="aba-usuarios" className={`${quadro === "usuarios" ? "btn-primary" : "btn-ghost"} inline-flex items-center gap-1.5`}>
        {!liberado && <Lock size={13} />} Leads dos usuários
      </Link>
    </div>
  );
  // Abas Lista / Funil (decisão #366): a escolha vai na URL e leva junto o quadro e os filtros
  const manter = new URLSearchParams(Object.entries({ ...(quadro ? { quadro } : {}), q: f.q ?? "", usuario: f.usuario ?? "", conta: f.conta ?? "", situacao: f.situacao ?? "", pacote: f.pacote ?? "", qualificacao: f.qualificacao ?? "" }).filter(([, v]) => v));
  const linkVisao = (v: "lista" | "funil") => { const sp = new URLSearchParams(manter); if (v === "funil") sp.set("visao", "funil"); return `/leads${sp.size ? `?${sp.toString()}` : ""}`; };
  const abasVisao = (
    <>
      {/* Computador: botões com a explicação */}
      <div className="flex flex-wrap gap-2 mt-3 max-lg:hidden" role="tablist" aria-label="Forma de ver os leads" data-testid="abas-visao">
        {([["lista", "Lista", "para trabalhar em volume"], ["funil", "Funil", "leads por etapa"]] as const).map(([v, r, d]) => (
          <Link key={v} href={linkVisao(v)} role="tab" aria-selected={visao === v} data-testid={`aba-${v}`} className={visao === v ? "btn-primary" : "btn-ghost"} scroll={false} replace>
            {r} <span className="text-[11px] opacity-75 font-normal">• {d}</span>
          </Link>
        ))}
      </div>
      {/* Celular: seletor compacto Lista | Funil */}
      <div className="grid grid-cols-2 rounded-xl p-[3px] mt-2.5 lg:hidden" style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }} role="tablist" aria-label="Forma de ver os leads" data-testid="abas-visao-celular">
        {([["lista", "Lista"], ["funil", "Funil"]] as const).map(([v, r]) => (
          <Link key={v} href={linkVisao(v)} role="tab" aria-selected={visao === v} className="text-center text-[13px] font-bold py-2 rounded-[10px]" style={visao === v ? { background: "var(--primary)", color: "#fff" } : { color: "var(--muted)" }} scroll={false} replace>{r}</Link>
        ))}
      </div>
    </>
  );
  if (quadro === "usuarios" && !liberado) {
    return (
      <section className="flex-1 flex flex-col">
        <Cabecalho rotulo="Super Admin • Leads" titulo="Leads dos usuários" descricao="Os leads dos demais usuários ficam protegidos por uma senha de uso único, enviada ao seu WhatsApp." />
        {abas}
        <CofreCadeado senhaPendente={senhaPendente(s)} modo="leads" titulo="Leads dos usuários protegidos" descricao="Peça a senha: ela chega agora no seu WhatsApp (pelo número da plataforma), vale 5 minutos e só pode ser usada uma vez. Depois de digitar, o acesso fica liberado por 20 minutos." />
      </section>
    );
  }

  // Ordenação pelo cabeçalho (decisão #263): nome, status, qualificação da IA ou origem. Vazios ficam por último.
  const ordem = ["nome", "status", "qualificacao", "origem"].includes(f.ordem ?? "") ? (f.ordem as "nome" | "status" | "qualificacao" | "origem") : "";
  const dir: "asc" | "desc" = f.dir === "desc" ? "desc" : "asc";
  const orderBy: Prisma.LeadOrderByWithRelationInput[] = [
    ...(ordem === "nome" ? [{ nome: dir }] : ordem === "status" ? [{ status: dir }] : ordem === "qualificacao" ? [{ qualificacao: { sort: dir, nulls: "last" as const } }] : ordem === "origem" ? [{ origem: { sort: dir, nulls: "last" as const } }] : []),
    { criadoEm: "desc" },
  ];
  // Quantidade por status (com os demais filtros, menos o de status): alimenta a faixa da Lista e o total de cada coluna do Funil
  const semStatus = filtroDaLista(a, quadro, { ...f, status: undefined }).where;
  const incluir = { usuario: { select: { nome: true } }, empresa: { select: { nome: true } }, pacote: { select: { nome: true } } } as const;
  const [total, leads, totalGeral, donosTodos, contas, porStatus] = await Promise.all([
    prisma.lead.count({ where }),
    visao === "lista"
      ? prisma.lead.findMany({ where, orderBy, skip: (pagina - 1) * POR_PAGINA, take: POR_PAGINA, include: incluir })
      : Promise.resolve([]),
    prisma.lead.count({ where: escopo }),
    donosPermitidos(a),
    quadro === "usuarios"
      ? prisma.empresa.findMany({ select: { id: true, nome: true, codigo: true, modulo: true }, orderBy: [{ modulo: "desc" }, { nome: "asc" }] })
      : Promise.resolve([]),
    prisma.lead.groupBy({ by: ["status"], where: semStatus, _count: { _all: true } }),
  ]);
  const contagem: Record<string, number> = Object.fromEntries(porStatus.map((x) => [x.status, x._count._all]));

  // Sem o cofre aberto, o Super Admin só cadastra leads para si mesmo
  const donos = sa && !liberado ? donosTodos.filter((d) => d.id === u.id) : donosTodos;

  // Pacotes de leads dos donos que esta tela alcança (Módulo 5, #355). Na lista e no painel, o Super Admin vê "meus" ou "usuários" conforme o quadro.
  const pacotesTodos = await prisma.pacoteLeads.findMany({
    where: { usuarioId: { in: donos.map((d) => d.id) } },
    select: { id: true, nome: true, usuarioId: true, _count: { select: { leads: true } } },
    orderBy: { nome: "asc" },
  });
  const donoPorId = new Map(donos.map((d) => [d.id, d] as const));
  const rotuloDono = (id: string) => { const d = donoPorId.get(id); return d ? (d.id === u.id ? "Você" : `${d.codigo} • ${d.nome}`) : ""; };
  const pacotesDaTela = quadro === "meus" ? pacotesTodos.filter((p) => p.usuarioId === u.id) : quadro === "usuarios" ? pacotesTodos.filter((p) => p.usuarioId !== u.id) : pacotesTodos;
  const comDono = u.cargo !== Cargo.USUARIO && quadro !== "meus";
  const linkPacote = (id: string) => `/leads?${new URLSearchParams({ ...(quadro ? { quadro } : {}), pacote: id, situacao: "todos" }).toString()}`;

  const paraLinha = (l: (typeof leads)[number]): LinhaTabela => ({
    id: l.id,
    codigo: l.codigo,
    nome: l.nome,
    telefone: l.telefone,
    telefoneFmt: formatarTelefone(l.telefone),
    status: l.status,
    ativo: l.ativo,
    pediuSairEm: l.pediuSairEm?.toISOString() ?? null,
    origem: l.origem,
    temFoto: !!l.fotoId,
    qualificacao: l.qualificacao,
    qualificacaoMotivo: l.qualificacaoMotivo,
    qualificacaoEm: l.qualificacaoEm?.toISOString() ?? null,
    usuario: `${l.codigoUsuario} • ${l.usuario.nome}`,
    conta: l.empresa ? `${l.codigoEmpresa} • ${l.empresa.nome}` : "Super Admin",
    pacote: l.pacote?.nome ?? "—",
  });
  const linhas = leads.map(paraLinha);

  // Funil: os leads mais recentes de cada etapa (com os demais filtros) e o total real da etapa
  let colunas: ColunaFunil[] = [];
  if (visao === "funil") {
    colunas = await Promise.all(LISTA_STATUS.map(async (st) => {
      const lista = await prisma.lead.findMany({ where: { AND: [semStatus, { status: st }] }, orderBy: { criadoEm: "desc" }, take: LIMITE_FUNIL, include: incluir });
      const sp = new URLSearchParams(Object.entries({ ...(quadro ? { quadro } : {}), q: f.q ?? "", usuario: f.usuario ?? "", conta: f.conta ?? "", situacao: f.situacao ?? "", pacote: f.pacote ?? "", qualificacao: f.qualificacao ?? "", status: st }).filter(([, v]) => v));
      return { status: st, total: contagem[st] ?? 0, leads: lista.map(paraLinha), verTodos: `/leads?${sp.toString()}` };
    }));
  }
  const pode = permissoesLeads(a);
  const sdrLiberado = !!empresaSdr?.sdrAte && empresaSdr.sdrAte.getTime() > Date.now();
  const mostraDono = u.cargo !== Cargo.USUARIO && quadro !== "meus";
  const mostraConta = sa && quadro !== "meus";

  const titulo =
    u.cargo === Cargo.SUPERADMIN
      ? { rotulo: "Super Admin • Leads", titulo: "Leads", descricao: "Seus leads ficam separados dos leads dos usuários, que só abrem com a senha enviada ao seu WhatsApp." }
      : u.cargo === Cargo.ADMIN_EMPRESA
        ? { rotulo: "Admin • Leads", titulo: "Leads da empresa", descricao: "Leads de todos os usuários da empresa. Cadastre ou importe escolhendo o usuário dono do lead." }
        : { rotulo: "Leads", titulo: "Seus leads", descricao: "Adicione um a um ou cole vários de uma vez." };

  // Importação com teste de WhatsApp em andamento (ou terminada há pouco): a tela mostra o progresso/relatório ao voltar (decisão #213)
  const importacaoRecente = await prisma.importacaoLeads.findFirst({
    // Importação esperando o dia seguinte não abre a gaveta (o andamento fica na lista do fim da tela)
    where: { atorId: u.id, OR: [{ status: "VERIFICANDO", OR: [{ aguardaAte: null }, { aguardaAte: { lte: new Date() } }] }, { criadoEm: { gte: new Date(Date.now() - 10 * 60_000) } }] },
    orderBy: { criadoEm: "desc" },
    select: { id: true },
  });
  const importacoesAndamento = await painelImportacoes(u.id);
  // Donos sem WhatsApp conectado agora: a tela de adicionar leads avisa que a lista entra na fila e começa a validar quando conectar
  const comWhats = new Set((await prisma.whatsappSessao.findMany({ where: { OR: [{ id: { in: donos.map((d) => d.id) } }, { usuarioId: { in: donos.map((d) => d.id) } }], sdr: false, status: "CONECTADO", bloqueada: false }, select: { id: true, usuarioId: true } })).flatMap((x) => [x.id, x.usuarioId]));
  const donosSemWhatsapp = donos.filter((d) => !comWhats.has(d.id)).map((d) => d.id);
  return (
    <PaginaFixa>
      {/* Funil e Lista: o cabeçalho (título + abas) fica fixo no topo (começa já na posição em que gruda: margem negativa = padding do <main>, sem "pulo" ao rolar); o que rola é cortado na borda de baixo dele (sem fundo fosco) */}
      <CabecalhoFixo testid="cabecalho-leads">
        <Cabecalho compacto rotulo={titulo.rotulo} titulo={<>{titulo.titulo} <small className="lg:hidden text-[13px] font-bold" style={{ color: "var(--muted)" }}>{totalGeral.toLocaleString("pt-BR")}</small></>} descricao={titulo.descricao} direita={visao === "lista" ? <BotaoAdicionarCelular /> : undefined} />
        {abas}
        {abasVisao}
      </CabecalhoFixo><AreaRolagem>
      {sa && liberado && s.cofreAcessoAte && <AcessoAberto ateIso={s.cofreAcessoAte.toISOString()} modo="leads" rotulo="Leads dos usuários" />}
      {visao === "funil" ? (
        <div className="mt-3 grid gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <FiltroTemperatura atual={f.qualificacao ?? ""} href={(v) => { const sp = new URLSearchParams(manter); sp.set("visao", "funil"); sp.delete("qualificacao"); if (v) sp.set("qualificacao", v); return `/leads?${sp.toString()}`; }} />
          </div>
          <FunilLeads colunas={colunas} perfil={u.cargo} pode={pode} sdrLiberado={sdrLiberado} mostraDono={mostraDono} mostraConta={mostraConta} limite={LIMITE_FUNIL} />
        </div>
      ) : (
        <>
          {/* Adicionar leads em gaveta (decisão #366): só abre quando o usuário clica no botão (nunca sozinha) */}
          <GavetaAdicionar>
            <AdicionarLeads
              donos={donos.map((d) => ({
                id: d.id,
                rotulo: d.id === u.id ? `${d.codigo} • Você (${d.nome})` : `${d.codigo} • ${d.nome}${u.cargo === Cargo.SUPERADMIN && d.empresa ? ` (${d.empresa.nome})` : ""}`,
              }))}
              escolherDono={pode.escolherDono && (!sa || liberado)}
              meuId={u.id}
              importacaoRecente={importacaoRecente?.id ?? null}
              donosSemWhatsapp={donosSemWhatsapp}
              pacotes={pacotesTodos.map((p) => ({ id: p.id, nome: p.nome, donoId: p.usuarioId, total: p._count.leads }))}
            />
          </GavetaAdicionar>
          <div className="mt-3 min-w-0">
            <ListaLeads
              linhas={linhas}
              total={total}
              totalGeral={totalGeral}
              pagina={pagina}
              porPagina={POR_PAGINA}
              filtros={{ q, usuario: f.usuario ?? "", conta: f.conta ?? "", status: f.status ?? "", situacao: f.situacao ?? "", pacote: f.pacote ?? "", qualificacao: f.qualificacao ?? "" }}
              pacotes={pacotesDaTela.map((p) => ({ id: p.id, rotulo: `${p.nome}${comDono ? ` — ${rotuloDono(p.usuarioId)}` : ""}`, total: p._count.leads }))}
              contagem={contagem}
              ordenacao={{ ordem, dir }}
              perfil={u.cargo}
              pode={pode}
              usuarios={u.cargo === Cargo.USUARIO ? [] : donos.filter((d) => d.cargo === Cargo.USUARIO).map((d) => ({ id: d.id, rotulo: `${d.codigo} • ${d.nome}${u.cargo === Cargo.SUPERADMIN && d.empresa ? ` (${d.empresa.nome})` : ""}` }))}
              quadro={quadro}
              sdrLiberado={sdrLiberado}
              contas={contas.map((c) => ({ id: c.id, rotulo: `${c.codigo} • ${c.nome}`, grupo: c.modulo === Modulo.EMPRESARIAL ? "Empresas" : "Usuários individuais" }))}
            />
            <PainelPacotes mostraDono={comDono} pacotes={pacotesDaTela.map((p) => ({ id: p.id, nome: p.nome, total: p._count.leads, dono: rotuloDono(p.usuarioId), href: linkPacote(p.id) }))} />
          </div>
        </>
      )}
      {/* Fim da tela: importações em andamento (pacote, total, liberados, falta testar, descarte, tempo e barra) — some ao terminar */}
      <ImportacoesEmAndamento inicial={importacoesAndamento} />
    </AreaRolagem></PaginaFixa>
  );
}
