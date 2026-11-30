-- Roleta de leads das redes sociais (decisão #198)
ALTER TYPE "StatusAnuncio" ADD VALUE IF NOT EXISTS 'AGUARDANDO_ROLETA';
ALTER TABLE "Usuario" ADD COLUMN "naRoleta" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Usuario" ADD COLUMN "roletaRodada" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Usuario" ADD COLUMN "roletaRecebeuEm" TIMESTAMP(3);
ALTER TABLE "Empresa" ADD COLUMN "roletaRodada" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "LeadAnuncio" ADD COLUMN "distribuidoParaId" TEXT;
ALTER TABLE "LeadAnuncio" ADD COLUMN "distribuidoEm" TIMESTAMP(3);
ALTER TABLE "LeadAnuncio" ADD COLUMN "semAtendimentoEm" TIMESTAMP(3);
