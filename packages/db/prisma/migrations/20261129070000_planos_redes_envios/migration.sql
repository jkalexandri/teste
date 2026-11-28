-- Nome "Envios" no lugar de "Disparos" na categoria Redes Sociais + Envios (decisão #193).
-- Só renomeia planos que ainda têm o nome criado automaticamente (o que o dono já renomeou não é tocado).
UPDATE "Plano" SET "nome" = replace("nome", 'Redes Sociais + Disparos', 'Redes Sociais + Envios')
WHERE "categoria" = 'REDES_DISPAROS' AND "nome" LIKE 'Redes Sociais + Disparos%';
