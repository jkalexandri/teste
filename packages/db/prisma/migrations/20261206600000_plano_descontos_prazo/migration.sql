-- Desconto por prazo escolhido na compra (decisão #319): 3, 6 e 12 meses
ALTER TABLE "Plano" ADD COLUMN "descontosPrazo" DOUBLE PRECISION[] DEFAULT ARRAY[0, 0, 0]::DOUBLE PRECISION[];
