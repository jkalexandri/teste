-- Limite diário de respostas da IA do SDR (decisão #360): a ficha do SDR passa a usar o campo "limiteIaDia" (antes fixo em 30 no motor).
-- As fichas do SDR que já existiam estão no padrão antigo (30): sobem para o novo padrão (50).
UPDATE "FichaEmpresa" SET "limiteIaDia" = 50 WHERE "sdrEmpresaId" IS NOT NULL AND "limiteIaDia" = 30;
