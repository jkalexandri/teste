// Atendimento IA > produto aberto (decisão #452): abas Script, Apelidos, Materiais e Arquivos.
// Materiais e Arquivos são as mesmas áreas de antes (Empresa | IA), só mudaram de lugar.
import Link from "next/link";
import { redirect } from "next/navigation";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import Cabecalho from "@/components/app/Cabecalho";
import { prisma, Cargo, tipoAceitoPelaIA, lerUsoNome } from "@filapro/db";
import { atorEmpresaIA, mesAtual } from "@/lib/empresa-ia";
import { workerConfigurado } from "@/lib/worker";
import { protegerTela } from "@/lib/auth/tela";
import { MAX_SCRIPT_ATENDIMENTO } from "@/lib/script-atendimento";
import TelaEmpresaIA from "../../../empresa-ia/TelaEmpresaIA";
import ArquivosDoProduto from "../../../empresa-ia/ArquivosDoProduto";
import { CabecalhoProduto } from "../../../empresa-ia/ProdutosIA";
import { salvarScriptProduto, voltarScriptProduto } from "../../actions";
import EditorScript from "../../EditorScript";
import Apelidos from "./Apelidos";

export const dynamic = "force-dynamic";

const ABAS = [
  { id: "script", rotulo: "Script" },
  { id: "apelidos", rotulo: "Apelidos" },
  { id: "materiais", rotulo: "Materiais" },
  { id: "arquivos", rotulo: "Arquivos" },
] as const;
type Aba = (typeof ABAS)[number]["id"];

export default async function ProdutoAtendimentoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string }> }) {
  await protegerTela("/atendimento-ia/produtos");
  const a = await atorEmpresaIA().catch(() => null);
  if (!a) redirect("/dashboard");
  const { id } = await params;
  const sp = await searchParams;
  const aba: Aba = (ABAS.some((x) => x.id === sp.aba) ? sp.aba : "script") as Aba;
  const f = a.ficha;
  const p = await prisma.produto.findFirst({ where: { id, fichaId: f.id }, include: { materiais: { orderBy: { criadoEm: "desc" } }, _count: { select: { arquivosIA: true, campanhas: true, leadsAnuncio: true } } } });
  if (!p) redirect("/atendimento-ia/produtos");
  const individual = a.u.cargo === Cargo.USUARIO && a.u.empresa?.modulo === "INDIVIDUAL";
  const arquivosProduto = aba === "arquivos" ? await prisma.arquivoProduto.findMany({ where: { produtoId: p.id }, orderBy: { criadoEm: "asc" }, include: { arquivo: true } }) : [];
  const disponiveis = aba === "arquivos" && a.podeEditar ? (await prisma.arquivo.findMany({ where: { usuarioId: a.u.id }, orderBy: { criadoEm: "desc" }, take: 200 })).filter((x) => tipoAceitoPelaIA(x.tipo)) : [];
  const quantos = { materiais: p.materiais.length, arquivos: p._count.arquivosIA, apelidos: p.apelidos.length };
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho rotulo="Atendimento IA • Produtos" titulo="Produto" descricao="O atendimento deste produto: script, apelidos, materiais e arquivos." /></CabecalhoFixo><AreaRolagem>
      <CabecalhoProduto produto={{ id: p.id, nome: p.nome }} quantos={p.materiais.length} podeEditar={a.podeEditar} />
      {/* Abas (no celular rolam de lado) */}
      <nav className="flex shrink-0 gap-1 mt-3 overflow-x-auto border-b" style={{ borderColor: "var(--border)" }} aria-label="Partes do produto" data-testid="abas-produto">
        {ABAS.map((x) => {
          const n = x.id === "materiais" ? quantos.materiais : x.id === "arquivos" ? quantos.arquivos : x.id === "apelidos" ? quantos.apelidos : null;
          const on = x.id === aba;
          return (
            <Link key={x.id} href={`/atendimento-ia/produtos/${p.id}${x.id === "script" ? "" : `?aba=${x.id}`}`} replace scroll={false}
              className="px-3.5 py-2.5 font-extrabold text-[13px] whitespace-nowrap min-h-[44px] flex items-center"
              style={{ color: on ? "var(--primary)" : "var(--muted)", borderBottom: `3px solid ${on ? "var(--primary)" : "transparent"}` }}
              aria-current={on ? "page" : undefined} data-testid={`aba-${x.id}`}>
              {x.rotulo}{n != null ? ` (${n})` : ""}
            </Link>
          );
        })}
      </nav>

      {aba === "script" && (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-3 mt-3 items-start">
          <EditorScript
            id="script-produto" testid="script-produto" titulo="Script deste produto" rotulo="Como atender quem quer este produto"
            selo={p.script.trim() ? <span className="chip" style={{ background: "var(--primary-soft)", color: "var(--primary-dark)" }}>próprio</span> : <span className="chip" style={{ background: "#fff7e0", color: "#8a5a00" }}>usa o da recepção</span>}
            inicial={p.script} max={MAX_SCRIPT_ATENDIMENTO} podeEditar={a.podeEditar} temAnterior={!!p.scriptAnterior.trim()}
            placeholder="Ex.: Apresente as opções. Pergunte se é para morar ou investir. Ofereça a tabela de preços (arquivo) quando pedir valor. Se quiser visitar, peça o melhor dia e passe ao consultor."
            ajuda={<>Vazio = usa o script da Recepção (como antes). O nome e a apresentação vêm da Recepção: o lead não percebe a troca.</>}
            salvar={salvarScriptProduto.bind(null, p.id)} voltar={voltarScriptProduto.bind(null, p.id)}
          />
          <div className="card p-4 min-w-0">
            <h2 className="font-display font-extrabold text-[16px]">De onde vêm os leads</h2>
            <p className="text-[12px] mt-1 leading-relaxed" style={{ color: "var(--muted)" }} data-testid="origem-leads">
              Campanhas com este produto: <b>{p._count.campanhas}</b> · Leads de anúncio ligados a este produto: <b>{p._count.leadsAnuncio}</b>.
              Esses leads já chegam neste produto, sem passar pela pergunta da recepção. Os outros chegam aqui quando citam o nome ou um apelido, ou quando a recepcionista identifica o produto na conversa.
            </p>
            <p className="help mt-2">Os apelidos ficam na aba <b>Apelidos</b>.</p>
          </div>
        </div>
      )}

      {aba === "apelidos" && (
        <div className="card p-4 mt-3 max-w-[760px]">
          <h2 className="font-display font-extrabold text-[16px]">Apelidos</h2>
          <Apelidos produtoId={p.id} inicial={p.apelidos} podeEditar={a.podeEditar} />
        </div>
      )}

      {aba === "materiais" && (
        <TelaEmpresaIA
          individual={individual}
          semCabecalho
          podeEditar={a.podeEditar}
          treinarIA={a.treinarIA}
          servicoConfigurado={workerConfigurado()}
          campos={{ nome: f.nome, endereco: f.endereco, telefone: f.telefone, whatsapp: f.whatsapp, atividade: f.atividade, comoQualificar: f.comoQualificar, usoNomeLead: lerUsoNome(f.usoNomeLead), limiteIaDia: f.limiteIaDia }}
          sugestaoQualificar=""
          maxQualificar={0}
          modo="produto"
          produtos={[]}
          produto={{ id: p.id, nome: p.nome }}
          lendoAlgum={p.materiais.some((m) => m.status === "LENDO")}
          resumo={f.resumo}
          resumoEm={f.resumoEm?.toISOString() ?? null}
          montando={f.montando}
          uso={{ materiais: f.materiaisPeriodo, limiteMateriais: a.limiteMateriais, paginasMes: f.mesRef === mesAtual() ? f.paginasMes : 0, limitePaginasMes: a.limitePaginasMes }}
          materiais={p.materiais.map((m) => ({
            id: m.id, tipo: m.tipo, origem: m.origem, status: m.status, resumo: m.resumo, paginas: m.paginas, letras: (m.conteudo || m.resumo).length, erro: m.erro,
            criadoEm: m.criadoEm.toISOString(), lidoEm: m.lidoEm?.toISOString() ?? null,
          }))}
        />
      )}

      {aba === "arquivos" && (
        <ArquivosDoProduto
          produtoId={p.id}
          podeEditar={a.podeEditar}
          arquivos={arquivosProduto.map((x) => ({ id: x.id, arquivoId: x.arquivoId, nome: x.arquivo.nome, tipo: x.arquivo.tipo, tamanho: x.arquivo.tamanho, descricao: x.descricao }))}
          disponiveis={disponiveis.map((x) => ({ id: x.id, nome: x.nome, tipo: x.tipo, tamanho: x.tamanho }))}
        />
      )}
    </AreaRolagem></PaginaFixa>
  );
}
