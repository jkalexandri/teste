-- Números da campanha (decisão #414): último número do WhatsApp (não some ao desconectar) e histórico de números trocados na campanha
ALTER TABLE "WhatsappSessao" ADD COLUMN "ultimoNumero" TEXT;
UPDATE "WhatsappSessao" SET "ultimoNumero" = "numero" WHERE "numero" IS NOT NULL;
ALTER TABLE "Campanha" ADD COLUMN "numerosAnteriores" JSONB NOT NULL DEFAULT '[]';
