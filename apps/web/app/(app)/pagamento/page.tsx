// Super Admin → Pagamento: forma de pagamento (por enquanto só PIX — decisão #29),
// dados do PIX e contato do plano Personalizado (decisão #35).
import { prisma } from "@filapro/db";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import Cabecalho from "@/components/app/Cabecalho";
import FormPagamento from "./FormPagamento";
import ConfigAsaas from "./ConfigAsaas";
import { tokenWebhook, urlWebhook } from "@/lib/asaas";
import { protegerTela } from "@/lib/auth/tela";

export const dynamic = "force-dynamic";

export default async function PagamentoPage() {
  await protegerTela(); // trava da tela antes de qualquer dado (decisão #130)
  const c = await prisma.configVenda.upsert({ where: { id: "config" }, update: {}, create: { id: "config" } });
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho
        rotulo="Super Admin • Configurações"
        titulo="Pagamento"
        descricao="Dados usados no pagamento dos planos comprados pelo popup “Planos”."
      /></CabecalhoFixo><AreaRolagem>
      <FormPagamento
        inicial={{
          chavePix: c.chavePix,
          nomeRecebedor: c.nomeRecebedor,
          cidadeRecebedor: c.cidadeRecebedor,
          contatoPersonalizado: c.contatoPersonalizado,
        }}
      />
      {/* Asaas (decisão #115): cartão, PIX com confirmação automática e boleto */}
      <ConfigAsaas
        estado={{
          ambiente: c.asaasAmbiente === "producao" ? "producao" : "sandbox",
          configurado: !!c.asaasChave,
          conta: c.asaasConta,
          testadoEm: c.asaasTestadoEm?.toISOString() ?? null,
          aviso: c.asaasAvisoEm ? { em: c.asaasAvisoEm.toISOString(), evento: c.asaasAvisoEvento ?? "", ok: c.asaasAvisoOk === true } : null,
        }}
        webhook={{ url: urlWebhook(), token: await tokenWebhook() }}
        jurosMes={c.jurosParcelaMes}
      />
    </AreaRolagem></PaginaFixa>
  );
}
