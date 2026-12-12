-- Aparência (decisão #395): cor do usuário, cor padrão da plataforma e variação do login
ALTER TABLE "Usuario" ADD COLUMN "paleta" TEXT;
ALTER TABLE "ConfigVenda" ADD COLUMN "paletaPadrao" TEXT NOT NULL DEFAULT 'verde';
ALTER TABLE "ConfigVenda" ADD COLUMN "loginVariacao" TEXT NOT NULL DEFAULT 'verde';
