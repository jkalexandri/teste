-- Produto do lead de anúncio (decisão #248): o formulário traz o nome do produto no campo "Campanha".
ALTER TABLE "LeadAnuncio" ADD COLUMN "produto" TEXT NOT NULL DEFAULT '';
ALTER TABLE "LeadAnuncio" ADD COLUMN "produtoId" TEXT;
ALTER TABLE "Lead" ADD COLUMN "produtoAnuncioId" TEXT;
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_produtoAnuncioId_fkey" FOREIGN KEY ("produtoAnuncioId") REFERENCES "Produto"("id") ON DELETE SET NULL ON UPDATE CASCADE;
