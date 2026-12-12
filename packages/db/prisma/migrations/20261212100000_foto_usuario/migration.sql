-- Foto de perfil do usuário (decisão #374)
ALTER TABLE "Usuario" ADD COLUMN "fotoEm" TIMESTAMP(3);

CREATE TABLE "FotoUsuario" (
    "usuarioId" TEXT NOT NULL,
    "dados" BYTEA NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FotoUsuario_pkey" PRIMARY KEY ("usuarioId")
);

ALTER TABLE "FotoUsuario" ADD CONSTRAINT "FotoUsuario_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;
