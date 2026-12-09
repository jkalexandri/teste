// IP da Plataforma (decisão #368): leitura dos dados para a tela de IPs e para o Dashboard do Super Admin.
import "server-only";
import { prisma, TipoIp, type ModoIpPlataforma } from "@filapro/db";

export type DadosIpPlataforma = {
  modo: ModoIpPlataforma;
  /** Intervalo entre um número e outro na troca de fase (config dos IPs) */
  intervaloMin: number;
  /** null = nenhum IP da Plataforma cadastrado. A senha nunca sai do servidor: só se existe. */
  ip: { id: string; endereco: string; porta: number; usuario: string; temSenha: boolean; custoMensal: number; pais: string; ativo: boolean; estado: "NAO_TESTADO" | "OK" | "FALHA"; erro: string; testadoEm: string | null; quedaConfirmada: boolean } | null;
};

export async function dadosIpPlataforma(): Promise<DadosIpPlataforma> {
  const [cfg, ip] = await Promise.all([
    prisma.configVenda.findUnique({ where: { id: "config" }, select: { ipPlataformaModo: true, ipsIntervaloMigracaoMin: true } }),
    prisma.ipWhatsapp.findFirst({ where: { tipo: TipoIp.PLATAFORMA }, orderBy: { criadoEm: "asc" } }),
  ]);
  return {
    modo: cfg?.ipPlataformaModo ?? "DESLIGADO",
    intervaloMin: cfg?.ipsIntervaloMigracaoMin ?? 3,
    ip: ip ? { id: ip.id, endereco: ip.endereco, porta: ip.porta, usuario: ip.usuario, temSenha: !!ip.senha, custoMensal: ip.custoMensal, pais: ip.pais, ativo: ip.ativo, estado: ip.estado, erro: ip.erro, testadoEm: ip.testadoEm?.toISOString() ?? null, quedaConfirmada: !!ip.quedaConfirmadaEm } : null,
  };
}
