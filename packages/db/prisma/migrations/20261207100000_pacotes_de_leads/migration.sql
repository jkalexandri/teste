-- Pacote de leads (Módulo 5, decisão #355): todo lead pertence a um pacote do próprio dono.

CREATE TABLE "PacoteLeads" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "empresaId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PacoteLeads_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PacoteLeads_usuarioId_idx" ON "PacoteLeads"("usuarioId");
CREATE INDEX "PacoteLeads_empresaId_idx" ON "PacoteLeads"("empresaId");
-- Nome único por dono, sem diferenciar maiúsculas
CREATE UNIQUE INDEX "PacoteLeads_usuarioId_nome_key" ON "PacoteLeads"("usuarioId", lower("nome"));
ALTER TABLE "PacoteLeads" ADD CONSTRAINT "PacoteLeads_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Lead" ADD COLUMN "pacoteId" TEXT;
CREATE INDEX "Lead_pacoteId_idx" ON "Lead"("pacoteId");
-- NO ACTION (e não RESTRICT): ao apagar um usuário, os pacotes e os leads dele saem na mesma instrução
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_pacoteId_fkey" FOREIGN KEY ("pacoteId") REFERENCES "PacoteLeads"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE "ImportacaoLeads" ADD COLUMN "pacoteId" TEXT;
ALTER TABLE "Campanha" ADD COLUMN "pacotesEscolhidos" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Leads que já existem: um pacote "Leads antigos" para cada dono
INSERT INTO "PacoteLeads" ("id", "nome", "usuarioId", "empresaId", "criadoEm", "atualizadoEm")
SELECT 'pl' || md5(l."usuarioId" || 'antigos'), 'Leads antigos', l."usuarioId", max(l."empresaId"), now(), now()
FROM "Lead" l GROUP BY l."usuarioId";
UPDATE "Lead" l SET "pacoteId" = p."id" FROM "PacoteLeads" p WHERE p."usuarioId" = l."usuarioId" AND lower(p."nome") = 'leads antigos' AND l."pacoteId" IS NULL;

-- Garantia no banco: lead sem pacote (ou com pacote de outro usuário) vai para o pacote "Leads antigos" do dono atual
CREATE OR REPLACE FUNCTION "lead_garante_pacote"() RETURNS trigger AS $$
BEGIN
  IF NEW."pacoteId" IS NOT NULL THEN
    PERFORM 1 FROM "PacoteLeads" WHERE "id" = NEW."pacoteId" AND "usuarioId" = NEW."usuarioId";
    IF FOUND THEN RETURN NEW; END IF;
  END IF;
  INSERT INTO "PacoteLeads" ("id", "nome", "usuarioId", "empresaId", "criadoEm", "atualizadoEm")
  VALUES ('pl' || md5(random()::text || clock_timestamp()::text), 'Leads antigos', NEW."usuarioId", NEW."empresaId", now(), now())
  ON CONFLICT ("usuarioId", (lower("nome"))) DO NOTHING;
  SELECT "id" INTO NEW."pacoteId" FROM "PacoteLeads" WHERE "usuarioId" = NEW."usuarioId" AND lower("nome") = 'leads antigos';
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "lead_pacote" BEFORE INSERT OR UPDATE OF "usuarioId", "pacoteId" ON "Lead" FOR EACH ROW EXECUTE FUNCTION "lead_garante_pacote"();
