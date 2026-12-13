// Campanhas (etapa 8a — prompt seção 8). Abas: Nova, Em andamento, Pausada, Rascunho, Concluída, Cancelada.
// A aba Nova não mostra quantidade. Super Admin também envia (decisão #62): aqui vê as próprias campanhas.
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import { prisma, Cargo, Modulo, StatusCampanha, StatusEnvio, StatusLead, StatusWhatsapp, minParaHora, lerVersoes } from "@filapro/db";
import { obterSessao } from "@/lib/auth/session";
import { STATUS_CAMPANHA_ATIVA, disparosRestantes, janelaDe, numerosComEstado, produtosDaConta } from "@/lib/campanhas";
import BotaoUpgrade from "./BotaoUpgrade";
import NovaCampanhaRaiz from "./NovaCampanhaRaiz";
import { type Rascunho } from "./NovaCampanha";
import { numerosDaCampanha, numerosDesconectados, numerosAnteriores } from "@/lib/campanha-numeros";
import ListaCampanhas, { type CampanhaLinha } from "./ListaCampanhas";
import AbasCampanhas from "./AbasCampanhas";
import CampanhasCelular from "./CampanhasCelular";
import { protegerTela } from "@/lib/auth/tela";
import AtualizarSozinho from "@/components/app/AtualizarSozinho";

export const dynamic = "force-dynamic";

const ABAS = ["nova", "em-andamento", "pausada", "rascunho", "concluida", "cancelada"] as const;
type Aba = (typeof ABAS)[number];
const STATUS_DA_ABA: Record<Exclude<Aba, "nova">, StatusCampanha[]> = {
  "em-andamento": [StatusCampanha.EM_ANDAMENTO, StatusCampanha.AGENDADA],
  pausada: [StatusCampanha.PAUSADA],
  rascunho: [StatusCampanha.RASCUNHO],
  concluida: [StatusCampanha.CONCLUIDA],
  cancelada: [StatusCampanha.CANCELADA],
};

export default async function CampanhasPage({ searchParams }: { searchParams: Promise<{ aba?: string; editar?: string; q?: string; n?: string }> }) {
  await protegerTela(); // trava da tela antes de qualquer dado (decisão #130)
  const s = await obterSessao();
  if (!s) redirect("/login");
  const u = s.usuario;
  if (u.cargo === Cargo.ADMIN_EMPRESA) redirect("/dashboard"); // Admin da Empresa não envia
  // Plano só de Redes Sociais: sem disparos (decisão #185) — a tela explica e leva ao upgrade
  if (u.cargo === Cargo.USUARIO && u.empresa && !u.empresa.permiteDisparos) {
    return (
      <div className="card p-5 max-w-[640px]" data-testid="sem-disparos">
        <h1 className="font-display font-extrabold text-[18px]">Campanhas não incluídas no seu plano</h1>
        <p className="help mt-1">O seu plano é <b>Redes Sociais</b>: recebe e qualifica os leads das redes, mas não dispara campanhas. Para disparar, faça o upgrade para <b>Redes Sociais + Envios</b>.</p>
        {u.empresa.modulo === Modulo.INDIVIDUAL ? <BotaoUpgrade /> : <p className="help mt-2">Peça ao Admin da Empresa para fazer o upgrade.</p>}
      </div>
    );
  }
  const f = await searchParams;
  const aba: Aba = (ABAS as readonly string[]).includes(f.aba ?? "") ? (f.aba as Aba) : "nova";

  // ===== CELULAR (decisão #399): uma lista só no lugar das 6 abas. A aba Nova (assistente) continua igual. =====
  const celular = /Mobi|Android|iPhone|iPad/i.test((await headers()).get("user-agent") ?? "");
  if (celular && (!f.aba || aba !== "nova")) {
    const todas = await prisma.campanha.findMany({ where: { usuarioId: u.id }, orderBy: { atualizadoEm: "desc" }, take: 300 });
    const envTodos = await prisma.envio.groupBy({ by: ["campanhaId", "status"], where: { campanhaId: { in: todas.map((c) => c.id) } }, _count: { _all: true } });
    const contaTodos = (id: string, st: string) => envTodos.find((e) => e.campanhaId === id && e.status === st)?._count._all ?? 0;
    const sessoesCel = await prisma.whatsappSessao.findMany({ where: { usuarioId: u.id, sdr: false }, select: { id: true, apelido: true, numero: true, ultimoNumero: true, status: true } });
    const linhasCel: CampanhaLinha[] = todas.map((c) => ({
      numeros: numerosDaCampanha(c.sessoes, u.id, sessoesCel), desconectados: numerosDesconectados(c.sessoes, u.id, sessoesCel), anteriores: numerosAnteriores(c.numerosAnteriores), trocaAte: c.pausaTrocaAte?.toISOString() ?? null, trocaConfirmada: c.trocaConfirmada,
      id: c.id, assunto: c.assunto || "(sem assunto)", status: c.status, modo: c.modo, bloqueio24h: c.bloqueio24h, mensagem: c.mensagem,
      total: c.totalLeads, enviados: contaTodos(c.id, "ENVIADO"), fila: contaTodos(c.id, "PENDENTE"), falhou: contaTodos(c.id, "FALHOU"), falhas: contaTodos(c.id, "FALHOU") + contaTodos(c.id, "PULADO"),
      criadoEm: c.criadoEm.toISOString(), agendadaPara: c.agendadaPara?.toISOString() ?? null, motivo: c.motivo,
    }));
    const temAndamento = todas.some((c) => c.status === StatusCampanha.EM_ANDAMENTO || c.status === StatusCampanha.AGENDADA);
    return (
      <PaginaFixa>
        <AreaRolagem>
          {/* Tempo real: atualiza sozinho (3 s com campanha em andamento; 10 s sem) */}
          <AtualizarSozinho segundos={temAndamento ? 3 : 10} />
          <CampanhasCelular campanhas={linhasCel} filtroInicial={aba === "nova" ? "todas" : aba} />
        </AreaRolagem>
      </PaginaFixa>
    );
  }

  // Contagem por aba (a aba Nova não mostra quantidade)
  const grupos = await prisma.campanha.groupBy({ by: ["status"], where: { usuarioId: u.id }, _count: { _all: true } });
  const qtd = (st: StatusCampanha[]) => grupos.filter((g) => st.includes(g.status)).reduce((a, g) => a + g._count._all, 0);
  const contagens = Object.fromEntries(Object.entries(STATUS_DA_ABA).map(([k, v]) => [k, qtd(v)]));

  if (aba !== "nova") {
    // Busca por assunto e "Ver mais" de 200 em 200 (Módulo 6, B1)
    const busca = String(f.q ?? "").trim().slice(0, 100);
    const limite = Math.min(5000, Math.max(200, Math.floor(Number(f.n) || 200)));
    const campanhas = await prisma.campanha.findMany({ where: { usuarioId: u.id, status: { in: STATUS_DA_ABA[aba] }, ...(busca ? { assunto: { contains: busca, mode: "insensitive" as const } } : {}) }, orderBy: { atualizadoEm: "desc" }, take: limite + 1 });
    const temMais = campanhas.length > limite;
    if (temMais) campanhas.pop();
    const link = (n: number) => `/campanhas?aba=${aba}${busca ? `&q=${encodeURIComponent(busca)}` : ""}&n=${n}`;
    const env = await prisma.envio.groupBy({ by: ["campanhaId", "status"], where: { campanhaId: { in: campanhas.map((c) => c.id) } }, _count: { _all: true } });
    const conta = (id: string, st: string) => env.find((e) => e.campanhaId === id && e.status === st)?._count._all ?? 0;
    // Números de WhatsApp do usuário, para mostrar qual número cada campanha usa (decisão #278)
    const sessoesDoUsuario = await prisma.whatsappSessao.findMany({ where: { usuarioId: u.id, sdr: false }, select: { id: true, apelido: true, numero: true, ultimoNumero: true, status: true } });
    const linhas: CampanhaLinha[] = campanhas.map((c) => ({
      numeros: numerosDaCampanha(c.sessoes, u.id, sessoesDoUsuario), desconectados: numerosDesconectados(c.sessoes, u.id, sessoesDoUsuario), anteriores: numerosAnteriores(c.numerosAnteriores), trocaAte: c.pausaTrocaAte?.toISOString() ?? null, trocaConfirmada: c.trocaConfirmada,
      id: c.id, assunto: c.assunto || "(sem assunto)", status: c.status, modo: c.modo, bloqueio24h: c.bloqueio24h, mensagem: c.mensagem,
      total: c.totalLeads, enviados: conta(c.id, "ENVIADO"), fila: conta(c.id, "PENDENTE"), falhou: conta(c.id, "FALHOU"), falhas: conta(c.id, "FALHOU") + conta(c.id, "PULADO"),
      criadoEm: c.criadoEm.toISOString(), agendadaPara: c.agendadaPara?.toISOString() ?? null, motivo: c.motivo,
    }));
    return (
      <PaginaFixa>
        <CabecalhoFixo><AbasCampanhas aba={aba} contagens={contagens} /></CabecalhoFixo>
        <AreaRolagem>
        {/* Tempo real (decisão #209): o progresso, Enviados / Fila e as contagens das abas se atualizam sozinhos (a cada 3 s em andamento; 10 s nas outras abas) */}
        <AtualizarSozinho segundos={aba === "em-andamento" ? 3 : 10} />
        <form method="get" action="/campanhas" className="flex gap-2 mt-3" data-testid="busca-campanhas">
          <input type="hidden" name="aba" value={aba} />
          <input name="q" defaultValue={busca} placeholder="Buscar campanha pelo assunto" className="input max-w-[320px]" aria-label="Buscar campanha" />
          <button className="btn-ghost" type="submit">Buscar</button>
          {busca && <a className="btn-ghost" href={`/campanhas?aba=${aba}`}>Limpar</a>}
        </form>
        <ListaCampanhas aba={aba} campanhas={linhas} />
        {temMais && <a className="btn-ghost mt-3 self-start" href={link(limite + 200)} data-testid="ver-mais-campanhas">Ver mais campanhas</a>}
        </AreaRolagem>
      </PaginaFixa>
    );
  }

  // ===== Aba Nova =====
  let rascunho: Rascunho | null = null;
  if (f.editar) {
    const c = await prisma.campanha.findUnique({ where: { id: f.editar }, include: { arquivo: true } });
    if (c && c.usuarioId === u.id && c.status === StatusCampanha.RASCUNHO) {
      // Imagens extras da Camada 6 (decisão #236), na ordem escolhida; arquivo apagado some da lista
      const achadas = c.midiasExtras.length ? await prisma.arquivo.findMany({ where: { id: { in: c.midiasExtras }, usuarioId: u.id } }) : [];
      const extras = c.midiasExtras.map((id) => achadas.find((a) => a.id === id)).filter((a): a is NonNullable<typeof a> => !!a).map((a) => ({ id: a.id, nome: a.nome, tipo: a.tipo, tamanho: a.tamanho }));
      rascunho = {
        id: c.id, assunto: c.assunto, referencia: c.referencia, mensagem: c.mensagem, versoes: lerVersoes(c.versoes), variarVersoes: c.variarVersoes, variarEstrutura: c.variarEstrutura, midiasExtras: extras, variarMidia: c.variarMidia, links: c.links, pausaAlmoco: c.pausaAlmoco, produtoId: c.produtoId, produtoDefinido: c.produtoDefinido, geracoesIA: c.geracoesIA, modo: c.modo, bloqueio24h: c.bloqueio24h,
        descadastro: c.descadastro, textoDescadastro: c.textoDescadastro, incluirDataHora: c.incluirDataHora, eliminarDuplicados: c.eliminarDuplicados,
        randomizar: c.randomizar, selecaoTodos: c.selecaoTodos, selecaoStatus: c.selecaoStatus, leadsEscolhidos: c.leadsEscolhidos, pacotesEscolhidos: c.pacotesEscolhidos, incluirEmOutraCampanha: c.incluirEmOutraCampanha, manterQuemSaiu: c.manterQuemSaiu,
        passo: c.passoRascunho, atualizadoEm: c.atualizadoEm.toISOString(),
        arquivoId: c.arquivoId, sessoes: c.sessoes, arquivo: c.arquivo ? { id: c.arquivo.id, nome: c.arquivo.nome, tipo: c.arquivo.tipo, tamanho: c.arquivo.tamanho } : null,
      };
    }
  }
  const [numeros, totalLeads, arquivos, { janela, global }, restantes, amostraLeads, produtos, pacotes] = await Promise.all([
    numerosComEstado(u.id),
    prisma.lead.count({ where: { usuarioId: u.id, ativo: true } }),
    prisma.arquivo.findMany({ where: { usuarioId: u.id }, orderBy: { criadoEm: "desc" }, take: 50 }),
    janelaDe(u),
    disparosRestantes(u.empresa),
    // Até 2 leads ativos do próprio usuário com nome, só para a Prévia real do Antibloqueio (só o primeiro nome vai para a tela)
    prisma.lead.findMany({ where: { usuarioId: u.id, ativo: true, NOT: { nome: "" } }, orderBy: { criadoEm: "desc" }, take: 2, select: { nome: true } }),
    produtosDaConta(u),
    // Pacotes de leads do usuário, com quantos leads ativos cada um tem (Módulo 5, #355)
    prisma.pacoteLeads.findMany({ where: { usuarioId: u.id }, orderBy: { nome: "asc" }, select: { id: true, nome: true, _count: { select: { leads: { where: { ativo: true } } } } } }),
  ]);
  // Por pacote (decisão #357): quantos pediram para sair e quantos já estão na fila de outra campanha em andamento, agendada ou pausada
  const [sairPorPacote, emOutraPorPacote] = await Promise.all([
    prisma.lead.groupBy({ by: ["pacoteId"], where: { usuarioId: u.id, ativo: true, status: StatusLead.PEDIU_SAIR }, _count: { _all: true } }),
    prisma.lead.groupBy({ by: ["pacoteId"], where: { usuarioId: u.id, ativo: true, envios: { some: { status: StatusEnvio.PENDENTE, campanha: { status: { in: STATUS_CAMPANHA_ATIVA } } } } }, _count: { _all: true } }),
  ]);
  const contaPacote = (lista: { pacoteId: string | null; _count: { _all: number } }[], id: string) => lista.find((x) => x.pacoteId === id)?._count._all ?? 0;
  const iaLigada = (await prisma.configVenda.findUnique({ where: { id: "config" }, select: { iaCampanhasLigada: true } }))?.iaCampanhasLigada !== false;
  const inicio = Math.max(janela.inicio, global.horaMinima), fim = Math.min(janela.fim, global.horaMaxima);

  return (
    <PaginaFixa>
      <CabecalhoFixo><AbasCampanhas aba="nova" contagens={contagens} /></CabecalhoFixo>
      <AreaRolagem>
      <NovaCampanhaRaiz
        rascunho={rascunho}
        produtos={produtos}
        whatsappConectado={numeros.some((n) => n.conectado)}
        numeros={numeros}
        meuId={u.id}
        iaLigada={iaLigada}
        amostraLeads={amostraLeads.map((l) => l.nome.trim().split(/\s+/)[0] ?? "").filter(Boolean)}
        totalLeadsAtivos={totalLeads}
        pacotes={pacotes.map((p) => ({ id: p.id, nome: p.nome, ativos: p._count.leads, pediramSair: contaPacote(sairPorPacote, p.id), emOutra: contaPacote(emOutraPorPacote, p.id) }))}
        arquivos={arquivos.map((a) => ({ id: a.id, nome: a.nome, tipo: a.tipo, tamanho: a.tamanho }))}
        janela={{
          texto: `Segunda a sábado, das ${minParaHora(inicio)} às ${minParaHora(fim)} (sem feriados)`,
          inicio: minParaHora(janela.inicio),
          fim: minParaHora(janela.fim),
          faixa: `${minParaHora(global.horaMinima)} às ${minParaHora(global.horaMaxima)}`,
          // Individual ajusta a própria janela; usuário de empresa vê a do Admin; Super Admin ajusta em "Regras de envio".
          podeAlterar: u.cargo === Cargo.USUARIO && u.empresa?.modulo === Modulo.INDIVIDUAL,
        }}
        restantesTeste={restantes}
      />
      </AreaRolagem>
    </PaginaFixa>
  );
}
