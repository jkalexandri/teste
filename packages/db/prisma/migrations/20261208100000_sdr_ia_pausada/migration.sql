-- Conversas IA do SDR: o responsável pode parar a IA em um lead (não responde nem faz o retorno de 48 h)
ALTER TABLE "SdrLead" ADD COLUMN "iaPausada" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SdrLead" ADD COLUMN "iaPausaMotivo" TEXT;
