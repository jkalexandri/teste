-- Horário em que cada rotina da VPS rodou (backups etc.), enviado pelo vigia
ALTER TABLE "VigiaItem" ADD COLUMN "quando" TIMESTAMP(3);
