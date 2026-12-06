-- IPs dos WhatsApp, etapa 2: vínculo número↔IP, espera por vaga e migração gradual (decisão #320)
ALTER TABLE "WhatsappSessao" ADD COLUMN "ipId" TEXT,
ADD COLUMN "aguardandoIp" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "ipLegado" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "migrarIp" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ConfigVenda" ADD COLUMN "ipsAtivadoEm" TIMESTAMP(3);
ALTER TABLE "WhatsappSessao" ADD CONSTRAINT "WhatsappSessao_ipId_fkey" FOREIGN KEY ("ipId") REFERENCES "IpWhatsapp"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "WhatsappSessao_ipId_idx" ON "WhatsappSessao"("ipId");
