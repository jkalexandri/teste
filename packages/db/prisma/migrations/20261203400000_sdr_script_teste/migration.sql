-- Módulo SDR, Etapa 2 (decisão #260): script nasce inativo e só é aprovado depois de testado no simulador.
ALTER TABLE "SdrScript" ALTER COLUMN "status" SET DEFAULT 'INATIVO';
ALTER TABLE "SdrScript" ADD COLUMN "conteudoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "testadoEm" TIMESTAMP(3);
