-- Áudio nas Conversas IA (v1.125.0): mensagem de voz x anexo, duração, "ouvido" e arquivo que expira
ALTER TABLE "Mensagem" ADD COLUMN "voz" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Mensagem" ADD COLUMN "audioSeg" INTEGER;
ALTER TABLE "Mensagem" ADD COLUMN "ouvidoEm" TIMESTAMP(3);
ALTER TABLE "Arquivo" ADD COLUMN "efemero" BOOLEAN NOT NULL DEFAULT false;
