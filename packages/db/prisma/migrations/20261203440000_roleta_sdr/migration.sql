-- Roleta SDR (decisão #265)
ALTER TABLE "Usuario" ADD COLUMN "naRoletaSdr" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "roletaSdrRodada" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "roletaSdrRecebeuEm" TIMESTAMP(3);
ALTER TABLE "Empresa" ADD COLUMN "roletaSdrRodada" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "SdrLead" ADD COLUMN "aguardandoRoleta" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "interessadoEm" TIMESTAMP(3),
  ADD COLUMN "distribuidoEm" TIMESTAMP(3),
  ADD COLUMN "semAtendimentoEm" TIMESTAMP(3);
CREATE INDEX "SdrLead_empresaId_aguardandoRoleta_idx" ON "SdrLead"("empresaId", "aguardandoRoleta");
