-- Teste periódico de conexão com o WhatsApp (decisão #218)
CREATE TABLE "SaudeRede" (
    "alvo" TEXT NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "tipo" TEXT NOT NULL,
    "detalhe" TEXT NOT NULL DEFAULT '',
    "falhasSeguidas" INTEGER NOT NULL DEFAULT 0,
    "alertadoEm" TIMESTAMP(3),
    "verificadoEm" TIMESTAMP(3) NOT NULL,
    "mudouEm" TIMESTAMP(3),
    CONSTRAINT "SaudeRede_pkey" PRIMARY KEY ("alvo")
);
