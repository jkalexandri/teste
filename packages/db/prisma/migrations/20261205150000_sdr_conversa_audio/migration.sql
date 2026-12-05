-- Áudio do cliente no histórico do SDR (v1.125.1)
ALTER TABLE "SdrConversa" ADD COLUMN "tipo" TEXT NOT NULL DEFAULT 'texto';
ALTER TABLE "SdrConversa" ADD COLUMN "arquivoId" TEXT;
ALTER TABLE "SdrConversa" ADD COLUMN "voz" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SdrConversa" ADD COLUMN "audioSeg" INTEGER;
ALTER TABLE "SdrConversa" ADD COLUMN "ouvidoEm" TIMESTAMP(3);
