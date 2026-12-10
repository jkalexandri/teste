// Super Admin → Inteligência Artificial (decisões #72, #75 e #77).
import { prisma } from "@filapro/db";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import { CHAVE_GLOBAL, MODELOS_CLAUDE, PADRAO, TAREFAS, statusAtendimentoIA } from "@filapro/ia";
import Cabecalho from "@/components/app/Cabecalho";
import { IS_PRODUCTION } from "@/lib/env";
import AtendimentoIA from "./AtendimentoIA";
import FormIA, { FormChaveGlobal, FormCotacao, FormSugestaoQualificar } from "./FormIA";
import { MAX_COMO_QUALIFICAR, SUGESTAO_QUALIFICAR_PADRAO } from "@/lib/sugestao-qualificar";
import { protegerTela } from "@/lib/auth/tela";

export const dynamic = "force-dynamic";

export default async function InteligenciaArtificialPage() {
  await protegerTela(); // trava da tela antes de qualquer dado (decisão #130)
  const [configs, venda, status] = await Promise.all([prisma.configIA.findMany(), prisma.configVenda.findUnique({ where: { id: "config" } }), statusAtendimentoIA()]);
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho
        rotulo="Super Admin • Configurações"
        titulo="Inteligência Artificial"
        descricao="Escolha a IA de cada tarefa sem mexer no código. Padrão: Claude Haiku 5.5, o mais barato. Teste antes de salvar."
      /></CabecalhoFixo><AreaRolagem>
      <AtendimentoIA status={status} />
      <FormChaveGlobal temChave={!!configs.find((x) => x.tarefa === CHAVE_GLOBAL)?.chave} />
      <div className="grid xl:grid-cols-2 gap-3 mt-3">
        {(Object.keys(TAREFAS) as (keyof typeof TAREFAS)[]).map((t) => {
          const c = configs.find((x) => x.tarefa === t);
          return (
            <FormIA
              key={t}
              tarefa={t}
              titulo={TAREFAS[t]}
              inicial={{
                provedor: c?.provedor ?? PADRAO.provedor,
                modelo: c?.modelo ?? PADRAO.modelo,
                urlBase: c?.urlBase ?? "",
                temChave: !!c?.chave,
                precoEntrada: c?.precoEntrada ?? PADRAO.entrada,
                precoSaida: c?.precoSaida ?? PADRAO.saida,
              }}
              modelosClaude={MODELOS_CLAUDE.map((m) => ({ ...m }))}
              permitirSimulado={!IS_PRODUCTION}
            />
          );
        })}
      </div>
      <FormCotacao cotacao={venda?.cotacaoDolar ?? null} />
      <FormSugestaoQualificar texto={venda?.sugestaoQualificar?.trim() ? venda.sugestaoQualificar : SUGESTAO_QUALIFICAR_PADRAO}
        padrao={SUGESTAO_QUALIFICAR_PADRAO} personalizado={!!venda?.sugestaoQualificar?.trim()} max={MAX_COMO_QUALIFICAR} />
      <p className="help mt-2">
        Economia aplicada automaticamente: instruções e ficha da empresa em cache (custam ~10% a partir da segunda chamada), respostas curtas,
        esforço baixo e mensagem principal + variações numa única chamada.
      </p>
    </AreaRolagem></PaginaFixa>
  );
}
