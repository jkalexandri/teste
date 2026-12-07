// Totais da plataforma para a faixa "Totais da plataforma" do Monitoramento (decisão #334): acumulado + um contexto curto de cada um.
// Tudo de dados reais; cache de 5 s (soma os números de todos os usuários).
import "server-only";
import { prisma, Cargo, Modulo } from "@filapro/db";
import { metricasPorUsuario, somar, inicioDeHoje } from "@/lib/metricas";

export type Totais = {
  empresas: number; empresasAtivas: number;
  individuais: number; individuaisNovos7d: number;
  leads: number; leadsHoje: number;
  campanhas: number; campanhasEmAndamento: number;
  enviados: number; enviadosHoje: number;
  fila: number; bloqueados24h: number;
  qualificados: number; qualificadosHoje: number;
};

let cache: { em: number; v: Totais } | null = null;

export async function totaisPlataforma(): Promise<Totais> {
  if (cache && Date.now() - cache.em < 5_000) return cache.v;
  const hoje = inicioDeHoje();
  const d7 = new Date(Date.now() - 7 * 24 * 3600_000);
  const [empresas, empresasAtivas, usuariosEmp, individuais, individuaisNovos7d, leads, leadsHoje, emAndamento, qualificadosHoje] = await Promise.all([
    prisma.empresa.count({ where: { modulo: Modulo.EMPRESARIAL } }),
    prisma.empresa.count({ where: { modulo: Modulo.EMPRESARIAL, ativa: true } }),
    prisma.usuario.findMany({ where: { cargo: Cargo.USUARIO, empresa: { modulo: Modulo.EMPRESARIAL } }, select: { id: true } }), // Admin da Empresa não conta (decisão #23)
    prisma.usuario.findMany({ where: { cargo: Cargo.USUARIO, empresa: { modulo: Modulo.INDIVIDUAL } }, select: { id: true } }),
    prisma.usuario.count({ where: { cargo: Cargo.USUARIO, empresa: { modulo: Modulo.INDIVIDUAL }, criadoEm: { gte: d7 } } }),
    prisma.lead.count(),
    prisma.lead.count({ where: { criadoEm: { gte: hoje } } }),
    prisma.campanha.count({ where: { status: "EM_ANDAMENTO" } }),
    prisma.lead.count({ where: { qualificacaoEm: { gte: hoje } } }),
  ]);
  const m = await metricasPorUsuario([...usuariosEmp.map((x) => x.id), ...individuais.map((x) => x.id)]);
  const g = somar([...m.values()]);
  const v: Totais = {
    empresas, empresasAtivas, individuais: individuais.length, individuaisNovos7d, leads, leadsHoje,
    campanhas: g.campanhas, campanhasEmAndamento: emAndamento, enviados: g.enviados, enviadosHoje: g.enviadosHoje,
    fila: g.fila, bloqueados24h: g.bloqueados24h, qualificados: g.qualificados, qualificadosHoje,
  };
  cache = { em: Date.now(), v };
  return v;
}
