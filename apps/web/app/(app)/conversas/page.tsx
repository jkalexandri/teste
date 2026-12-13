// Conversas IA (etapa 10 — decisão #92): lista de conversas à esquerda e a conversa à direita.
import { senhaPendente } from "@/lib/auth/cofre-estado";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import { redirect } from "next/navigation";
import { prisma, Cargo, type Prisma } from "@filapro/db";
import Cabecalho from "@/components/app/Cabecalho";
import { atorConversas } from "@/lib/conversas";
import { formatarTelefone } from "@/lib/telefone";
import { numerosParaCampanha } from "@/lib/campanhas";
import { chipDaConversa, filtroDoChip, montarChips } from "@/lib/conversas-chips";
import { LISTA_STATUS } from "@/lib/leads-status";
import TelaConversas from "./TelaConversas";
import CompartilhadasAdmin from "./CompartilhadasAdmin";
import { ativoAgora } from "@/lib/compartilhadas";
import ScriptAtendimento from "./ScriptAtendimento";
import { atorEmpresaIA } from "@/lib/empresa-ia";
import { MAX_SCRIPT_ATENDIMENTO } from "@/lib/script-atendimento";
import { protegerTela } from "@/lib/auth/tela";
import Link from "next/link";
import { Lock } from "@/components/icons";
import CofreCadeado, { AcessoAberto } from "@/components/app/CofreCadeado";
import { cofreLiberado } from "@/lib/auth/cofre";
import { obterSessao } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

type Busca = { quadro?: string; chip?: string; lead?: string; status?: string; temp?: string; q?: string; ver?: string };

export default async function ConversasPage({ searchParams }: { searchParams: Promise<Busca> }) {
  await protegerTela(); // trava da tela antes de qualquer dado (decisão #130)
  const a = await atorConversas().catch(() => null);
  if (!a) redirect("/dashboard");
  const sp = await searchParams;
  // Admin da Empresa (decisão #371): não vê as conversas da equipe; só as que o usuário compartilhou por um tempo
  if (a.u.cargo === Cargo.ADMIN_EMPRESA) {
    return (
      <PaginaFixa>
        <CabecalhoFixo>
          <Cabecalho rotulo="Vendas • Conversas IA" titulo="Conversas compartilhadas" descricao="Conversas que os usuários da equipe compartilharam com você por um tempo (somente leitura)." />
        </CabecalhoFixo>
        <AreaRolagem><CompartilhadasAdmin /></AreaRolagem>
      </PaginaFixa>
    );
  }
  const status = LISTA_STATUS.includes(sp.status as never) ? sp.status : "";
  const temp = ["QUENTE", "MORNO", "FRIO"].includes(sp.temp ?? "") ? sp.temp! : "";
  const q = (sp.q ?? "").trim().slice(0, 60);
  // Botões Todos / Não lidos / Sem resposta (v1.127.0 e v1.128.0)
  const ver = ["naolidos", "semresposta", "favoritas", "ocultas"].includes(sp.ver ?? "") ? sp.ver! : "";
  const soNaoLidas = ver === "naolidos";
  const digitos = q.replace(/\D/g, "");

  // Super Admin (decisão #214): as conversas dele ficam separadas das dos usuários, que só abrem com a senha do cofre
  const sa = a.u.cargo === Cargo.SUPERADMIN;
  const sessao = await obterSessao();
  const liberado = cofreLiberado(sessao);
  const quadro: "meus" | "usuarios" | null = sa ? (sp.quadro === "usuarios" ? "usuarios" : "meus") : null;
  const escopo: Prisma.LeadWhereInput = quadro === "meus" ? { usuarioId: a.u.id } : quadro === "usuarios" ? { usuarioId: { not: a.u.id } } : a.escopo;
  const abas = sa && (
    <div className="flex flex-wrap gap-2 mt-3 shrink-0" role="tablist" aria-label="Quadros de conversas">
      <Link href="/conversas?quadro=meus" role="tab" aria-selected={quadro === "meus"} data-testid="aba-meus" className={quadro === "meus" ? "btn-primary" : "btn-ghost"}>Minhas conversas</Link>
      <Link href="/conversas?quadro=usuarios" role="tab" aria-selected={quadro === "usuarios"} data-testid="aba-usuarios" className={`${quadro === "usuarios" ? "btn-primary" : "btn-ghost"} inline-flex items-center gap-1.5`}>
        {!liberado && <Lock size={13} />} Conversas dos usuários
      </Link>
    </div>
  );
  if (quadro === "usuarios" && !liberado) {
    return (
      <PaginaFixa>
        <CabecalhoFixo>
          <Cabecalho rotulo="Vendas • Conversas IA" titulo="Conversas dos usuários" descricao="As conversas dos demais usuários ficam protegidas por uma senha de uso único, enviada ao seu WhatsApp." />
        </CabecalhoFixo>
        <AreaRolagem>
        {abas}
        <CofreCadeado senhaPendente={senhaPendente(sessao)} modo="leads" titulo="Conversas dos usuários protegidas" descricao="Peça a senha: ela chega agora no seu WhatsApp (pelo número da plataforma), vale 5 minutos e só pode ser usada uma vez. Depois de digitar, o acesso fica liberado por 20 minutos." />
        </AreaRolagem>
      </PaginaFixa>
    );
  }

  const ocultosIds0 = (await prisma.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Lead" WHERE "usuarioId" = ${a.u.id} AND "ocultaEm" IS NOT NULL AND ("ultimaMensagemEm" IS NULL OR "ultimaMensagemEm" <= "ocultaEm")`).map((x) => x.id);
  // Abas por chip (decisão #282): só para quem vê as PRÓPRIAS conversas e tem mais de um WhatsApp
  const proprias = quadro === "meus" || a.u.cargo === Cargo.USUARIO;
  const chips = proprias
    ? montarChips(a.u.id, (await prisma.whatsappSessao.findMany({ where: { usuarioId: a.u.id, sdr: false, bloqueada: false }, orderBy: { ordem: "asc" }, select: { id: true, apelido: true, numero: true } })))
    : [];
  if (chips.length) {
    const grupos = await prisma.lead.groupBy({ by: ["sessaoId"], where: { ...escopo, ...(ocultosIds0.length ? { id: { notIn: ocultosIds0 } } : {}), ultimaMensagemEm: { not: null } }, _count: { _all: true }, _sum: { naoLidas: true } });
    for (const g of grupos) {
      const c = chips.find((x) => x.id === chipDaConversa(g.sessaoId, a.u.id));
      if (c) { c.conversas += g._count._all; c.naoLidas += g._sum.naoLidas ?? 0; }
    }
  }
  // Só aparece a aba do WhatsApp que tem conversa (o rótulo "WhatsApp N" continua pela posição do número). Com menos de 2 abas, a tela fica sem abas.
  for (let i = chips.length - 1; i >= 0; i--) if (chips[i]!.conversas === 0) chips.splice(i, 1);
  if (chips.length < 2) chips.length = 0;
  const chipAtivo = chips.some((c) => c.id === sp.chip) ? sp.chip! : "";
  const filtroChip = filtroDoChip(chipAtivo, a.u.id);

  // Conversas que o usuário tirou da lista (só as dele): continuam guardadas e voltam se o lead escrever depois (ultimaMensagemEm > ocultaEm)
  const ocultosIds = ocultosIds0;
  const naoOculta: Prisma.LeadWhereInput = ver === "ocultas" ? { id: { in: ocultosIds } } : ocultosIds.length ? { id: { notIn: ocultosIds } } : {};
  const onde: Prisma.LeadWhereInput = {
    ...escopo,
    ...naoOculta,
    ...(ver === "favoritas" ? { favorita: true } : {}),
    ...(filtroChip ? { AND: [filtroChip] } : {}),
    ultimaMensagemEm: { not: null },
    ...(status ? { status: status as never } : {}),
    ...(temp ? { qualificacao: temp } : {}),
    ...(soNaoLidas ? { naoLidas: { gt: 0 } } : {}),
    ...(q ? { OR: [{ nome: { contains: q, mode: "insensitive" } }, ...(digitos ? [{ telefone: { contains: digitos } }] : []), { codigo: { contains: q.toUpperCase() } }] } : {}),
  };
  // "Sem resposta" = a última mensagem da conversa é do lead (ninguém respondeu ainda): decisão #294
  if (ver === "semresposta") {
    const ids = (await prisma.lead.findMany({ where: onde, select: { id: true } })).map((l) => l.id);
    const ultimas = ids.length ? await prisma.$queryRaw<{ leadId: string; autor: string }[]>`SELECT DISTINCT ON ("leadId") "leadId", "autor"::text AS "autor" FROM "Mensagem" WHERE "leadId" = ANY(${ids}) ORDER BY "leadId", "criadoEm" DESC` : [];
    onde.AND = [...(Array.isArray(onde.AND) ? onde.AND : onde.AND ? [onde.AND] : []), { id: { in: ultimas.filter((u) => u.autor === "LEAD").map((u) => u.leadId) } }];
  }
  const lista = await prisma.lead.findMany({
    where: onde,
    // Fixadas primeiro (a fixada mais recente no topo), depois pela última mensagem
    orderBy: [{ fixadaEm: { sort: "desc", nulls: "last" } }, { ultimaMensagemEm: "desc" }],
    take: 150,
    include: {
      usuario: { select: { nome: true } },
      mensagens: { orderBy: { criadoEm: "desc" }, take: 1, select: { texto: true, tipo: true, autor: true, entrega: true } },
    },
  });

  const aberto = sp.lead ? await prisma.lead.findFirst({ where: { ...escopo, id: sp.lead }, include: { usuario: { select: { nome: true } } } }) : null;
  const mensagens = aberto
    ? (await prisma.mensagem.findMany({ where: { leadId: aberto.id }, orderBy: { criadoEm: "desc" }, take: 300 })).reverse()
    : [];
  // Compartilhamento ativo desta conversa com o Admin (decisão #371); só quem tem Admin na empresa pode compartilhar
  const compartilhamento = aberto && a.podeResponder(aberto)
    ? (await prisma.conversaCompartilhada.findMany({ where: { leadId: aberto.id, encerradaEm: null }, orderBy: { criadoEm: "desc" } })).find((c) => ativoAgora(c)) ?? null
    : null;
  const podeCompartilhar = a.u.cargo === Cargo.USUARIO && a.u.empresa?.modulo === "EMPRESARIAL";
  const arquivos = aberto && a.podeResponder(aberto)
    ? await prisma.arquivo.findMany({ where: { usuarioId: a.u.id }, orderBy: { criadoEm: "desc" }, select: { id: true, nome: true, tipo: true } })
    : [];
  // Contador "Não lidas" do botão do celular (só conversas visíveis do escopo)
  const totalNaoLidas = await prisma.lead.count({ where: { ...escopo, ...(ocultosIds0.length ? { id: { notIn: ocultosIds0 } } : {}), ultimaMensagemEm: { not: null }, naoLidas: { gt: 0 } } });
  // Fixar, favoritar, não lida e tirar da lista: só nas conversas do próprio usuário (Super Admin: só em "Minhas conversas")
  const podeAgir = a.u.cargo === Cargo.USUARIO || quadro === "meus";
  const verDono = a.u.cargo !== Cargo.USUARIO && quadro !== "meus";
  // Vários WhatsApps (decisão #95, item 7): mostra por qual número é a conversa
  const numeros = aberto ? await numerosParaCampanha(aberto.usuarioId) : [];
  const numeroDaConversa = numeros.length > 1 ? numeros.find((n) => n.id === (aberto?.sessaoId ?? aberto?.usuarioId))?.rotulo ?? null : null;

  const iaPlataformaDesligada = (await prisma.configVenda.findUnique({ where: { id: "config" }, select: { iaLeadsLigada: true } }))?.iaLeadsLigada === false;
  // Script de atendimento (decisão #243): o botão só aparece para quem pode editar a ficha da conta (administrador, conta individual e Super Admin)
  const ficha = await atorEmpresaIA().catch(() => null);
  const script = ficha?.podeEditar ? ficha.ficha.scriptAtendimento : null;
  // Script padrão definido pelo Super Admin (decisão #279): o botão "Script padrão" coloca este texto na caixa
  const scriptPadrao = script !== null ? (await prisma.configVenda.findUnique({ where: { id: "config" }, select: { scriptPadraoAtendimento: true } }))?.scriptPadraoAtendimento ?? "" : "";
  return (
    <PaginaFixa>
      {/* Celular (decisão #285): só a barra de título; o cabeçalho grande fica só no computador (no celular a conversa cobre a tela) */}
      <CabecalhoFixo className="max-md:hidden">
      <Cabecalho
        direita={script !== null ? <ScriptAtendimento inicial={script} max={MAX_SCRIPT_ATENDIMENTO} padrao={scriptPadrao} superAdmin={a.u.cargo === Cargo.SUPERADMIN} individual={a.u.cargo === Cargo.USUARIO && a.u.empresa?.modulo === "INDIVIDUAL"} /> : undefined}
        rotulo="Vendas • Conversas IA"
        titulo="Conversas IA"
        descricao={a.temIA
          ? "A IA atende quem responde, qualifica (Quente, Morno, Frio) e trata objeções. Assuma a conversa quando quiser."
          : "Conversas dos usuários da empresa (somente leitura)."}
      />
      </CabecalhoFixo>
      <AreaRolagem>
      {abas}
      {sa && liberado && sessao?.cofreAcessoAte && <AcessoAberto ateIso={sessao.cofreAcessoAte.toISOString()} modo="leads" rotulo="Conversas dos usuários" />}
      {/* Ponto Leads desligado pelo Super Admin (decisão #149): a IA não responde ninguém; atenda na mão */}
      {a.temIA && iaPlataformaDesligada && (
        <div className="rounded-xl p-3 mt-3 text-[12px] font-bold shrink-0" style={{ background: "#fff7e0", color: "#8a5a00" }} data-testid="ia-desligada-plataforma">
          A IA de atendimento dos leads está desligada pela plataforma no momento. Responda os leads por aqui; quando voltar, a IA responde quem ficou esperando.
        </div>
      )}
      <TelaConversas
        temIA={a.temIA}
        scriptNo={script !== null ? <ScriptAtendimento inicial={script} max={MAX_SCRIPT_ATENDIMENTO} padrao={scriptPadrao} superAdmin={a.u.cargo === Cargo.SUPERADMIN} individual={a.u.cargo === Cargo.USUARIO && a.u.empresa?.modulo === "INDIVIDUAL"} /> : undefined}
        chips={chips.length ? chips : null}
        chipAtivo={chipAtivo}
        iaLigada={a.u.iaConversas}
        filtros={{ status: status ?? "", temp, q, ver }}
        totalNaoLidas={totalNaoLidas}
        podeAgir={podeAgir}
        lista={lista.map((l) => ({
          id: l.id, nome: l.nome, temFoto: !!l.fotoId, telefone: formatarTelefone(l.telefone), codigo: l.codigo, status: l.status, temperatura: l.qualificacao,
          naoLidas: l.naoLidas, fixada: !!l.fixadaEm, favorita: l.favorita, chip: chips.length ? chipDaConversa(l.sessaoId, l.usuarioId) : null, iaPausada: l.iaPausada, quando: l.ultimaMensagemEm!.toISOString(), dono: verDono ? l.usuario.nome : null,
          ultima: l.mensagens[0] ? { texto: l.mensagens[0].texto, tipo: l.mensagens[0].tipo, autor: l.mensagens[0].autor, entrega: l.mensagens[0].entrega } : null,
        }))}
        aberto={aberto ? {
          id: aberto.id, nome: aberto.nome, temFoto: !!aberto.fotoId, telefone: formatarTelefone(aberto.telefone), codigo: aberto.codigo, status: aberto.status,
          temperatura: aberto.qualificacao, motivo: aberto.qualificacaoMotivo, iaPausada: aberto.iaPausada, iaPausaMotivo: aberto.iaPausaMotivo,
          dono: aberto.usuario.nome, podeResponder: a.podeResponder(aberto),
          compartilhamento: compartilhamento ? { minutos: compartilhamento.minutos, expiraEm: compartilhamento.expiraEm ? compartilhamento.expiraEm.toISOString() : null } : null, podeCompartilhar, naoLidas: aberto.naoLidas, numero: numeroDaConversa, chip: chips.length ? chipDaConversa(aberto.sessaoId, aberto.usuarioId) : null,
        } : null}
        mensagens={mensagens.map((m) => ({ id: m.id, entrega: m.entrega, autor: m.autor, texto: m.texto, tipo: m.tipo, arquivoId: m.arquivoId, arquivoNome: m.arquivoNome, voz: m.voz, audioSeg: m.audioSeg, ouvido: !!m.ouvidoEm, criadoEm: m.criadoEm.toISOString() }))}
        arquivos={arquivos}
      />
      </AreaRolagem>
    </PaginaFixa>
  );
}
