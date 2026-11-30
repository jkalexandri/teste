-- Cofre dos leads dos usuários (decisão #214)
ALTER TABLE "Sessao" ADD COLUMN "cofreHash" TEXT,
ADD COLUMN "cofreGeradoEm" TIMESTAMP(3),
ADD COLUMN "cofreAcessoAte" TIMESTAMP(3),
ADD COLUMN "plataformaAcessoAte" TIMESTAMP(3);

CREATE TABLE "SenhaCofreUsada" (
    "hash" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SenhaCofreUsada_pkey" PRIMARY KEY ("hash")
);
CREATE INDEX "SenhaCofreUsada_criadoEm_idx" ON "SenhaCofreUsada"("criadoEm");
