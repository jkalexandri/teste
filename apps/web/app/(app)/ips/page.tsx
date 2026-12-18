// Super Admin → IPs dos WhatsApp (decisão #320): cadastro e controle dos IPs (proxies) pelos quais os números conectam.
import { prisma } from "@filapro/db";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import Cabecalho from "@/components/app/Cabecalho";
import { protegerTela } from "@/lib/auth/tela";
import { dadosIpPlataforma, LEGADO_REAL } from "@/lib/ip-plataforma";
import { dadosSaidaIps } from "@/lib/saida-ips";
import IpsDeSaida from "@/components/ips/IpsDeSaida";
import GestaoIps, { type IpLinha } from "./GestaoIps";

export const dynamic = "force-dynamic";

export default async function IpsPage() {
  await protegerTela(); // trava da tela antes de qualquer dado (decisão #130)
  const [ips, config, aguardando, legados, naFila, emTroca, ipPlataforma, saida] = await Promise.all([
    prisma.ipWhatsapp.findMany({ where: { tipo: { not: "PLATAFORMA" } }, orderBy: [{ tipo: "asc" }, { criadoEm: "asc" }], include: { sessoes: { select: { usuario: { select: { nome: true } } } } } }),
    prisma.configVenda.upsert({ where: { id: "config" }, update: {}, create: { id: "config" } }),
    prisma.whatsappSessao.count({ where: { aguardandoIp: true, bloqueada: false } }),
    prisma.whatsappSessao.count({ where: LEGADO_REAL }),
    prisma.whatsappSessao.count({ where: { ...LEGADO_REAL, migrarIp: true } }),
    prisma.whatsappSessao.count({ where: { trocaIp: true, bloqueada: false } }),
    dadosIpPlataforma(),
    dadosSaidaIps(),
  ]);
  // A senha do proxy nunca sai do servidor: a tela só recebe se existe senha guardada
  const linhas: IpLinha[] = ips.map((i) => ({
    id: i.id, endereco: i.endereco, porta: i.porta, usuario: i.usuario, temSenha: !!i.senha, tipo: i.tipo as IpLinha["tipo"], pais: i.pais, vagas: i.vagas,
    usadas: i.sessoes.length, quem: i.sessoes.map((x) => x.usuario?.nome ?? "—"),
    custoMensal: i.custoMensal, ativo: i.ativo, estado: i.estado, erro: i.erro, testadoEm: i.testadoEm?.toISOString() ?? null, quedaEm: i.quedaEm?.toISOString() ?? null, quedaConfirmada: !!i.quedaConfirmadaEm,
  }));
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho rotulo="Super Admin • Configurações" titulo="IPs dos WhatsApp" descricao={`IPs (proxies) pelos quais os números de WhatsApp dos clientes conectam. ${config.ipsVagasIndividual} por IP no Individual e ${config.ipsVagasEmpresa} na Empresa; empresas não dividem IP.`} /></CabecalhoFixo><AreaRolagem>
      <GestaoIps saida={<IpsDeSaida dados={saida} />} ips={linhas} porTipo={{ INDIVIDUAL: config.ipsVagasIndividual, EMPRESA: config.ipsVagasEmpresa }} aguardando={aguardando} legados={legados} naFila={naFila} emTroca={emTroca} plataforma={ipPlataforma} config={{ ipsAvisarVagas: config.ipsAvisarVagas, ipsEsperaQuedaMin: config.ipsEsperaQuedaMin, ipsIntervaloMigracaoMin: config.ipsIntervaloMigracaoMin }} />
    </AreaRolagem></PaginaFixa>
  );
}
