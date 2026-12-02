-- Camada 10 (decisão #238): confirmação de autorização para contatar os leads, registrada em cada campanha iniciada ou agendada.
ALTER TABLE "Campanha" ADD COLUMN "autorizacaoEm" TIMESTAMP(3);
