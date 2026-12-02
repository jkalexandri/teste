-- Camada 9 (decisão #241): pausa de almoço opcional (12h às 13h). Campanhas existentes ficam sem pausa de almoço, como antes.
ALTER TABLE "Campanha" ADD COLUMN "pausaAlmoco" BOOLEAN NOT NULL DEFAULT false;
