-- Teste de WhatsApp na importação de leads (decisão #213)
ALTER TYPE "StatusAnuncio" ADD VALUE IF NOT EXISTS 'SEM_WHATSAPP';
ALTER TABLE "Lead" ADD COLUMN "whatsappVerificadoEm" TIMESTAMP(3);
CREATE TABLE "NumeroWhatsapp" (
    "telefone" TEXT NOT NULL,
    "tem" BOOLEAN NOT NULL,
    "verificadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NumeroWhatsapp_pkey" PRIMARY KEY ("telefone")
);
CREATE TYPE "StatusImportacao" AS ENUM ('VERIFICANDO', 'CONCLUIDA', 'ERRO');
CREATE TABLE "ImportacaoLeads" (
    "id" TEXT NOT NULL,
    "atorId" TEXT NOT NULL,
    "donoId" TEXT NOT NULL,
    "origem" TEXT NOT NULL,
    "status" "StatusImportacao" NOT NULL DEFAULT 'VERIFICANDO',
    "linhas" JSONB NOT NULL,
    "total" INTEGER NOT NULL,
    "invalidos" INTEGER NOT NULL DEFAULT 0,
    "verificados" INTEGER NOT NULL DEFAULT 0,
    "resultado" JSONB,
    "erro" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "concluidoEm" TIMESTAMP(3),
    CONSTRAINT "ImportacaoLeads_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ImportacaoLeads_atorId_criadoEm_idx" ON "ImportacaoLeads"("atorId", "criadoEm");
