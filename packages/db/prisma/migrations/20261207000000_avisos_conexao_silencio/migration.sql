-- Avisos: conexão segura (IPs) com liga/desliga e horário de silêncio (decisão #324)
ALTER TABLE "Usuario" ADD COLUMN "avisoConexao" BOOLEAN NOT NULL DEFAULT true, ADD COLUMN "silencioAtivo" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "silencioDe" TEXT NOT NULL DEFAULT '22:00', ADD COLUMN "silencioAte" TEXT NOT NULL DEFAULT '07:00';
