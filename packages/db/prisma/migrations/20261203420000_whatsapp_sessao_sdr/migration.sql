-- Módulo SDR, Etapa 4A (decisão #262): marca a sessão de WhatsApp dedicada ao SDR.
ALTER TABLE "WhatsappSessao" ADD COLUMN "sdr" BOOLEAN NOT NULL DEFAULT false;
