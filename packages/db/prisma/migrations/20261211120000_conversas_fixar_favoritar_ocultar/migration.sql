-- Conversas IA no celular: fixar (até 5), favoritar e tirar da lista (ocultar) — só do dono do lead
ALTER TABLE "Lead" ADD COLUMN "fixadaEm" TIMESTAMP(3),
ADD COLUMN "favorita" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "ocultaEm" TIMESTAMP(3);
