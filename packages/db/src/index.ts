import { prisma as clientePrisma } from "./cliente";

// Cliente único do Prisma (criado em cliente.ts, para os módulos compartilhados usarem o mesmo sem importar o índice)
export const prisma = clientePrisma;

export * from "@prisma/client";
export * from "./senha";
export * from "./codigos";
export * from "./envio";
export * from "./versoes";
export * from "./midia";
export * from "./risco";
export * from "./saldo";
export * from "./leads";
export * from "./pacotes";
export * from "./arquivos-ia";
export * from "./nome-lead";
export * from "./acesso-conta";
export * from "./sdr-frio";
