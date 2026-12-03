-- Módulo SDR (decisão #257): controle dos avisos de vencimento do SDR (10 e 3 dias antes).
ALTER TABLE "Empresa" ADD COLUMN "sdrAviso10Em" TIMESTAMP(3),
ADD COLUMN "sdrAviso3Em" TIMESTAMP(3);
