-- Camada 1 do antibloqueio — lista de versões da mensagem (decisão #232)
ALTER TABLE "Campanha" ADD COLUMN "versoes" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "Campanha" ADD COLUMN "variarVersoes" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Campanha" ADD COLUMN "geracoesIA" INTEGER NOT NULL DEFAULT 0;

-- Campanhas que já existem mantêm o comportamento de antes:
-- as variações escritas viram versões (origem "manual", estrutura "DIRETO") e a Camada 1 fica ligada só onde a randomização estava ligada.
UPDATE "Campanha" c SET "versoes" = COALESCE(
  (SELECT jsonb_agg(jsonb_build_object('texto', v, 'estrutura', 'DIRETO', 'origem', 'manual'))
     FROM unnest(c."variacoes") AS v WHERE btrim(v) <> ''),
  '[]'::jsonb);
UPDATE "Campanha" SET "variarVersoes" = "randomizar";
