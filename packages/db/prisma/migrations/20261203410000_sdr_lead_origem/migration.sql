-- Módulo SDR, Etapa 3 (decisão #261): origem do lead e vínculo com o lead do FilaPro (transferência nos dois sentidos).
ALTER TABLE "SdrLead" ADD COLUMN "origem" TEXT NOT NULL DEFAULT 'PLANILHA',
ADD COLUMN "leadOrigemId" TEXT;
CREATE INDEX "SdrLead_leadOrigemId_idx" ON "SdrLead"("leadOrigemId");
