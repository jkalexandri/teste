-- Quedas e bloqueios de cada WhatsApp (decisão #416): alimentam a saúde do número
CREATE TABLE "EventoSessao" (
    "id" TEXT NOT NULL,
    "sessaoId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "codigo" INTEGER NOT NULL DEFAULT 0,
    "em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EventoSessao_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "EventoSessao_sessaoId_em_idx" ON "EventoSessao"("sessaoId", "em");
CREATE INDEX "EventoSessao_em_idx" ON "EventoSessao"("em");
