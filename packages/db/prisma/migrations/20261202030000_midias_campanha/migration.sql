-- Camada 6 (decisão #236): imagens alternadas na campanha.
-- Campanhas existentes ficam sem imagens extras (variarMidia ligado não muda nada sem extras).
ALTER TABLE "Campanha" ADD COLUMN "midiasExtras" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Campanha" ADD COLUMN "variarMidia" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Envio" ADD COLUMN "midiaId" TEXT;
ALTER TABLE "Arquivo" ADD COLUMN "hash" TEXT;
CREATE INDEX "Arquivo_usuarioId_hash_idx" ON "Arquivo"("usuarioId", "hash");
