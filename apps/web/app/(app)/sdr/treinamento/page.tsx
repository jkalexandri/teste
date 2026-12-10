// Treinamento da IA do SDR (decisão #312, só o dono): produtos e materiais exclusivos do SDR.
// A IA do SDR apresenta no resgate os produtos treinados aqui e pode trocar de produto conforme o que perceber do cliente.
import { notFound, redirect } from "next/navigation";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import { prisma, tipoAceitoPelaIA } from "@filapro/db";
import Cabecalho from "@/components/app/Cabecalho";
import { atorEmpresaIA, mesAtual } from "@/lib/empresa-ia";
import { workerConfigurado } from "@/lib/worker";
import { protegerTela } from "@/lib/auth/tela";
import TelaEmpresaIA from "../../empresa-ia/TelaEmpresaIA";
import ArquivosDoProduto from "../../empresa-ia/ArquivosDoProduto";
import CopiarDoFilaPro from "./CopiarDoFilaPro";
import LimiteRespostasSdr from "./LimiteRespostasSdr";

export const dynamic = "force-dynamic";

export default async function TreinamentoSdr({ searchParams }: { searchParams: Promise<{ produto?: string }> }) {
  await protegerTela();
  const a = await atorEmpresaIA("sdr").catch(() => null);
  if (!a) notFound();
  const sp = await searchParams;
  const f = a.ficha;
  const produtos = await prisma.produto.findMany({ where: { fichaId: f.id }, orderBy: { criadoEm: "desc" }, include: { materiais: { select: { status: true } } } });
  const aberto = sp.produto ? produtos.find((x) => x.id === sp.produto) ?? null : null;
  if (sp.produto && !aberto) redirect("/sdr/treinamento");
  const materiais = aberto ? await prisma.materialIA.findMany({ where: { produtoId: aberto.id }, orderBy: { criadoEm: "desc" } }) : [];
  const arquivosProduto = aberto ? await prisma.arquivoProduto.findMany({ where: { produtoId: aberto.id }, orderBy: { criadoEm: "asc" }, include: { arquivo: true } }) : [];
  const disponiveis = aberto ? (await prisma.arquivo.findMany({ where: { usuarioId: a.u.id }, orderBy: { criadoEm: "desc" }, take: 200 })).filter((x) => tipoAceitoPelaIA(x.tipo)) : [];
  const individual = a.u.empresa?.modulo === "INDIVIDUAL";
  // Produtos já treinados no FilaPro Leads: podem ser copiados como ponto de partida
  const fichaFila = !aberto ? await prisma.fichaEmpresa.findUnique({ where: { empresaId: a.u.empresaId! }, select: { id: true } }) : null;
  const doFila = fichaFila ? await prisma.produto.findMany({ where: { fichaId: fichaFila.id }, orderBy: { nome: "asc" }, select: { id: true, nome: true, _count: { select: { materiais: true } } } }) : [];
  const lendoAlgum = produtos.some((x) => x.materiais.some((m) => m.status === "LENDO"));
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho
        rotulo="Reativação"
        titulo="Treinamento da IA"
        descricao={`Ensine a IA do SDR sobre os produtos que ela pode apresentar no resgate${individual ? "" : " dos leads"}. Ela começa pelo produto mais parecido com o do lead e pode trocar de produto conforme o que perceber na conversa. Cada produto tem os seus próprios materiais.`}
      /></CabecalhoFixo><AreaRolagem>
      {!aberto && <LimiteRespostasSdr valor={f.limiteIaDia} />}
      <TelaEmpresaIA
        soProdutos
        individual={individual}
        podeEditar
        treinarIA={a.treinarIA}
        servicoConfigurado={workerConfigurado()}
        campos={{ nome: f.nome, endereco: f.endereco, telefone: f.telefone, whatsapp: f.whatsapp, atividade: f.atividade, comoQualificar: f.comoQualificar, usoNomeLead: "DIA", limiteIaDia: f.limiteIaDia }}
        sugestaoQualificar=""
        maxQualificar={0}
        modo={aberto ? "produto" : "lista"}
        produtos={produtos.map((x) => ({ id: x.id, nome: x.nome, criadoEm: x.criadoEm.toISOString(), atualizadoEm: x.atualizadoEm.toISOString(), materiais: x.materiais.map((m) => ({ status: m.status })) }))}
        produto={aberto ? { id: aberto.id, nome: aberto.nome } : null}
        lendoAlgum={lendoAlgum}
        resumo={f.resumo}
        resumoEm={f.resumoEm?.toISOString() ?? null}
        montando={f.montando}
        uso={{ materiais: f.materiaisPeriodo, limiteMateriais: a.limiteMateriais, paginasMes: f.mesRef === mesAtual() ? f.paginasMes : 0, limitePaginasMes: a.limitePaginasMes }}
        materiais={materiais.map((m) => ({
          id: m.id, tipo: m.tipo, origem: m.origem, status: m.status, resumo: m.resumo, paginas: m.paginas, letras: (m.conteudo || m.resumo).length, erro: m.erro,
          criadoEm: m.criadoEm.toISOString(), lidoEm: m.lidoEm?.toISOString() ?? null,
        }))}
      />
      {!aberto && doFila.length > 0 && <CopiarDoFilaPro produtos={doFila.map((p) => ({ id: p.id, nome: p.nome, materiais: p._count.materiais }))} />}
      {aberto && (
        <ArquivosDoProduto
          produtoId={aberto.id}
          podeEditar
          arquivos={arquivosProduto.map((x) => ({ id: x.id, arquivoId: x.arquivoId, nome: x.arquivo.nome, tipo: x.arquivo.tipo, tamanho: x.arquivo.tamanho, descricao: x.descricao }))}
          disponiveis={disponiveis.map((x) => ({ id: x.id, nome: x.nome, tipo: x.tipo, tamanho: x.tamanho }))}
        />
      )}
    </AreaRolagem></PaginaFixa>
  );
}
