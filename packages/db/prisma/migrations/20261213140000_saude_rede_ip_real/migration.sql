-- IP real de cada saída (VPS e proxies), medido junto com o teste de 10 minutos (decisão #413)
ALTER TABLE "SaudeRede" ADD COLUMN "ipReal" TEXT NOT NULL DEFAULT '';
