-- IA parada por lead no SDR (decisão #361)
ALTER TABLE "SdrLead" ADD COLUMN "iaPausada" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SdrLead" ADD COLUMN "iaPausaMotivo" TEXT;
