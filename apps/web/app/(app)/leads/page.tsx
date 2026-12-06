// Leads (etapa 7). Uma tela para os três perfis (decisão #56):
// Usuário → só os próprios leads; Admin da Empresa → leads de todos os usuários da empresa;
// Super Admin → todos, com filtro por empresa / usuário individual / os próprios.
import { senhaPendente } from "@/lib/auth/cofre-estado";
import { redirect } from "next/navigation";
import { prisma, Cargo, Modulo, StatusLead, type Prisma } from "@filapro/db";
import { obterSessao } from "@/lib/auth/session";
import Cabecalho from "@/components/app/Cabecalho";
import { donosPermitidos, escopoLeads, permissoesLeads, type Ator } from "@/lib/leads";
import { LISTA_STATUS } from "@/lib/leads-status";
import { formatarTelefone } from "@/lib/telefone";
import ListaLeads, { type LinhaTabela } from "./ListaLeads";
import AdicionarLeads from "./AdicionarLeads";
import { protegerTela } from "@/lib/auth/tela";
import Link from "next/link";
import { Lock } from "@/components/icons";
import CofreCadeado, { AcessoAberto } from "@/components/app/CofreCadeado";
import { cofreLiberado } from "@/lib/auth/cofre";

export const dynamic = "force-dynamic";
const POR_PAGINA = 15;

type Busca = { quadro?: string; q?: string; usuario?: string; conta?: string; status?: string; situacao?: string; pagina?: string; ordem?: string; dir?: string };

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Busca> }) {
  await protegerTela(); // trava da tela antes de qualquer dado (decisão #130)
  const s = await obterSessao();
  if (!s) redirect("/login");
  const u = s.usuario;
  const empresaSdr = u.empresaId ? await prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { sdrAte: true } }) : null;
  const a: Ator = { id: u.id, cargo: u.cargo, empresaId: u.empresaId, empresa: u.empresa ? { modulo: u.empresa.modulo } : null };
  const f = await searchParams;
  const pagina = Math.max(1, parseInt(f.pagina || "1", 10) || 1);

  // Super Admin (decisão #214): os leads dele ficam separados dos dos demais usuários, que só abrem com a senha do cofre
  const sa = u.cargo === Cargo.SUPERADMIN;
  const quadro: "meus" | "usuarios" | null = sa ? (f.quadro === "usuarios" ? "usuarios" : "meus") : null;
  const liberado = cofreLiberado(s);
  const escopo: Prisma.LeadWhereInput = quadro === "meus" ? { usuarioId: u.id } : quadro === "usuarios" ? { usuarioId: { not: u.id } } : escopoLeads(a);

  // Filtros
  const where: Prisma.LeadWhereInput = { AND: [escopo] };
  const e = where.AND as Prisma.LeadWhereInput[];
  const q = (f.q || "").trim();
  if (q) {
    const dig = q.replace(/\D/g, "");
    e.push({
      OR: [
        { nome: { contains: q, mode: "insensitive" } },
        { codigo: { equals: q.toUpperCase() } },
        ...(dig.length >= 4 ? [{ telefone: { contains: dig } }] : []),
      ],
    });
  }
  if (f.usuario && u.cargo !== Cargo.USUARIO && quadro !== "meus") e.push({ usuarioId: f.usuario });
  if (f.conta && quadro === "usuarios") e.push({ empresaId: f.conta });
  if (f.status && LISTA_STATUS.includes(f.status as never)) e.push({ status: f.status as StatusLead });
  if (f.situacao === "inativos") e.push({ ativo: false });
  else if (f.situacao !== "todos") e.push({ ativo: true });

  const abas = sa && (
    <div className="flex flex-wrap gap-2 mt-3" role="tablist" aria-label="Quadros de leads">
      <Link href="/leads?quadro=meus" role="tab" aria-selected={quadro === "meus"} data-testid="aba-meus" className={quadro === "meus" ? "btn-primary" : "btn-ghost"}>Meus leads</Link>
      <Link href="/leads?quadro=usuarios" role="tab" aria-selected={quadro === "usuarios"} data-testid="aba-usuarios" className={`${quadro === "usuarios" ? "btn-primary" : "btn-ghost"} inline-flex items-center gap-1.5`}>
        {!liberado && <Lock size={13} />} Leads dos usuários
      </Link>
    </div>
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
  const [total, leads, totalGeral, donosTodos, contas] = await Promise.all([
    prisma.lead.count({ where }),
    prisma.lead.findMany({
      where,
      orderBy,
      skip: (pagina - 1) * POR_PAGINA,
      take: POR_PAGINA,
      include: { usuario: { select: { nome: true } }, empresa: { select: { nome: true } } },
    }),
    prisma.lead.count({ where: escopo }),
    donosPermitidos(a),
    quadro === "usuarios"
      ? prisma.empresa.findMany({ select: { id: true, nome: true, codigo: true, modulo: true }, orderBy: [{ modulo: "desc" }, { nome: "asc" }] })
      : Promise.resolve([]),
  ]);

  // Sem o cofre aberto, o Super Admin só cadastra leads para si mesmo
  const donos = sa && !liberado ? donosTodos.filter((d) => d.id === u.id) : donosTodos;

  const linhas: LinhaTabela[] = leads.map((l) => ({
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
  }));

  const titulo =
    u.cargo === Cargo.SUPERADMIN
      ? { rotulo: "Super Admin • Leads", titulo: "Leads", descricao: "Seus leads ficam separados dos leads dos usuários, que só abrem com a senha enviada ao seu WhatsApp." }
      : u.cargo === Cargo.ADMIN_EMPRESA
        ? { rotulo: "Admin • Leads", titulo: "Leads da empresa", descricao: "Leads de todos os usuários da empresa. Cadastre ou importe escolhendo o usuário dono do lead." }
        : { rotulo: "Leads", titulo: "Seus leads", descricao: "Adicione um a um ou cole vários de uma vez." };

  // Importação com teste de WhatsApp em andamento (ou terminada há pouco): a tela mostra o progresso/relatório ao voltar (decisão #213)
  const importacaoRecente = await prisma.importacaoLeads.findFirst({
    where: { atorId: u.id, OR: [{ status: "VERIFICANDO" }, { criadoEm: { gte: new Date(Date.now() - 10 * 60_000) } }] },
    orderBy: { criadoEm: "desc" },
    select: { id: true },
  });
  return (
    <section className="flex-1 flex flex-col">
      <Cabecalho rotulo={titulo.rotulo} titulo={titulo.titulo} descricao={titulo.descricao} />
      {abas}
      {sa && liberado && s.cofreAcessoAte && <AcessoAberto ateIso={s.cofreAcessoAte.toISOString()} modo="leads" rotulo="Leads dos usuários" />}
      <div className="grid lg:grid-cols-[1.7fr_.6fr] gap-3 mt-3 flex-1 items-start">
        <ListaLeads
          linhas={linhas}
          total={total}
          totalGeral={totalGeral}
          pagina={pagina}
          porPagina={POR_PAGINA}
          filtros={{ q, usuario: f.usuario ?? "", conta: f.conta ?? "", status: f.status ?? "", situacao: f.situacao ?? "" }}
          ordenacao={{ ordem, dir }}
          perfil={u.cargo}
          pode={permissoesLeads(a)}
          usuarios={u.cargo === Cargo.USUARIO ? [] : donos.filter((d) => d.cargo === Cargo.USUARIO).map((d) => ({ id: d.id, rotulo: `${d.codigo} • ${d.nome}${u.cargo === Cargo.SUPERADMIN && d.empresa ? ` (${d.empresa.nome})` : ""}` }))}
          quadro={quadro}
          sdrLiberado={!!empresaSdr?.sdrAte && empresaSdr.sdrAte.getTime() > Date.now()}
          contas={contas.map((c) => ({ id: c.id, rotulo: `${c.codigo} • ${c.nome}`, grupo: c.modulo === Modulo.EMPRESARIAL ? "Empresas" : "Usuários individuais" }))}
        />
        <AdicionarLeads
          donos={donos.map((d) => ({
            id: d.id,
            rotulo: d.id === u.id ? `${d.codigo} • Você (${d.nome})` : `${d.codigo} • ${d.nome}${u.cargo === Cargo.SUPERADMIN && d.empresa ? ` (${d.empresa.nome})` : ""}`,
          }))}
          escolherDono={permissoesLeads(a).escolherDono && (!sa || liberado)}
          meuId={u.id}
          importacaoRecente={importacaoRecente?.id ?? null}
        />
      </div>
    </section>
  );
}
