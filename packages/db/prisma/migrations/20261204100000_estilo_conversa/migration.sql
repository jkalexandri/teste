-- Estilo de conversa da IA (decisão #271): exemplos, frases proibidas e tamanho das respostas
ALTER TABLE "FichaEmpresa" ADD COLUMN "estiloExemplos" TEXT NOT NULL DEFAULT '';
ALTER TABLE "FichaEmpresa" ADD COLUMN "estiloProibidas" TEXT NOT NULL DEFAULT '';
ALTER TABLE "FichaEmpresa" ADD COLUMN "estiloTamanho" TEXT NOT NULL DEFAULT 'NORMAL';
