// Atendimento IA > Dados da empresa (decisão #452): os dados da empresa e a Ficha da IA (antes no topo do Empresa | IA).
import { redirect } from "next/navigation";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import Cabecalho from "@/components/app/Cabecalho";
import { Cargo, lerUsoNome } from "@filapro/db";
import { atorEmpresaIA, mesAtual } from "@/lib/empresa-ia";
import { workerConfigurado } from "@/lib/worker";
import { protegerTela } from "@/lib/auth/tela";
import TelaEmpresaIA from "../../empresa-ia/TelaEmpresaIA";

export const dynamic = "force-dynamic";

export default async function DadosEmpresaPage() {
  await protegerTela("/atendimento-ia/dados");
  const a = await atorEmpresaIA().catch(() => null);
  if (!a) redirect("/dashboard");
  const f = a.ficha;
  const individual = a.u.cargo === Cargo.USUARIO && a.u.empresa?.modulo === "INDIVIDUAL";
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho
        rotulo={`Atendimento IA • ${individual ? "Seus dados" : "Dados da empresa"}`}
        titulo={individual ? "Seus dados" : "Dados da empresa"}
        descricao={a.podeEditar ? "O que a IA sabe de quem atende: valem para a recepção e para todos os produtos." : "O que a IA sabe sobre a empresa. Só o administrador pode alterar."}
      /></CabecalhoFixo><AreaRolagem>
      <TelaEmpresaIA
        individual={individual}
        soDados
        podeEditar={a.podeEditar}
        treinarIA={a.treinarIA}
        servicoConfigurado={workerConfigurado()}
        campos={{ nome: f.nome, endereco: f.endereco, telefone: f.telefone, whatsapp: f.whatsapp, atividade: f.atividade, comoQualificar: f.comoQualificar, usoNomeLead: lerUsoNome(f.usoNomeLead), limiteIaDia: f.limiteIaDia }}
        sugestaoQualificar=""
        maxQualificar={0}
        modo="lista"
        produtos={[]}
        produto={null}
        lendoAlgum={false}
        resumo={f.resumo}
        resumoEm={f.resumoEm?.toISOString() ?? null}
        montando={f.montando}
        uso={{ materiais: f.materiaisPeriodo, limiteMateriais: a.limiteMateriais, paginasMes: f.mesRef === mesAtual() ? f.paginasMes : 0, limitePaginasMes: a.limitePaginasMes }}
        materiais={[]}
      />
    </AreaRolagem></PaginaFixa>
  );
}
