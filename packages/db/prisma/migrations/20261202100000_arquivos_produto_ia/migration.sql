-- Arquivos que a IA pode enviar ao lead, por produto (decisão #250).
CREATE TABLE "ArquivoProduto" (
    "id" TEXT NOT NULL,
    "produtoId" TEXT NOT NULL,
    "arquivoId" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArquivoProduto_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ArquivoProduto_produtoId_arquivoId_key" ON "ArquivoProduto"("produtoId", "arquivoId");
CREATE INDEX "ArquivoProduto_arquivoId_idx" ON "ArquivoProduto"("arquivoId");

ALTER TABLE "ArquivoProduto" ADD CONSTRAINT "ArquivoProduto_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "Produto"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ArquivoProduto" ADD CONSTRAINT "ArquivoProduto_arquivoId_fkey" FOREIGN KEY ("arquivoId") REFERENCES "Arquivo"("id") ON DELETE CASCADE ON UPDATE CASCADE;
