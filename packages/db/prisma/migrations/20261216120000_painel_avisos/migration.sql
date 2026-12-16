-- Painel de Avisos (decisão #439): canais por tipo de aviso do usuário e avisos fixos escolhidos pelo Super Admin
ALTER TABLE "Usuario" ADD COLUMN "avisoCanais" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "ConfigVenda" ADD COLUMN "avisosFixos" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "AvisoPendente" ADD COLUMN "whatsapp" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "AvisoPendente" ADD COLUMN "celular" BOOLEAN NOT NULL DEFAULT true;
-- Avisos já guardados (resumo de 10 min ou horário de silêncio) seguem a chave antiga do celular de cada pessoa
UPDATE "AvisoPendente" p SET "celular" = u."avisoCelular" FROM "Usuario" u WHERE p."usuarioId" = u."id";
