-- SDR Etapa 5A (decisão #268): status COMPROU e resultado marcado à mão
ALTER TYPE "SdrStatusLead" ADD VALUE IF NOT EXISTS 'COMPROU';
ALTER TABLE "SdrLead" ADD COLUMN "resultadoEm" TIMESTAMP(3),
  ADD COLUMN "resultadoPorId" TEXT,
  ADD COLUMN "observacao" TEXT;
