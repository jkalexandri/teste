-- Importação de leads progressiva: os leads são liberados a cada lote testado; contadores para a lista de andamento e pausa sem conexão. Só acrescenta.
ALTER TABLE "ImportacaoLeads" ADD COLUMN "liberados" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ImportacaoLeads" ADD COLUMN "descartados" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ImportacaoLeads" ADD COLUMN "pausada" BOOLEAN NOT NULL DEFAULT false;
