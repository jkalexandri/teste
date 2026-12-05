-- Mensagem: código no WhatsApp e estado de entrega (✓ enviada, ✓✓ entregue, ✓✓ azul lida) — v1.123.0
ALTER TABLE "Mensagem" ADD COLUMN "waId" TEXT;
ALTER TABLE "Mensagem" ADD COLUMN "entrega" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "Mensagem_waId_idx" ON "Mensagem"("waId");
