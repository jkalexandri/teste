-- IPs dos WhatsApp, etapa 3: queda de IP e troca automática (decisão #322)
ALTER TABLE "IpWhatsapp" ADD COLUMN "quedaEm" TIMESTAMP(3), ADD COLUMN "quedaConfirmadaEm" TIMESTAMP(3);
ALTER TABLE "WhatsappSessao" ADD COLUMN "trocaIp" BOOLEAN NOT NULL DEFAULT false;
