-- IPs dos WhatsApp e custo dos IPs nos planos (decisão #320)
CREATE TYPE "TipoIp" AS ENUM ('INDIVIDUAL', 'EMPRESA', 'SDR');
CREATE TYPE "EstadoIp" AS ENUM ('NAO_TESTADO', 'OK', 'FALHA');

ALTER TABLE "Plano" ADD COLUMN "custoIp" INTEGER,
ADD COLUMN "numerosPorIp" INTEGER NOT NULL DEFAULT 2,
ADD COLUMN "numerosPorUsuario" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "incluirCustoIp" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "ConfigVenda" ADD COLUMN "ipsAvisarVagas" INTEGER NOT NULL DEFAULT 2,
ADD COLUMN "ipsEsperaQuedaMin" INTEGER NOT NULL DEFAULT 5,
ADD COLUMN "ipsIntervaloMigracaoMin" INTEGER NOT NULL DEFAULT 3;

CREATE TABLE "IpWhatsapp" (
    "id" TEXT NOT NULL,
    "endereco" TEXT NOT NULL,
    "porta" INTEGER NOT NULL,
    "usuario" TEXT NOT NULL DEFAULT '',
    "senha" TEXT NOT NULL DEFAULT '',
    "tipo" "TipoIp" NOT NULL,
    "pais" TEXT NOT NULL DEFAULT 'BR',
    "vagas" INTEGER NOT NULL DEFAULT 2,
    "custoMensal" INTEGER NOT NULL DEFAULT 0,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "estado" "EstadoIp" NOT NULL DEFAULT 'NAO_TESTADO',
    "erro" TEXT NOT NULL DEFAULT '',
    "testadoEm" TIMESTAMP(3),
    "empresaId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "IpWhatsapp_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "IpWhatsapp_endereco_porta_key" ON "IpWhatsapp"("endereco", "porta");
CREATE INDEX "IpWhatsapp_tipo_ativo_idx" ON "IpWhatsapp"("tipo", "ativo");
