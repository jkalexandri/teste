-- Módulo 5 (A3): teto diário de testes de WhatsApp nas importações e importação que espera o próximo dia
ALTER TABLE "WhatsappSessao" ADD COLUMN "consultasDia" TEXT, ADD COLUMN "consultasQtd" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ImportacaoLeads" ADD COLUMN "aguardaAte" TIMESTAMP(3), ADD COLUMN "aviso" TEXT;
