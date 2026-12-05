-- SdrConversa: código no WhatsApp e estado de entrega (✓ enviada, ✓✓ entregue, ✓✓ azul lida) — v1.124.0
ALTER TABLE "SdrConversa" ADD COLUMN "waId" TEXT;
ALTER TABLE "SdrConversa" ADD COLUMN "entrega" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "SdrConversa_waId_idx" ON "SdrConversa"("waId");
