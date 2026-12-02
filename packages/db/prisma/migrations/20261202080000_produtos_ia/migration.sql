-- Produtos do Empresa | IA (decisão #246): cada produto tem os seus materiais; a campanha escolhe o produto; o lead guarda o produto da última campanha.
CREATE TABLE "Produto" (
    "id" TEXT NOT NULL,
    "fichaId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Produto_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Produto_fichaId_nome_key" ON "Produto"("fichaId", "nome");
CREATE INDEX "Produto_fichaId_idx" ON "Produto"("fichaId");
ALTER TABLE "Produto" ADD CONSTRAINT "Produto_fichaId_fkey" FOREIGN KEY ("fichaId") REFERENCES "FichaEmpresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "MaterialIA" ADD COLUMN "produtoId" TEXT;
CREATE INDEX "MaterialIA_produtoId_idx" ON "MaterialIA"("produtoId");
ALTER TABLE "MaterialIA" ADD CONSTRAINT "MaterialIA_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "Produto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Campanha" ADD COLUMN "produtoId" TEXT;
ALTER TABLE "Campanha" ADD COLUMN "produtoDefinido" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Campanha" ADD CONSTRAINT "Campanha_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "Produto"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Lead" ADD COLUMN "produtoId" TEXT;
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "Produto"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Materiais que já existem passam para um produto "Geral (materiais anteriores)" (um por conta que tenha materiais)
INSERT INTO "Produto" ("id", "fichaId", "nome")
SELECT 'geral_' || f."id", f."id", 'Geral (materiais anteriores)' FROM "FichaEmpresa" f
WHERE EXISTS (SELECT 1 FROM "MaterialIA" m WHERE m."fichaId" = f."id");
UPDATE "MaterialIA" SET "produtoId" = 'geral_' || "fichaId";

-- Campanhas que já saíram (ou foram agendadas) ficam "Sem vínculo"; os rascunhos precisam escolher
UPDATE "Campanha" SET "produtoDefinido" = true WHERE "status" <> 'RASCUNHO';
