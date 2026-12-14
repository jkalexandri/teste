-- Decisão #422: trava geral dos avisos. O mesmo acontecimento (chave) não avisa duas vezes o mesmo usuário. Só acrescenta uma tabela.
CREATE TABLE "AvisoEnviado" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "chave" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AvisoEnviado_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AvisoEnviado_usuarioId_chave_key" ON "AvisoEnviado"("usuarioId", "chave");
CREATE INDEX "AvisoEnviado_criadoEm_idx" ON "AvisoEnviado"("criadoEm");
