-- Campanha: pacotes e leads avulsos juntos; lead que já está em outra campanha fica de fora por padrão (decisão #357).
ALTER TABLE "Campanha" ADD COLUMN "incluirEmOutraCampanha" BOOLEAN NOT NULL DEFAULT false;
