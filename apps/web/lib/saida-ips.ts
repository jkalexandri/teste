// "Por onde sai" (decisão #413): para cada número de WhatsApp, por onde ele sai para a internet agora
// (IP da VPS, IP da Plataforma ou IP do gestor) e o IP real medido de cada saída. Só leitura; só o Super Admin vê.
import "server-only";
import { prisma, TipoIp } from "@filapro/db";
import { formatarTelefone } from "@/lib/telefone";

export type SaidaTipo = "plataforma" | "gestor" | "vps" | "aguardando";
export type GrupoSaida = "plataforma" | "individual" | "empresa";
export type NumeroSaida = { id: string; dono: string; /** Grupo do popup: Plataforma, Individual ou Empresa (decisão #415) */ grupo: GrupoSaida; /** Nome da empresa (só no grupo Empresa) */ empresa: string; numero: string; saida: SaidaTipo; rotulo: string; status: string; conectadoEm: string | null; trocando: boolean };
export type ResumoSaida = { chave: SaidaTipo; titulo: string; detalhe: string; ipReal: string; medidoEm: string | null; numeros: number; estado: "ok" | "vps" | "atencao" | "problema"; aviso: string };
export type DadosSaida = { fase: "DESLIGADO" | "PLATAFORMA" | "USUARIOS"; resumo: ResumoSaida[]; numeros: NumeroSaida[] };

/** Fim do endereço (os 2 últimos blocos) só para a lista curta */
const curto = (e: string) => e.split(".").slice(-2).join(".");

export async function dadosSaidaIps(): Promise<DadosSaida> {
  const [cfg, ips, saude, sessoes] = await Promise.all([
    prisma.configVenda.findUnique({ where: { id: "config" }, select: { ipPlataformaModo: true } }),
    prisma.ipWhatsapp.findMany({ where: { ativo: true }, orderBy: { criadoEm: "asc" } }),
    prisma.saudeRede.findMany(),
    prisma.whatsappSessao.findMany({
      where: { bloqueada: false, OR: [{ creds: { not: null } }, { status: "CONECTADO" }] },
      orderBy: [{ id: "asc" }],
      select: { id: true, numero: true, apelido: true, status: true, conectadoEm: true, ipId: true, aguardandoIp: true, migrarIp: true, trocaIp: true, trocaPlataformaIp: true, usuario: { select: { nome: true, cargo: true, empresa: { select: { nome: true, modulo: true } } } } },
    }),
  ]);
  const fase = cfg?.ipPlataformaModo ?? "DESLIGADO";
  const ipPlat = ips.find((i) => i.tipo === TipoIp.PLATAFORMA) ?? null;
  const porId = new Map(ips.map((i) => [i.id, i]));

  const numeros: NumeroSaida[] = sessoes.map((s) => {
    const ehPlataforma = s.id === "plataforma";
    const superAdmin = s.usuario?.cargo === "SUPERADMIN";
    let saida: SaidaTipo = "vps"; let rotulo = "IP da VPS";
    if (fase !== "DESLIGADO") {
      if (ehPlataforma && ipPlat) { saida = "plataforma"; rotulo = `IP da Plataforma ${curto(ipPlat.endereco)}`; }
      else if (!ehPlataforma && !superAdmin) {
        if (fase === "USUARIOS" && ipPlat) { saida = "plataforma"; rotulo = `IP da Plataforma ${curto(ipPlat.endereco)}`; }
        else if (s.ipId && porId.get(s.ipId)) { saida = "gestor"; rotulo = `IP ${curto(porId.get(s.ipId)!.endereco)}`; }
        else if (s.aguardandoIp) { saida = "aguardando"; rotulo = "Aguardando IP"; }
      }
    }
    const grupo: GrupoSaida = ehPlataforma || superAdmin ? "plataforma" : s.usuario?.empresa?.modulo === "INDIVIDUAL" ? "individual" : "empresa";
    const dono = ehPlataforma ? "Plataforma" : s.apelido ? `${s.usuario?.nome ?? "—"} • ${s.apelido}` : (s.usuario?.nome ?? "—");
    return { id: s.id, dono, grupo, empresa: grupo === "empresa" ? (s.usuario?.empresa?.nome ?? "—") : "", numero: s.numero ? formatarTelefone(s.numero) : "—", saida, rotulo, status: s.status, conectadoEm: s.conectadoEm?.toISOString() ?? null, trocando: s.trocaIp || s.trocaPlataformaIp || s.migrarIp };
  });

  const medida = (alvo: string) => saude.find((x) => x.alvo === alvo);
  const vps = medida("vps");
  const plat = ipPlat ? medida(`ip:${ipPlat.id}`) : undefined;
  const conta = (t: SaidaTipo) => numeros.filter((n) => n.saida === t).length;
  /** Estado da saída: problema se o WhatsApp não aceitou o teste; atenção se o IP medido é igual ao da VPS (proxy sem efeito) */
  const estadoDe = (m: typeof vps, igualVps = false): { estado: ResumoSaida["estado"]; aviso: string } =>
    m && !m.ok ? { estado: "problema", aviso: m.tipo === "recusado" ? "O WhatsApp recusou a conexão" : "Sem resposta no teste" }
      : igualVps ? { estado: "atencao", aviso: "O IP medido é o mesmo da VPS: o proxy não está mudando o IP" }
      : { estado: "ok", aviso: "" };

  const resumo: ResumoSaida[] = [];
  if (ipPlat) {
    const e = estadoDe(plat, !!plat?.ipReal && plat.ipReal === vps?.ipReal);
    resumo.push({ chave: "plataforma", titulo: "IP da Plataforma", detalhe: `${ipPlat.endereco}:${ipPlat.porta}`, ipReal: plat?.ipReal ?? "", medidoEm: plat?.verificadoEm.toISOString() ?? null, numeros: conta("plataforma"), ...e });
  }
  const gestor = ips.filter((i) => i.tipo !== TipoIp.PLATAFORMA);
  if (gestor.length) {
    const caidos = gestor.filter((i) => i.quedaConfirmadaEm || i.estado === "FALHA").length;
    resumo.push({ chave: "gestor", titulo: "IPs dos clientes", detalhe: `${gestor.length} ${gestor.length === 1 ? "IP" : "IPs"}`, ipReal: "", medidoEm: null, numeros: conta("gestor"), estado: caidos ? "problema" : "ok", aviso: caidos ? `${caidos} IP(s) com problema` : "" });
  }
  const eVps = estadoDe(vps);
  resumo.push({ chave: "vps", titulo: "IP da VPS", detalhe: "saída padrão", ipReal: vps?.ipReal ?? "", medidoEm: vps?.verificadoEm.toISOString() ?? null, numeros: conta("vps"), estado: eVps.estado === "ok" ? "vps" : eVps.estado, aviso: eVps.aviso });
  if (conta("aguardando")) resumo.push({ chave: "aguardando", titulo: "Aguardando IP", detalhe: "sem vaga livre", ipReal: "", medidoEm: null, numeros: conta("aguardando"), estado: "atencao", aviso: "" });
  return { fase, resumo, numeros };
}
