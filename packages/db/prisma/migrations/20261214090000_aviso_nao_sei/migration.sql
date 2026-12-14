-- Decisão #422: um aviso "a IA não soube responder" por lead até o usuário responder
ALTER TABLE "Lead" ADD COLUMN "avisoNaoSeiEm" TIMESTAMP(3);
