-- Limite de respostas da IA por conversa por dia, escolhido pelo dono (decisão #272)
ALTER TABLE "FichaEmpresa" ADD COLUMN "limiteIaDia" INTEGER NOT NULL DEFAULT 30;
