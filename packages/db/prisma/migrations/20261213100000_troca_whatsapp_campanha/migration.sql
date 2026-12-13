-- Troca de WhatsApp da campanha em andamento (espera de segurança e espera de 2 min)
ALTER TABLE "Campanha" ADD COLUMN "pausaTrocaAte" TIMESTAMP(3);
ALTER TABLE "Campanha" ADD COLUMN "trocaConfirmada" BOOLEAN NOT NULL DEFAULT false;
