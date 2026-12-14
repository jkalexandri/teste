-- Decisão #422 (revisada): o aviso "a IA não soube responder" vale 1 vez por mensagem do lead
ALTER TABLE "Lead" DROP COLUMN IF EXISTS "avisoNaoSeiEm";
ALTER TABLE "Lead" ADD COLUMN IF NOT EXISTS "avisoNaoSeiMensagemId" TEXT;
