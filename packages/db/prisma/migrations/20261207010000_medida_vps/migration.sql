-- Medidas da VPS (CPU, RAM, disco, uptime) para o dashboard do Super Admin
CREATE TABLE "MedidaVps" (
    "id" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cpu" INTEGER,
    "ram" INTEGER,
    "disco" INTEGER,
    "uptimeS" INTEGER,
    CONSTRAINT "MedidaVps_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "MedidaVps_criadoEm_idx" ON "MedidaVps"("criadoEm");
