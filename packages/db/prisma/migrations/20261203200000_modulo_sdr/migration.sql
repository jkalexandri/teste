-- CreateEnum
CREATE TYPE "SdrStatusScript" AS ENUM ('ATIVO', 'INATIVO', 'ARQUIVADO');

-- CreateEnum
CREATE TYPE "SdrObjetivo" AS ENUM ('REATIVAR', 'QUALIFICAR', 'AGENDAR_VISITA');

-- CreateEnum
CREATE TYPE "SdrStatusAcao" AS ENUM ('RASCUNHO', 'ATIVA', 'PAUSADA', 'CONCLUIDA');

-- CreateEnum
CREATE TYPE "SdrStatusLead" AS ENUM ('AGUARDANDO', 'EM_CONVERSA', 'INTERESSADO', 'SEM_INTERESSE', 'SEM_RESPOSTA', 'NUMERO_INVALIDO');

-- CreateEnum
CREATE TYPE "SdrRemetente" AS ENUM ('IA', 'CLIENTE', 'SISTEMA');

-- CreateEnum
CREATE TYPE "SdrTipoTentativa" AS ENUM ('TENTATIVA_1', 'TENTATIVA_2', 'TENTATIVA_3');

-- CreateEnum
CREATE TYPE "SdrStatusFila" AS ENUM ('AGENDADO', 'ENVIADO', 'CANCELADO', 'FALHOU');

-- AlterTable
ALTER TABLE "Empresa" ADD COLUMN     "sdrAte" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "SdrScript" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "produtoOrigem" TEXT NOT NULL DEFAULT '',
    "conteudoScript" TEXT NOT NULL,
    "arquivoOriginalNome" TEXT,
    "status" "SdrStatusScript" NOT NULL DEFAULT 'ATIVO',
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SdrScript_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SdrAcao" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "sdrScriptId" TEXT NOT NULL,
    "produtoOrigem" TEXT NOT NULL DEFAULT '',
    "objetivo" "SdrObjetivo" NOT NULL DEFAULT 'REATIVAR',
    "nomeAtendenteIA" TEXT NOT NULL DEFAULT '',
    "horarioInicio" TEXT NOT NULL DEFAULT '09:00',
    "horarioFim" TEXT NOT NULL DEFAULT '19:00',
    "intervaloMinSeg" INTEGER NOT NULL DEFAULT 40,
    "intervaloMaxSeg" INTEGER NOT NULL DEFAULT 120,
    "maxTentativas" INTEGER NOT NULL DEFAULT 3,
    "status" "SdrStatusAcao" NOT NULL DEFAULT 'RASCUNHO',
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SdrAcao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SdrLead" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "sdrAcaoId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "telefone" TEXT NOT NULL,
    "produtoOrigem" TEXT NOT NULL DEFAULT '',
    "dataEntrada" TIMESTAMP(3),
    "motivoNaoFechamento" TEXT,
    "status" "SdrStatusLead" NOT NULL DEFAULT 'AGUARDANDO',
    "passoAtual" INTEGER NOT NULL DEFAULT 1,
    "opcaoAtual" INTEGER NOT NULL DEFAULT 0,
    "ultimaPergunta" TEXT,
    "ultimaRespostaCliente" TEXT,
    "tentativasEnviadas" INTEGER NOT NULL DEFAULT 0,
    "ultimaTentativaEm" TIMESTAMP(3),
    "conversaAtiva" BOOLEAN NOT NULL DEFAULT false,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SdrLead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SdrOpcao" (
    "id" TEXT NOT NULL,
    "sdrAcaoId" TEXT NOT NULL,
    "sdrLeadId" TEXT,
    "ordem" INTEGER NOT NULL,
    "nomeEmpreendimento" TEXT NOT NULL,
    "valor" TEXT NOT NULL,
    "regiao" TEXT NOT NULL DEFAULT '',
    "metragem" TEXT,
    "tipologia" TEXT,
    "finalidade" TEXT,
    "diferencial" TEXT NOT NULL DEFAULT '',
    "link" TEXT,
    "arquivoPdf" TEXT,
    "imagem" TEXT,

    CONSTRAINT "SdrOpcao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SdrConversa" (
    "id" TEXT NOT NULL,
    "sdrLeadId" TEXT NOT NULL,
    "remetente" "SdrRemetente" NOT NULL,
    "mensagem" TEXT NOT NULL,
    "passoNoMomento" INTEGER NOT NULL DEFAULT 1,
    "opcaoNoMomento" INTEGER,
    "enviadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SdrConversa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SdrFilaEnvio" (
    "id" TEXT NOT NULL,
    "sdrLeadId" TEXT NOT NULL,
    "sdrAcaoId" TEXT NOT NULL,
    "tipo" "SdrTipoTentativa" NOT NULL,
    "agendadoPara" TIMESTAMP(3) NOT NULL,
    "enviadoEm" TIMESTAMP(3),
    "status" "SdrStatusFila" NOT NULL DEFAULT 'AGENDADO',
    "motivoFalha" TEXT,

    CONSTRAINT "SdrFilaEnvio_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SdrScript_empresaId_status_idx" ON "SdrScript"("empresaId", "status");

-- CreateIndex
CREATE INDEX "SdrAcao_empresaId_status_idx" ON "SdrAcao"("empresaId", "status");

-- CreateIndex
CREATE INDEX "SdrLead_empresaId_status_idx" ON "SdrLead"("empresaId", "status");

-- CreateIndex
CREATE INDEX "SdrLead_usuarioId_status_idx" ON "SdrLead"("usuarioId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "SdrLead_sdrAcaoId_telefone_key" ON "SdrLead"("sdrAcaoId", "telefone");

-- CreateIndex
CREATE INDEX "SdrOpcao_sdrAcaoId_ordem_idx" ON "SdrOpcao"("sdrAcaoId", "ordem");

-- CreateIndex
CREATE INDEX "SdrConversa_sdrLeadId_enviadoEm_idx" ON "SdrConversa"("sdrLeadId", "enviadoEm");

-- CreateIndex
CREATE INDEX "SdrFilaEnvio_status_agendadoPara_idx" ON "SdrFilaEnvio"("status", "agendadoPara");

-- AddForeignKey
ALTER TABLE "SdrScript" ADD CONSTRAINT "SdrScript_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SdrScript" ADD CONSTRAINT "SdrScript_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SdrAcao" ADD CONSTRAINT "SdrAcao_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SdrAcao" ADD CONSTRAINT "SdrAcao_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SdrAcao" ADD CONSTRAINT "SdrAcao_sdrScriptId_fkey" FOREIGN KEY ("sdrScriptId") REFERENCES "SdrScript"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SdrLead" ADD CONSTRAINT "SdrLead_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SdrLead" ADD CONSTRAINT "SdrLead_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SdrLead" ADD CONSTRAINT "SdrLead_sdrAcaoId_fkey" FOREIGN KEY ("sdrAcaoId") REFERENCES "SdrAcao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SdrOpcao" ADD CONSTRAINT "SdrOpcao_sdrAcaoId_fkey" FOREIGN KEY ("sdrAcaoId") REFERENCES "SdrAcao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SdrOpcao" ADD CONSTRAINT "SdrOpcao_sdrLeadId_fkey" FOREIGN KEY ("sdrLeadId") REFERENCES "SdrLead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SdrConversa" ADD CONSTRAINT "SdrConversa_sdrLeadId_fkey" FOREIGN KEY ("sdrLeadId") REFERENCES "SdrLead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SdrFilaEnvio" ADD CONSTRAINT "SdrFilaEnvio_sdrLeadId_fkey" FOREIGN KEY ("sdrLeadId") REFERENCES "SdrLead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SdrFilaEnvio" ADD CONSTRAINT "SdrFilaEnvio_sdrAcaoId_fkey" FOREIGN KEY ("sdrAcaoId") REFERENCES "SdrAcao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

