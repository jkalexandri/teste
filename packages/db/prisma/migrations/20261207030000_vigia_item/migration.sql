-- Último nível e valor relatados pelo vigia da VPS (painel do Super Admin)
CREATE TABLE "VigiaItem" (
    "id" TEXT NOT NULL,
    "nivel" TEXT NOT NULL,
    "valor" TEXT,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "VigiaItem_pkey" PRIMARY KEY ("id")
);
