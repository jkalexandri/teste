// Empresa | IA (etapa 9b — decisões #74, #75 e #77): o que a IA sabe sobre a empresa.
import { redirect } from "next/navigation";
import { prisma, Cargo } from "@filapro/db";
import Cabecalho from "@/components/app/Cabecalho";
import { atorEmpresaIA, mesAtual } from "@/lib/empresa-ia";
import { workerConfigurado } from "@/lib/worker";
import TelaEmpresaIA from "./TelaEmpresaIA";
import TesteConversaIA from "./TesteConversaIA";
import OrientacoesSuporte from "./OrientacoesSuporte";
import OrientacoesVisitante from "./OrientacoesVisitante";
import { MAX_ORIENTACOES_VISITANTE, SUGESTAO_ORIENTACOES_VISITANTE } from "@/lib/sugestao-visitante";
import { MAX_ORIENTACOES_SUPORTE, SUGESTAO_ORIENTACOES_SUPORTE, TESTES_POR_HORA } from "@/lib/sugestao-suporte";
import { MAX_COMO_QUALIFICAR, sugestaoQualificar } from "@/lib/sugestao-qualificar";
import { protegerTela } from "@/lib/auth/tela";

export const dynamic = "force-dynamic";

export default async function EmpresaIAPage({ searchParams }: { searchParams: Promise<{ produto?: string }> }) {
  await protegerTela(); // trava da tela antes de qualquer dado (decisão #130)
  const a = await atorEmpresaIA().catch(() => null);
  if (!a) redirect("/dashboard");
  const sp = await searchParams;
  const f = a.ficha;
  // Produtos (decisão #246): a lista, ou um produto aberto com os materiais dele
  const produtos = await prisma.produto.findMany({ where: { fichaId: f.id }, orderBy: { criadoEm: "desc" }, include: { materiais: { select: { status: true } } } });
  const aberto = sp.produto ? produtos.find((x) => x.id === sp.produto) ?? null : null;
  if (sp.produto && !aberto) redirect("/empresa-ia");
  const materiais = aberto ? await prisma.materialIA.findMany({ where: { produtoId: aberto.id }, orderBy: { criadoEm: "desc" } }) : [];
  const lendoAlgum = produtos.some((x) => x.materiais.some((m) => m.status === "LENDO"));
  return (
    <section className="flex-1 flex flex-col">
      <Cabecalho
        rotulo="Configurações • Empresa | IA"
        titulo="Empresa | IA"
        descricao={a.podeEditar
          ? "Ensine a IA sobre a sua empresa e sobre cada produto. Cada produto tem os seus próprios materiais."
          : "O que a IA sabe sobre a empresa. Só o administrador pode alterar."}
      />
      <TelaEmpresaIA
        podeEditar={a.podeEditar}
        treinarIA={a.treinarIA}
        servicoConfigurado={workerConfigurado()}
        campos={{ nome: f.nome, endereco: f.endereco, telefone: f.telefone, whatsapp: f.whatsapp, atividade: f.atividade, comoQualificar: f.comoQualificar }}
        sugestaoQualificar={a.podeEditar ? await sugestaoQualificar() : ""}
        maxQualificar={MAX_COMO_QUALIFICAR}
        modo={aberto ? "produto" : "lista"}
        produtos={produtos.map((x) => ({ id: x.id, nome: x.nome, criadoEm: x.criadoEm.toISOString(), atualizadoEm: x.atualizadoEm.toISOString(), materiais: x.materiais.map((m) => ({ status: m.status })) }))}
        produto={aberto ? { id: aberto.id, nome: aberto.nome } : null}
        lendoAlgum={lendoAlgum}
        resumo={f.resumo}
        resumoEm={f.resumoEm?.toISOString() ?? null}
        montando={f.montando}
        uso={{
          materiais: f.materiaisPeriodo,
          limiteMateriais: a.limiteMateriais,
          paginasMes: f.mesRef === mesAtual() ? f.paginasMes : 0,
          limitePaginasMes: a.limitePaginasMes,
        }}
        materiais={materiais.map((m) => ({
          id: m.id, tipo: m.tipo, origem: m.origem, status: m.status, resumo: m.resumo, paginas: m.paginas, letras: (m.conteudo || m.resumo).length, erro: m.erro,
          criadoEm: m.criadoEm.toISOString(), lidoEm: m.lidoEm?.toISOString() ?? null,
        }))}
      />
      {/* Testar pergunta de lead (decisão #244): quem edita a ficha */}
      {!aberto && a.podeEditar && <TesteConversaIA temScript={f.scriptAtendimento.trim().length > 0} produtos={produtos.map((x) => ({ id: x.id, nome: x.nome }))} />}
      {/* Orientações do suporte (decisão #148): só o Super Admin */}
      {!aberto && a.u.cargo === Cargo.SUPERADMIN && (
        <OrientacoesSuporte inicial={f.orientacoesSuporte} sugestao={SUGESTAO_ORIENTACOES_SUPORTE} max={MAX_ORIENTACOES_SUPORTE} testesPorHora={TESTES_POR_HORA} />
      )}
      {/* Script do Fale conosco (decisão #178): só o Super Admin */}
      {!aberto && a.u.cargo === Cargo.SUPERADMIN && (
        <OrientacoesVisitante inicial={f.orientacoesVisitante} anterior={f.orientacoesVisitanteAnterior} sugestao={SUGESTAO_ORIENTACOES_VISITANTE} max={MAX_ORIENTACOES_VISITANTE} />
      )}
    </section>
  );
}
