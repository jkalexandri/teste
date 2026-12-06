-- Treinamento da IA do SDR (decisão #312): ficha própria do SDR, com os seus produtos e materiais
ALTER TABLE "FichaEmpresa" ADD COLUMN "sdrEmpresaId" TEXT;
CREATE UNIQUE INDEX "FichaEmpresa_sdrEmpresaId_key" ON "FichaEmpresa"("sdrEmpresaId");
