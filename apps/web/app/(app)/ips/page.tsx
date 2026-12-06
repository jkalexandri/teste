// Super Admin → IPs dos WhatsApp (decisão #320): cadastro e controle dos IPs (proxies) pelos quais os números conectam.
import { prisma } from "@filapro/db";
import Cabecalho from "@/components/app/Cabecalho";
import { protegerTela } from "@/lib/auth/tela";
import GestaoIps, { type IpLinha } from "./GestaoIps";

export const dynamic = "force-dynamic";

export default async function IpsPage() {
  await protegerTela(); // trava da tela antes de qualquer dado (decisão #130)
  const [ips, config] = await Promise.all([
    prisma.ipWhatsapp.findMany({ orderBy: [{ tipo: "asc" }, { criadoEm: "asc" }] }),
    prisma.configVenda.upsert({ where: { id: "config" }, update: {}, create: { id: "config" } }),
  ]);
  // A senha do proxy nunca sai do servidor: a tela só recebe se existe senha guardada
  const linhas: IpLinha[] = ips.map((i) => ({
    id: i.id, endereco: i.endereco, porta: i.porta, usuario: i.usuario, temSenha: !!i.senha, tipo: i.tipo, pais: i.pais, vagas: i.vagas,
    usadas: 0, // os números ligados a cada IP entram na etapa 2 (distribuição)
    custoMensal: i.custoMensal, ativo: i.ativo, estado: i.estado, erro: i.erro, testadoEm: i.testadoEm?.toISOString() ?? null,
  }));
  return (
    <section className="flex-1 flex flex-col">
      <Cabecalho rotulo="Super Admin • Configurações" titulo="IPs dos WhatsApp" descricao="IPs (proxies) pelos quais os números de WhatsApp dos clientes conectam. 2 números por IP; empresas não dividem IP." />
      <GestaoIps ips={linhas} config={{ ipsAvisarVagas: config.ipsAvisarVagas, ipsEsperaQuedaMin: config.ipsEsperaQuedaMin, ipsIntervaloMigracaoMin: config.ipsIntervaloMigracaoMin }} />
    </section>
  );
}
