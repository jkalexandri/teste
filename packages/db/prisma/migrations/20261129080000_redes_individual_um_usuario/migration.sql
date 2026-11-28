-- Redes Sociais Individual é para 1 usuário: sem opção de vários números de WhatsApp (decisão #195)
UPDATE "Plano" SET "maxWhatsapps" = 1, "precoWhatsappExtra" = NULL WHERE "categoria" = 'REDES' AND "modulo" = 'INDIVIDUAL';
