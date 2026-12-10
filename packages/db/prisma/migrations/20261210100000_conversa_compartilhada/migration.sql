-- Conversa compartilhada com o Admin da Empresa por tempo limitado (decisão #371). Só acrescenta uma tabela.
CREATE TABLE "ConversaCompartilhada" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "minutos" INTEGER NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "iniciadoEm" TIMESTAMP(3),
    "expiraEm" TIMESTAMP(3),
    "encerradaEm" TIMESTAMP(3),
    CONSTRAINT "ConversaCompartilhada_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ConversaCompartilhada_empresaId_encerradaEm_idx" ON "ConversaCompartilhada"("empresaId", "encerradaEm");
CREATE INDEX "ConversaCompartilhada_leadId_idx" ON "ConversaCompartilhada"("leadId");
ALTER TABLE "ConversaCompartilhada" ADD CONSTRAINT "ConversaCompartilhada_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ConversaCompartilhada" ADD CONSTRAINT "ConversaCompartilhada_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;
