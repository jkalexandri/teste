-- SDR vira entrada do FilaPro (decisão #306): lead interessado é transferido para Leads/Conversas IA pela Roleta do FilaPro.
ALTER TYPE "SdrStatusLead" ADD VALUE IF NOT EXISTS 'TRANSFERIDO';
ALTER TABLE "SdrLead" ADD COLUMN "transferidoEm" TIMESTAMP(3), ADD COLUMN "leadFilaproId" TEXT;
ALTER TABLE "SdrAcao" ADD COLUMN "mensagemConsultor" TEXT NOT NULL DEFAULT '';
ALTER TABLE "LeadAnuncio" ADD COLUMN "sdrLeadId" TEXT;
