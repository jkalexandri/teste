-- Módulo 6 (A1): a conta de "sem WhatsApp" recomeça na retomada da campanha
ALTER TABLE "Campanha" ADD COLUMN "baseSemWhatsapp" INTEGER NOT NULL DEFAULT 0, ADD COLUMN "baseProcessados" INTEGER NOT NULL DEFAULT 0;
