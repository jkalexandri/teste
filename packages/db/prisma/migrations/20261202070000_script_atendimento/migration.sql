-- Script de atendimento dos leads (decisão #243): campo novo lido pela IA do Conversas IA.
ALTER TABLE "FichaEmpresa" ADD COLUMN "scriptAtendimento" TEXT NOT NULL DEFAULT '';
