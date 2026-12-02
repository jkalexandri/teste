-- Camada 2 do antibloqueio — variação de estrutura e "Quebrado em 2 mensagens" (decisão #235)
ALTER TABLE "Campanha" ADD COLUMN "variarEstrutura" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Envio" ADD COLUMN "estrutura" TEXT;
ALTER TABLE "Envio" ADD COLUMN "partes" INTEGER NOT NULL DEFAULT 1;

-- Campanhas que já existem mantêm o comportamento de antes (sem sorteio de estrutura); as novas já nascem com a Camada 2 ligada.
UPDATE "Campanha" SET "variarEstrutura" = false;
