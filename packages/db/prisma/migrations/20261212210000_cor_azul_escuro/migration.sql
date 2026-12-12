-- Cor "Verde" substituída por "Azul escuro" (decisão #400): novo padrão da plataforma e limpeza de quem tinha escolhido o verde.
ALTER TABLE "ConfigVenda" ALTER COLUMN "paletaPadrao" SET DEFAULT 'azulescuro';
UPDATE "ConfigVenda" SET "paletaPadrao" = 'azulescuro' WHERE "paletaPadrao" = 'verde';
UPDATE "Usuario" SET "paleta" = NULL WHERE "paleta" = 'verde';
