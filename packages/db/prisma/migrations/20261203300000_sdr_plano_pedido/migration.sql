-- Módulo SDR, Etapa 1B (decisão #257): categoria de plano SDR e pedido do SDR.
ALTER TYPE "CategoriaPlano" ADD VALUE 'SDR';

ALTER TABLE "Pedido" ADD COLUMN "sdr" BOOLEAN NOT NULL DEFAULT false;
