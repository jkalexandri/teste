-- IP da Plataforma, com 3 fases (decisão #368). Só acrescenta: nada muda até o Super Admin escolher uma fase.
ALTER TYPE "TipoIp" ADD VALUE 'PLATAFORMA';
CREATE TYPE "ModoIpPlataforma" AS ENUM ('DESLIGADO', 'PLATAFORMA', 'USUARIOS');
ALTER TABLE "ConfigVenda" ADD COLUMN "ipPlataformaModo" "ModoIpPlataforma" NOT NULL DEFAULT 'DESLIGADO';
ALTER TABLE "WhatsappSessao" ADD COLUMN "trocaPlataformaIp" BOOLEAN NOT NULL DEFAULT false;
