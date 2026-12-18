-- WhatsApp por IP (pedido do dono, 18/12/2026): quantos números por IP Individual e por IP de Empresa. Só acrescenta.
ALTER TABLE "ConfigVenda" ADD COLUMN "ipsVagasIndividual" INTEGER NOT NULL DEFAULT 2;
ALTER TABLE "ConfigVenda" ADD COLUMN "ipsVagasEmpresa" INTEGER NOT NULL DEFAULT 2;
