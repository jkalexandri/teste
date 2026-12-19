-- Recepção e atendimento por produto (decisão #452). Só acrescenta colunas e uma tabela: nenhum dado existente é alterado ou apagado.
ALTER TABLE "Produto" ADD COLUMN "script" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Produto" ADD COLUMN "scriptAnterior" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Produto" ADD COLUMN "apelidos" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "FichaEmpresa" ADD COLUMN "scriptAtendimentoAnterior" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Lead" ADD COLUMN "produtoAtendimentoId" TEXT;
ALTER TABLE "Lead" ADD COLUMN "produtoAtendimentoEm" TIMESTAMP(3);
ALTER TABLE "Lead" ADD COLUMN "avisoSemProdutoEm" TIMESTAMP(3);
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_produtoAtendimentoId_fkey" FOREIGN KEY ("produtoAtendimentoId") REFERENCES "Produto"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "TrocaProdutoLead" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "deNome" TEXT NOT NULL DEFAULT '',
    "paraNome" TEXT NOT NULL,
    "motivo" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TrocaProdutoLead_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "TrocaProdutoLead_leadId_criadoEm_idx" ON "TrocaProdutoLead"("leadId", "criadoEm");
ALTER TABLE "TrocaProdutoLead" ADD CONSTRAINT "TrocaProdutoLead_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Para desfazer (reversível), rodar no banco:
-- DROP TABLE "TrocaProdutoLead";
-- ALTER TABLE "Lead" DROP CONSTRAINT "Lead_produtoAtendimentoId_fkey";
-- ALTER TABLE "Lead" DROP COLUMN "produtoAtendimentoId", DROP COLUMN "produtoAtendimentoEm", DROP COLUMN "avisoSemProdutoEm";
-- ALTER TABLE "FichaEmpresa" DROP COLUMN "scriptAtendimentoAnterior";
-- ALTER TABLE "Produto" DROP COLUMN "script", DROP COLUMN "scriptAnterior", DROP COLUMN "apelidos";
-- DELETE FROM "_prisma_migrations" WHERE migration_name = '20261219120000_atendimento_por_produto';
