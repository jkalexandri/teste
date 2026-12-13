-- Memória do número (decisão #417): histórico resumido por telefone
CREATE TABLE "MemoriaNumero" (
    "telefone" TEXT NOT NULL,
    "primeiraConexaoEm" TIMESTAMP(3) NOT NULL,
    "ultimaConexaoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "meses" JSONB NOT NULL DEFAULT '{}',
    "eventos" JSONB NOT NULL DEFAULT '[]',
    "usos" JSONB NOT NULL DEFAULT '[]',
    "bloqueioEm" TIMESTAMP(3),
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemoriaNumero_pkey" PRIMARY KEY ("telefone")
);
