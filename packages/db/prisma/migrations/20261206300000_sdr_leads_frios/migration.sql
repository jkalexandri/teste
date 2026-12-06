-- Leads frios do FilaPro Leads vão ao SDR com o histórico (decisão #307)
ALTER TABLE "Empresa" ADD COLUMN "sdrFrioAuto" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Empresa" ADD COLUMN "sdrFrioHoras" INTEGER NOT NULL DEFAULT 120;
ALTER TABLE "Empresa" ADD COLUMN "sdrAcaoPadraoId" TEXT;
ALTER TABLE "SdrLead" ADD COLUMN "historicoFilapro" JSONB;
