-- Uso do nome do lead pela IA (decisão #254): 1 vez por dia (padrão, inclusive para quem já tem conta), sempre ou nunca
ALTER TABLE "FichaEmpresa" ADD COLUMN "usoNomeLead" TEXT NOT NULL DEFAULT 'DIA';
