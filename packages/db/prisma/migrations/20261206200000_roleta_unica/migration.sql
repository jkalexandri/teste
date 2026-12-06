-- Roleta única (decisão #307): quem participava da antiga Roleta SDR passa a participar da Roleta do FilaPro Leads.
-- As colunas da Roleta SDR ficam no banco, sem uso, para não perder dados.
UPDATE "Usuario" SET "naRoleta" = true WHERE "naRoletaSdr" = true AND "cargo" = 'USUARIO';
