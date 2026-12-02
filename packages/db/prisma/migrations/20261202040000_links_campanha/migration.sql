-- Camada 6 (decisão #237): links alternados. Campanhas existentes ficam sem links.
ALTER TABLE "Campanha" ADD COLUMN "links" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Envio" ADD COLUMN "linkIdx" INTEGER;
