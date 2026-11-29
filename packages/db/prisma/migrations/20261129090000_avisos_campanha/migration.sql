-- Avisos de início e de fim de campanha pelo WhatsApp que recebe os avisos (decisão #197)
ALTER TABLE "Usuario" ADD COLUMN "avisoCampanhaInicio" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Usuario" ADD COLUMN "avisoCampanhaFim" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Campanha" ADD COLUMN "inicioAvisadoEm" TIMESTAMP(3);
ALTER TABLE "Campanha" ADD COLUMN "fimAvisadoEm" TIMESTAMP(3);
-- Campanhas que já existem não geram aviso retroativo
UPDATE "Campanha" SET "inicioAvisadoEm" = now(), "fimAvisadoEm" = now();
