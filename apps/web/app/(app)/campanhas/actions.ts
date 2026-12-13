"use server";

// Ações de Campanhas (etapa 8a). O envio em si acontece no serviço 24/7 (etapa 8b):
// aqui a campanha é montada, salva como rascunho, agendada ou iniciada (fila criada no banco).
import { revalidatePath } from "next/cache";
import { logDaSessao } from "@/lib/logs";
import { prisma, StatusCampanha, StatusEnvio, StatusWhatsapp, regraAnexo, lerVersoes, idsMidias, usaMarcadorLink, ehImagemRodizio, candidatosMidia, candidatos, calcularRisco, MAX_MIDIAS_EXTRAS, MAX_GERACOES, type Versao, type Prisma } from "@filapro/db";
import { atorCampanhas, disparosRestantes, limparDados, produtoDaCampanha, numerosComEstado, numerosParaCampanha, resolverLeads, validarSessoes, type DadosCampanha } from "@/lib/campanhas";
import { apagarArquivoDoWorker, guardarArquivoNoWorker } from "@/lib/worker";
import { formatarTelefone } from "@/lib/telefone";
import { salvarAnexo } from "@/lib/anexo-campanha";
import { ErroIA, gerarMensagens } from "@filapro/ia";

type R = { ok: boolean; mensagem: string; id?: string; /** A campanha já tinha sido iniciada/agendada (decisão #128) */ jaSaiu?: boolean };

async function minhaCampanha(id: string) {
  const u = await atorCampanhas();
  const c = await prisma.campanha.findUnique({ where: { id } });
  return c && c.usuarioId === u.id ? { u, c } : null;
}

async function arquivoValido(usuarioId: string, arquivoId: string | null) {
  if (!arquivoId) return null;
  const a = await prisma.arquivo.findUnique({ where: { id: arquivoId } });
  return a && a.usuarioId === usuarioId ? a.id : null;
}

/**
 * Camada 6 (decisão #236): confere as imagens extras no servidor. Só valem arquivos do próprio usuário, JPG/PNG de até 5 MB, sem repetir o
 * anexo principal nem outra extra (mesmo conteúdo = mesmo hash), no máximo 4. Se o anexo principal não é imagem, não há rodízio: sem extras.
 */
async function extrasValidas(usuarioId: string, principalId: string | null, ids: string[]) {
  if (!ids.length) return [];
  const principal = principalId ? await prisma.arquivo.findUnique({ where: { id: principalId } }) : null;
  if (principal && !ehImagemRodizio(principal)) return [];
  const achados = await prisma.arquivo.findMany({ where: { id: { in: ids }, usuarioId } });
  const vistos = new Set<string>(principal ? [principal.hash || `id:${principal.id}`] : []);
  const saida: string[] = [];
  for (const id of ids) {
    const a = achados.find((x) => x.id === id);
    if (!a || !ehImagemRodizio(a) || a.id === principalId) continue;
    const chave = a.hash || `id:${a.id}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    saida.push(a.id);
  }
  return saida.slice(0, MAX_MIDIAS_EXTRAS);
}

/** Salvar rascunho (abas Mensagem, Leads e Antibloqueio — prompt seção 8). */
export async function salvarRascunho(d: DadosCampanha): Promise<R> {
  const u = await atorCampanhas();
  const dados = limparDados(d);
  dados.arquivoId = await arquivoValido(u.id, dados.arquivoId);
  dados.midiasExtras = await extrasValidas(u.id, dados.arquivoId, idsMidias(dados.midiasExtras));
  Object.assign(dados, await produtoDaCampanha(u, dados.produtoId, dados.produtoDefinido));
  dados.sessoes = await validarSessoes(u.id, dados.sessoes);
  if (d.id) {
    const x = await minhaCampanha(d.id);
    if (!x || x.c.status !== StatusCampanha.RASCUNHO) return { ok: false, mensagem: "Rascunho não encontrado." };
    await prisma.campanha.update({ where: { id: d.id }, data: dados });
    revalidatePath("/campanhas");
    return { ok: true, mensagem: "Rascunho salvo com as alterações atuais.", id: d.id };
  }
  const c = await prisma.campanha.create({ data: { ...dados, usuarioId: u.id, empresaId: u.empresaId } });
  revalidatePath("/campanhas");
  return { ok: true, mensagem: "Rascunho salvo com as alterações atuais.", id: c.id };
}

/**
 * Salvamento automático (decisão #219): cria ou atualiza o rascunho sem avisos, guardando também o passo em que o usuário está.
 * `baseEm` = a versão que esta tela conhece (hora da última gravação). Se o rascunho foi alterado em outra aba ou aparelho
 * depois disso, NÃO sobrescreve: devolve `conflito` e a tela pergunta ao usuário. `forcar` grava mesmo assim (o usuário escolheu).
 */
export async function autoSalvarRascunho(d: DadosCampanha, passo: number, baseEm: string | null, forcar = false): Promise<R & { atualizadoEm?: string; conflito?: boolean }> {
  const u = await atorCampanhas();
  const dados = limparDados(d);
  dados.arquivoId = await arquivoValido(u.id, dados.arquivoId);
  dados.midiasExtras = await extrasValidas(u.id, dados.arquivoId, idsMidias(dados.midiasExtras));
  Object.assign(dados, await produtoDaCampanha(u, dados.produtoId, dados.produtoDefinido));
  dados.sessoes = await validarSessoes(u.id, dados.sessoes);
  const passoOk = Math.min(3, Math.max(0, Math.floor(Number(passo) || 0)));
  if (d.id) {
    const x = await minhaCampanha(d.id);
    if (!x || x.c.status !== StatusCampanha.RASCUNHO) return { ok: false, mensagem: "Esta campanha já foi iniciada, agendada ou excluída." };
    if (!forcar && baseEm && x.c.atualizadoEm.toISOString() !== baseEm) return { ok: false, conflito: true, mensagem: "Esta campanha foi alterada em outra aba ou aparelho." };
    const c = await prisma.campanha.update({ where: { id: d.id }, data: { ...dados, passoRascunho: passoOk } });
    return { ok: true, mensagem: "Salvo.", id: c.id, atualizadoEm: c.atualizadoEm.toISOString() };
  }
  const c = await prisma.campanha.create({ data: { ...dados, passoRascunho: passoOk, usuarioId: u.id, empresaId: u.empresaId } });
  return { ok: true, mensagem: "Salvo.", id: c.id, atualizadoEm: c.atualizadoEm.toISOString() };
}

export async function excluirRascunho(id: string): Promise<R> {
  const x = await minhaCampanha(id);
  if (!x || x.c.status !== StatusCampanha.RASCUNHO) return { ok: false, mensagem: "Rascunho não encontrado." };
  await prisma.campanha.delete({ where: { id } });
  revalidatePath("/campanhas");
  return { ok: true, mensagem: "Rascunho excluído." };
}

/** Prévia da aba Leads: quantos vão receber e quem pediu para sair (decisão #57). */
export async function previaLeads(d: Pick<DadosCampanha, "leadsEscolhidos" | "pacotesEscolhidos" | "manterQuemSaiu" | "incluirEmOutraCampanha">) {
  const u = await atorCampanhas();
  const r = await resolverLeads(u.id, limparDados({ ...(d as DadosCampanha) }));
  const fmt = (l: { id: string; codigo: string; nome: string; telefone: string; pediuSairEm: Date | null }) => ({
    id: l.id, codigo: l.codigo, nome: l.nome, telefone: formatarTelefone(l.telefone), pediuSairEm: l.pediuSairEm?.toISOString() ?? null,
  });
  // Camada 10 (decisão #238): relatório do que ficou de fora e o que o sistema realmente sabe. Só entram categorias reais: o mesmo número
  // repetido (removido), quem pediu para sair (bloqueado por 45 dias ou há mais de 45 dias e não mantido) e quantos ainda não tiveram o
  // WhatsApp confirmado (o sistema confere no envio e pula quem não tem).
  const vistos = new Set<string>();
  const unicos = r.enviar.filter((l) => (vistos.has(l.telefone) ? false : (vistos.add(l.telefone), true)));
  const relatorio = {
    // Leads escolhidos (pacotes + avulsos): os que vão, os que pediram para sair e os que ficaram de fora por estarem em outra campanha
    selecionados: r.enviar.length + r.bloqueados.length + r.antigosSair.length + (d.incluirEmOutraCampanha ? 0 : r.emOutra.length),
    emOutraCampanha: r.emOutra.length,
    incluidosEmOutra: d.incluirEmOutraCampanha ? r.emOutra.length : 0,
    duplicados: r.enviar.length - unicos.length,
    pediramSair: r.bloqueados.length,
    pediramSairAntigos: r.antigosSair.length,
    semConfirmacaoWhatsapp: unicos.filter((l) => !l.whatsappVerificadoEm).length,
  };
  return { total: unicos.length, bloqueados: r.bloqueados.length, emOutra: r.emOutra.length, antigosSair: r.antigosSair.map(fmt), relatorio, restantesTeste: await disparosRestantes(u.empresa) };
}

/** Busca para "Escolher leads" (só ativos do próprio usuário). */
export async function buscarLeads(q: string) {
  const u = await atorCampanhas();
  const dig = q.replace(/\D/g, "");
  const leads = await prisma.lead.findMany({
    where: {
      usuarioId: u.id,
      ativo: true,
      ...(q.trim() ? { OR: [{ nome: { contains: q.trim(), mode: "insensitive" } }, { codigo: q.trim().toUpperCase() }, ...(dig.length >= 4 ? [{ telefone: { contains: dig } }] : [])] } : {}),
    },
    orderBy: { criadoEm: "desc" },
    take: 200,
    select: { id: true, codigo: true, nome: true, telefone: true, status: true, pacoteId: true, pacote: { select: { nome: true } } },
  });
  // O pacote de cada lead aparece na lista (para o usuário ver se o lead já vem de um pacote marcado — decisão #357)
  return leads.map(({ pacote, ...l }) => ({ ...l, pacoteNome: pacote?.nome ?? "", telefone: formatarTelefone(l.telefone) }));
}

/**
 * Iniciar ou agendar (aba Prévia|envio). Cria a fila (um envio por lead) — o serviço 24/7
 * envia respeitando o Antibloqueio (etapa 8b). Depois disso a tela "Nova" é limpa.
 */
export async function iniciarCampanha(d: DadosCampanha, agendarPara: string | null, avisarSempre = false, autorizado = false): Promise<R> {
  const u = await atorCampanhas();
  // Camada 10 (decisão #238): sem a confirmação de autorização, nada é iniciado nem agendado (vale também para chamadas fora da tela)
  if (autorizado !== true) return { ok: false, mensagem: "Confirme que você tem autorização para contatar estes leads antes de iniciar ou agendar." };
  const dados = limparDados(d);
  dados.arquivoId = await arquivoValido(u.id, dados.arquivoId);
  dados.midiasExtras = await extrasValidas(u.id, dados.arquivoId, idsMidias(dados.midiasExtras));
  Object.assign(dados, await produtoDaCampanha(u, dados.produtoId, dados.produtoDefinido));
  // Número escolhido que não existe mais ou foi bloqueado: não troca pelo principal sem avisar (Módulo 6, M3)
  if (dados.sessoes.length) {
    const validos = new Set((await numerosParaCampanha(u.id)).map((n) => n.id));
    if (dados.sessoes.some((id) => !validos.has(id))) return { ok: false, mensagem: "Um dos números escolhidos não está mais disponível (removido ou bloqueado). Escolha os números de novo na aba Antibloqueio." };
  }
  dados.sessoes = await validarSessoes(u.id, dados.sessoes);
  if (!dados.assunto) return { ok: false, mensagem: "Informe o assunto da campanha (aba Mensagem)." };
  if (!dados.mensagem.trim()) return { ok: false, mensagem: "Escreva a mensagem principal (aba Mensagem)." };
  // Produto (decisão #246): é obrigatório escolher um produto ou "Sem vínculo" para seguir
  if (!dados.produtoDefinido) return { ok: false, mensagem: "Escolha o produto desta campanha (ou “Sem vínculo”) na aba Mensagem." };
  // Camada 6 (decisão #237): o marcador {link} sem nenhum link cadastrado sairia vazio para o lead
  if (!dados.links.length && [dados.mensagem, ...dados.versoes.map((v) => v.texto)].some(usaMarcadorLink)) return { ok: false, mensagem: "A mensagem usa {link}, mas nenhum link foi cadastrado (aba Antibloqueio, Camada 6)." };

  // Estado dos números lido uma vez só (Módulo 6, B3)
  let estadosNumeros: Awaited<ReturnType<typeof numerosComEstado>> | null = null;
  let quando: Date | null = null;
  if (agendarPara) {
    quando = new Date(agendarPara);
    if (Number.isNaN(quando.getTime()) || quando.getTime() < Date.now() + 60_000) return { ok: false, mensagem: "Escolha uma data e hora no futuro para agendar." };
  } else {
    // Pelo menos um dos números escolhidos conectado (decisão #79)
    const nums = await numerosParaCampanha(u.id);
    if (!nums.some((n) => n.conectado && dados.sessoes.includes(n.id))) return { ok: false, mensagem: "Conecte o seu WhatsApp (menu WhatsApp) antes de iniciar." };
    // Pausa de 30 min entre campanhas no mesmo número (decisão #227): só envia pelos números escolhidos que estão livres
    estadosNumeros = await numerosComEstado(u.id);
    const livres = new Set(estadosNumeros.filter((n) => n.restanteMs === 0).map((n) => n.id));
    const escolhidos = dados.sessoes.filter((id) => livres.has(id));
    if (!escolhidos.length) return { ok: false, mensagem: "Todos os números escolhidos estão em pausa de 30 min (foram usados em outra campanha há pouco). Aguarde o primeiro ficar disponível ou agende para depois." };
    dados.sessoes = escolhidos;
  }

  // A campanha escolhe pacotes de leads ou leads avulsos (Módulo 5, #355)
  if (!dados.pacotesEscolhidos.length && !dados.leadsEscolhidos.length) return { ok: false, mensagem: "Escolha pelo menos um pacote de leads ou um lead na aba Leads." };
  const { enviar, emOutra } = await resolverLeads(u.id, dados);
  if (!enviar.length) return { ok: false, mensagem: emOutra.length ? "Todos os leads escolhidos já estão em outra campanha. Para incluí-los mesmo assim, marque “Incluir também os que já estão em outra campanha” na aba Leads." : "Nenhum lead para esta campanha (aba Leads)." };

  // Eliminação de duplicados: o mesmo telefone uma vez só (o banco também garante).
  const vistos = new Set<string>();
  const unicos = enviar.filter((l) => (vistos.has(l.telefone) ? false : (vistos.add(l.telefone), true)));
  // Camada 11 (decisão #240): risco Alto trava o envio no servidor também (sem botão de forçar). Mesma regra pura da tela.
  {
    const arqs = await prisma.arquivo.findMany({ where: { id: { in: [dados.arquivoId, ...dados.midiasExtras].filter((x): x is string => !!x) } } });
    const principal = arqs.find((a) => a.id === dados.arquivoId) ?? null;
    const estados = estadosNumeros ?? (await numerosComEstado(u.id));
    const risco = calcularRisco({
      totalLeads: unicos.length,
      textos: candidatos(dados.mensagem, dados.versoes, dados.variarVersoes).length,
      modo: dados.modo, descadastro: dados.descadastro, usaNome: /\{nome\}/i.test(dados.mensagem),
      numeros: estados.filter((n) => dados.sessoes.includes(n.id)).map((n) => ({ dias: n.dias })),
      imagens: candidatosMidia(principal, dados.midiasExtras.map((id) => arqs.find((a) => a.id === id)).filter((a): a is NonNullable<typeof a> => !!a), dados.variarMidia).filter(ehImagemRodizio).length,
      links: [dados.mensagem, ...dados.versoes.map((v) => v.texto)].some(usaMarcadorLink) ? dados.links.length : 0,
    });
    if (risco.nivel === "ALTO") return { ok: false, mensagem: `Risco de bloqueio alto (${risco.pontos} pontos de 100). Reduza os itens da Camada 11 no passo Antibloqueio para liberar o envio: ${risco.fatores.map((f) => f.rotulo).join("; ")}.` };
  }
  // Ordem embaralhada quando "Randomização" está ligada.
  const ordem = unicos.map((_, i) => i);
  if (dados.randomizar) for (let i = ordem.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ordem[i], ordem[j]] = [ordem[j]!, ordem[i]!]; }

  // Trava contra disparo duplicado (decisão #128): só sai uma campanha que ainda é RASCUNHO.
  // A tela sempre salva o rascunho antes; sem o número do rascunho, nada é criado.
  if (!d.id) return { ok: false, mensagem: "Não foi possível salvar a campanha antes de iniciar. Tente de novo." };
  const campanhaId = d.id;
  const id = await prisma.$transaction(async (tx) => {
    const comum: Prisma.CampanhaUncheckedUpdateInput = {
      ...dados,
      status: quando ? StatusCampanha.AGENDADA : StatusCampanha.EM_ANDAMENTO,
      agendadaPara: quando,
      iniciadaEm: quando ? null : new Date(),
      totalLeads: unicos.length,
      // Resposta à pergunta feita ao iniciar/agendar (decisão #71)
      avisarSempre: !!avisarSempre,
      ultimoAviso: null,
      autorizacaoEm: new Date(),
    };
    // Troca o estado e confere ao mesmo tempo: se outra aba ou outro clique já iniciou, nada muda
    const troca = await tx.campanha.updateMany({ where: { id: campanhaId, usuarioId: u.id, status: StatusCampanha.RASCUNHO }, data: comum as Prisma.CampanhaUncheckedUpdateManyInput });
    if (troca.count === 0) return null;
    const c = { id: campanhaId };
    for (let i = 0; i < unicos.length; i += 1000) {
      await tx.envio.createMany({
        data: unicos.slice(i, i + 1000).map((l, j) => ({ campanhaId: c.id, leadId: l.id, telefone: l.telefone, nome: l.nome, ordem: ordem[i + j]!, status: StatusEnvio.PENDENTE })),
        skipDuplicates: true,
      });
    }
    return c.id;
  }, { timeout: 60_000 });
  if (!id) return { ok: false, jaSaiu: true, mensagem: "Esta campanha já foi iniciada ou agendada. Veja na aba Em andamento." };

  await logDaSessao("CAMPANHAS", quando ? `Campanha agendada: "${dados.assunto}" (${unicos.length} leads). Autorização para contatar os leads confirmada pelo usuário.` : `Campanha iniciada: "${dados.assunto}" (${unicos.length} leads). Autorização para contatar os leads confirmada pelo usuário.`);
  revalidatePath("/campanhas");
  return {
    ok: true,
    id,
    mensagem: quando
      ? `Campanha agendada para ${quando.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} com ${unicos.length} leads.`
      : `Campanha iniciada com ${unicos.length} leads. O envio segue o Antibloqueio.`,
  };
}

/** Em andamento: só pausar ou cancelar (prompt seção 8). */
export async function pausarCampanha(id: string): Promise<R> {
  const x = await minhaCampanha(id);
  if (!x || (x.c.status !== StatusCampanha.EM_ANDAMENTO && x.c.status !== StatusCampanha.AGENDADA)) return { ok: false, mensagem: "Campanha não está em andamento." };
  // Só pausa se ainda está em andamento/agendada (o motor pode ter concluído no mesmo instante — Módulo 6, M1)
  const pausou = await prisma.campanha.updateMany({ where: { id, status: { in: [StatusCampanha.EM_ANDAMENTO, StatusCampanha.AGENDADA] } }, data: { pausaTrocaAte: null, trocaConfirmada: false, status: StatusCampanha.PAUSADA, motivo: "Pausada pelo usuário." } });
  if (!pausou.count) return { ok: false, mensagem: "Campanha não está em andamento." };
  revalidatePath("/campanhas");
  await logDaSessao("CAMPANHAS", `Campanha pausada: "${x.c.assunto}"`);
  return { ok: true, mensagem: "Campanha pausada." };
}

export async function retomarCampanha(id: string): Promise<R> {
  const x = await minhaCampanha(id);
  if (!x || x.c.status !== StatusCampanha.PAUSADA) return { ok: false, mensagem: "Campanha não está pausada." };
  // Agendada que ainda não começou e cuja data não chegou: volta a ser AGENDADA para a mesma data (Módulo 6, A2)
  if (x.c.agendadaPara && !x.c.iniciadaEm && x.c.agendadaPara.getTime() > Date.now()) {
    const r = await prisma.campanha.updateMany({ where: { id, status: StatusCampanha.PAUSADA }, data: { status: StatusCampanha.AGENDADA, motivo: null } });
    if (!r.count) return { ok: false, mensagem: "Campanha não está pausada." };
    revalidatePath("/campanhas");
    await logDaSessao("CAMPANHAS", `Campanha retomada (volta a aguardar o agendamento): "${x.c.assunto}"`);
    return { ok: true, mensagem: `Campanha retomada: continua agendada para ${x.c.agendadaPara.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}.` };
  }
  const nums = await numerosParaCampanha(x.u.id);
  const daCampanha = x.c.sessoes.length ? x.c.sessoes : [x.u.id];
  if (!nums.some((n) => n.conectado && daCampanha.includes(n.id))) return { ok: false, mensagem: "Conecte o seu WhatsApp antes de retomar." };
  // Pausada por "sem WhatsApp": a conta dos 30% recomeça daqui (Módulo 6, A1); senão a campanha pausaria de novo no próximo envio
  const base: { baseSemWhatsapp?: number; baseProcessados?: number } = {};
  if (x.c.motivo?.includes("não têm WhatsApp")) {
    const [sem, proc] = await Promise.all([
      prisma.envio.count({ where: { campanhaId: id, motivo: "Sem WhatsApp" } }),
      prisma.envio.count({ where: { campanhaId: id, status: { not: StatusEnvio.PENDENTE } } }),
    ]);
    base.baseSemWhatsapp = sem; base.baseProcessados = proc;
  }
  // Só retoma se ainda está pausada (o motor ou outra aba pode ter mudado o estado)
  const r = await prisma.campanha.updateMany({ where: { id, status: StatusCampanha.PAUSADA }, data: { status: StatusCampanha.EM_ANDAMENTO, motivo: null, iniciadaEm: x.c.iniciadaEm ?? new Date(), ...base } });
  if (!r.count) return { ok: false, mensagem: "Campanha não está pausada." };
  revalidatePath("/campanhas");
  await logDaSessao("CAMPANHAS", `Campanha retomada: "${x.c.assunto}"`);
  return { ok: true, mensagem: "Campanha retomada." };
}

export async function cancelarCampanha(id: string, motivo: string): Promise<R> {
  const x = await minhaCampanha(id);
  const ativos: StatusCampanha[] = [StatusCampanha.EM_ANDAMENTO, StatusCampanha.AGENDADA, StatusCampanha.PAUSADA];
  if (!x || !ativos.includes(x.c.status)) return { ok: false, mensagem: "Esta campanha não pode ser cancelada." };
  // Troca o estado e confere ao mesmo tempo (Módulo 6, M1): se o motor concluiu ou outra aba cancelou, nada muda
  const feito = await prisma.$transaction(async (tx) => {
    const troca = await tx.campanha.updateMany({ where: { id, status: { in: ativos } }, data: { status: StatusCampanha.CANCELADA, canceladaEm: new Date(), motivo: motivo.trim().slice(0, 300) || "Cancelada pelo usuário." } });
    if (!troca.count) return false;
    await tx.envio.updateMany({ where: { campanhaId: id, status: StatusEnvio.PENDENTE }, data: { status: StatusEnvio.PULADO, motivo: "Campanha cancelada" } });
    return true;
  });
  if (!feito) return { ok: false, mensagem: "Esta campanha não pode ser cancelada." };
  revalidatePath("/campanhas");
  await logDaSessao("CAMPANHAS", `Campanha cancelada: "${x.c.assunto}"`);
  return { ok: true, mensagem: "Campanha cancelada." };
}

/**
 * Reenviar os que falharam (Módulo 6, M7): só campanha CONCLUÍDA. Volta a ficar em andamento só com os envios que deram erro (FALHOU);
 * quem foi pulado (sem WhatsApp, pediu para sair, bloqueio 24h...) NÃO volta. Nunca reenvia sozinho: só por este pedido do usuário.
 */
export async function reenviarFalhas(id: string): Promise<R> {
  const x = await minhaCampanha(id);
  if (!x || x.c.status !== StatusCampanha.CONCLUIDA) return { ok: false, mensagem: "Só campanhas concluídas podem reenviar os que falharam." };
  const nums = await numerosParaCampanha(x.u.id);
  const daCampanha = x.c.sessoes.length ? x.c.sessoes : [x.u.id];
  if (!nums.some((n) => n.conectado && daCampanha.includes(n.id))) return { ok: false, mensagem: "Conecte o seu WhatsApp antes de reenviar." };
  const qtd = await prisma.$transaction(async (tx) => {
    // Troca o estado e confere ao mesmo tempo: duas abas ou dois cliques não reenviam duas vezes
    const troca = await tx.campanha.updateMany({ where: { id, usuarioId: x.u.id, status: StatusCampanha.CONCLUIDA }, data: { status: StatusCampanha.EM_ANDAMENTO, motivo: null, concluidaEm: null, fimAvisadoEm: null } });
    if (!troca.count) return 0;
    const r = await tx.envio.updateMany({ where: { campanhaId: id, status: StatusEnvio.FALHOU }, data: { status: StatusEnvio.PENDENTE, motivo: null, sessaoId: null } });
    if (!r.count) { // nada falhou: desfaz
      await tx.campanha.update({ where: { id }, data: { status: StatusCampanha.CONCLUIDA, concluidaEm: x.c.concluidaEm, fimAvisadoEm: x.c.fimAvisadoEm, motivo: x.c.motivo } });
    }
    return r.count;
  });
  if (!qtd) return { ok: false, mensagem: "Nenhum envio com erro para reenviar." };
  revalidatePath("/campanhas");
  await logDaSessao("CAMPANHAS", `Reenvio dos que falharam: "${x.c.assunto}" (${qtd} leads)`);
  return { ok: true, mensagem: `Reenviando ${qtd} lead${qtd > 1 ? "s" : ""} que falharam. A campanha voltou para Em andamento.` };
}

/** Duplicar: só concluída (não permitido quando cancelada — prompt seção 8). Vira rascunho. */
export async function duplicarCampanha(id: string): Promise<R> {
  const x = await minhaCampanha(id);
  if (!x || x.c.status !== StatusCampanha.CONCLUIDA) return { ok: false, mensagem: "Só campanhas concluídas podem ser duplicadas." };
  const c = x.c;
  const nova = await prisma.campanha.create({
    data: {
      usuarioId: c.usuarioId, empresaId: c.empresaId, assunto: `${c.assunto} (cópia)`, referencia: c.referencia, mensagem: c.mensagem, versoes: lerVersoes(c.versoes) as unknown as Prisma.InputJsonValue, variarVersoes: c.variarVersoes, variarEstrutura: c.variarEstrutura, midiasExtras: c.midiasExtras, variarMidia: c.variarMidia, links: c.links, pausaAlmoco: c.pausaAlmoco, produtoId: c.produtoId, produtoDefinido: c.produtoDefinido,
      modo: c.modo, bloqueio24h: c.bloqueio24h, descadastro: c.descadastro, textoDescadastro: c.textoDescadastro, incluirDataHora: c.incluirDataHora,
      eliminarDuplicados: c.eliminarDuplicados, randomizar: c.randomizar, selecaoTodos: c.selecaoTodos, selecaoStatus: c.selecaoStatus,
      leadsEscolhidos: c.leadsEscolhidos, pacotesEscolhidos: c.pacotesEscolhidos, incluirEmOutraCampanha: c.incluirEmOutraCampanha, arquivoId: c.arquivoId, sessoes: c.sessoes,
    },
  });
  revalidatePath("/campanhas");
  return { ok: true, mensagem: "Campanha duplicada como rascunho.", id: nova.id };
}

/**
 * Relatório de uma campanha (Módulo 6, M6): quantos foram enviados e, de quem não recebeu, o motivo (agrupado) e a lista por lead.
 * Só campanhas do próprio usuário (o Super Admin vê as suas, como em todo o módulo).
 */
export async function relatorioCampanha(id: string) {
  const x = await minhaCampanha(id);
  if (!x) return { ok: false as const, mensagem: "Campanha não encontrada." };
  const por = await prisma.envio.groupBy({ by: ["status", "motivo"], where: { campanhaId: id }, _count: { _all: true } });
  const naoEnviados = await prisma.envio.findMany({
    where: { campanhaId: id, status: { in: [StatusEnvio.FALHOU, StatusEnvio.PULADO] } },
    orderBy: { ordem: "asc" }, take: 500, select: { nome: true, telefone: true, status: true, motivo: true },
  });
  const total = por.filter((g) => g.status === StatusEnvio.FALHOU || g.status === StatusEnvio.PULADO).reduce((a, g) => a + g._count._all, 0);
  return {
    ok: true as const,
    enviados: por.filter((g) => g.status === StatusEnvio.ENVIADO).reduce((a, g) => a + g._count._all, 0),
    pendentes: por.filter((g) => g.status === StatusEnvio.PENDENTE).reduce((a, g) => a + g._count._all, 0),
    motivos: por.filter((g) => g.status === StatusEnvio.FALHOU || g.status === StatusEnvio.PULADO).map((g) => ({ falhou: g.status === StatusEnvio.FALHOU, motivo: g.motivo || "Sem motivo registrado", qtd: g._count._all })).sort((a, b) => b.qtd - a.qtd),
    lista: naoEnviados.map((e) => ({ nome: e.nome, telefone: formatarTelefone(e.telefone), falhou: e.status === StatusEnvio.FALHOU, motivo: e.motivo || "Sem motivo registrado" })),
    total,
  };
}

// ===== Anexos (decisões #67 e #68) =====

export async function enviarArquivo(form: FormData): Promise<R & { arquivo?: { id: string; nome: string; tipo: string; tamanho: number } }> {
  const u = await atorCampanhas();
  const f = form.get("arquivo");
  const r = await salvarAnexo(u.id, f instanceof File ? f : null);
  if (r.ok) revalidatePath("/arquivos");
  return r;
}

/** Exclui um arquivo que não está em campanha ativa. */
export async function excluirArquivo(id: string): Promise<R> {
  const u = await atorCampanhas();
  const a = await prisma.arquivo.findUnique({ where: { id }, include: { campanhas: { select: { status: true } } } });
  if (!a || a.usuarioId !== u.id) return { ok: false, mensagem: "Arquivo não encontrado." };
  const emUso = a.campanhas.some((c) => c.status === StatusCampanha.EM_ANDAMENTO || c.status === StatusCampanha.AGENDADA || c.status === StatusCampanha.PAUSADA);
  const usadoComoExtra = await prisma.campanha.count({ where: { midiasExtras: { has: id }, status: { in: [StatusCampanha.EM_ANDAMENTO, StatusCampanha.AGENDADA, StatusCampanha.PAUSADA] } } });
  if (emUso || usadoComoExtra) return { ok: false, mensagem: "Este arquivo está em uma campanha em andamento, agendada ou pausada." };
  // Arquivo que a IA pode enviar ao lead num produto (decisão #250): tira de lá antes de excluir
  const noProduto = await prisma.arquivoProduto.findFirst({ where: { arquivoId: id }, include: { produto: { select: { nome: true } } } });
  if (noProduto) return { ok: false, mensagem: `Este arquivo está no produto “${noProduto.produto.nome}” do Empresa | IA. Remova de lá antes de excluir.` };
  await prisma.arquivo.delete({ where: { id } });
  await apagarArquivoDoWorker(id);
  revalidatePath("/arquivos");
  return { ok: true, mensagem: "Arquivo excluído." };
}

// ===== IA (etapa 9a — decisões #70, #75 e #77) =====

/**
 * IA das mensagens (decisão #232). `modo "tudo"`: escreve a mensagem principal e 10 versões; `modo "versoes"`: escreve só 10 versões a partir
 * da principal que já existe. Cada chamada gasta 1 das 3 gerações da campanha (a geração só é cobrada se a IA responder: se falhar, devolve).
 * O contador é alterado direto no banco, sem mexer na hora de atualização do rascunho (assim não gera o aviso de "alterada em outra aba").
 * Se a campanha ainda não foi salva (`campanhaId` vazio), ESTA ação cria o rascunho com os `dados` da tela, numa chamada só, e devolve o `id`
 * (a tela adota esse id depois; criar o rascunho em outra chamada e gerar em seguida se perdia durante a troca de endereço da página).
 */
export async function gerarMensagensIA(
  campanhaId: string | null, modo: "tudo" | "versoes", referencia: string, principal: string,
  rascunho?: { dados: DadosCampanha; passo: number } | null,
): Promise<R & { principal?: string; versoes?: Versao[]; geracoes?: number; atualizadoEm?: string }> {
  const u = await atorCampanhas();
  // Ponto Campanhas desligado pelo Super Admin (decisão #149): não gasta IA
  const venda = await prisma.configVenda.findUnique({ where: { id: "config" }, select: { iaCampanhasLigada: true } });
  if (venda && !venda.iaCampanhasLigada) return { ok: false, mensagem: "A IA de campanhas está desligada pelo administrador. Escreva a mensagem manualmente." };
  const ref = String(referencia ?? "").trim().slice(0, 4000);
  const princ = String(principal ?? "").trim().slice(0, 4000);
  if (ref.length < 10) return { ok: false, mensagem: "Escreva a Mensagem de Referência (pelo menos uma frase)." };
  if (modo === "versoes" && princ.length < 5) return { ok: false, mensagem: "Escreva a mensagem principal (pelo menos 5 letras) antes de gerar as versões." };

  // Campanha ainda não salva: cria o rascunho aqui (só depois de conferir tudo acima, para não criar rascunho à toa)
  let id = campanhaId;
  let atualizadoEm: string | undefined;
  if (!id) {
    if (!rascunho) return { ok: false, mensagem: "Salve o rascunho antes de gerar com a IA." };
    const s = await autoSalvarRascunho({ ...rascunho.dados, id: null }, rascunho.passo, null);
    if (!s.ok || !s.id) return { ok: false, mensagem: s.mensagem };
    id = s.id; atualizadoEm = s.atualizadoEm;
  }
  const com = <T extends object>(r: T) => ({ ...r, id: id!, ...(atualizadoEm ? { atualizadoEm } : {}) });
  const x = await minhaCampanha(id);
  if (!x || x.c.status !== StatusCampanha.RASCUNHO) return com({ ok: false, mensagem: "Salve o rascunho antes de gerar com a IA." });
  // Reserva uma das gerações de forma atômica (duas pessoas ou dois cliques juntos não passam do limite)
  const reservou = await prisma.$executeRaw`UPDATE "Campanha" SET "geracoesIA" = "geracoesIA" + 1
    WHERE "id" = ${id} AND "usuarioId" = ${u.id} AND "status" = 'RASCUNHO'::"StatusCampanha" AND "geracoesIA" < ${MAX_GERACOES}`;
  if (!reservou) return com({ ok: false, mensagem: `Limite de ${MAX_GERACOES} gerações com a IA nesta campanha. Você ainda pode editar e adicionar versões à mão.`, geracoes: x.c.geracoesIA });
  const lerGeracoes = async () => (await prisma.campanha.findUnique({ where: { id: id! }, select: { geracoesIA: true } }))?.geracoesIA ?? MAX_GERACOES;
  try {
    // A IA parte só da Mensagem de Referência: não usa a ficha da empresa nem dados do usuário (decisão #394)
    const r = await gerarMensagens(ref, "", { empresaId: u.empresaId, usuarioId: u.id }, modo === "versoes" ? princ : undefined);
    return com({
      ok: true, mensagem: "Mensagem gerada.", principal: r.principal,
      versoes: r.versoes.map((v) => ({ texto: v.texto, estrutura: v.estrutura, origem: "ia" as const })),
      geracoes: await lerGeracoes(),
    });
  } catch (e) {
    // A IA falhou: devolve a geração reservada (o usuário não perde uma tentativa por erro)
    await prisma.$executeRaw`UPDATE "Campanha" SET "geracoesIA" = GREATEST("geracoesIA" - 1, 0) WHERE "id" = ${id}`;
    return com({ ok: false, mensagem: e instanceof ErroIA ? e.message : "Não foi possível gerar agora. Tente de novo.", geracoes: await lerGeracoes() });
  }
}


// ===== Trocar o WhatsApp da campanha =====
/** Espera de segurança enquanto o popup de troca está aberto (se esquecer aberto, a campanha segue sozinha) */
const ESPERA_POPUP_MIN = 5;
/** Depois de confirmar, o novo WhatsApp só começa a enviar depois deste tempo */
const ESPERA_NOVO_MIN = 2;

export type NumeroTroca = { id: string; rotulo: string; numero: string | null; conectado: boolean; atual: boolean; /** minutos de pausa de 30 min por uso em outra campanha (0 = livre) */ pausaMin: number };
type RTroca = { ok: boolean; mensagem: string; numeros?: NumeroTroca[]; esperaNovoMin?: number };

/** Números que o usuário pode escolher para esta campanha, com o estado de cada um */
async function numerosParaTroca(usuarioId: string, campanhaId: string, atuais: string[]): Promise<NumeroTroca[]> {
  const base = await numerosComEstado(usuarioId);
  const limite = new Date(Date.now() - 30 * 60_000);
  // A pausa de 30 min vale só para uso em OUTRA campanha (a própria campanha já usa os números atuais)
  const outros = await prisma.envio.groupBy({ by: ["sessaoId"], where: { sessaoId: { in: base.map((n) => n.id) }, status: "ENVIADO", campanhaId: { not: campanhaId }, enviadoEm: { gte: limite } }, _max: { enviadoEm: true } });
  const ativos = atuais.length ? atuais : [usuarioId];
  return base.map((n) => {
    const ult = outros.find((o) => o.sessaoId === n.id)?._max.enviadoEm;
    const pausaMin = ult ? Math.max(0, Math.ceil((ult.getTime() + 30 * 60_000 - Date.now()) / 60_000)) : 0;
    return { id: n.id, rotulo: n.rotulo, numero: n.numero, conectado: n.conectado, atual: ativos.includes(n.id), pausaMin };
  });
}

/** Histórico de números da campanha (mais novo primeiro, sem repetir número, até 30): soma os WhatsApp que saíram agora, como "troca" ou "excluido" (decisão #414). */
async function historicoComSaidas(atual: unknown, saiu: string[], tipo: "troca" | "excluido") {
  const antigos: { numero: string; em: string; tipo?: string }[] = Array.isArray(atual) ? (atual as { numero: string; em: string; tipo?: string }[]) : [];
  if (!saiu.length) return antigos;
  const sess = await prisma.whatsappSessao.findMany({ where: { id: { in: saiu } }, select: { numero: true, ultimoNumero: true } });
  const novos = sess.flatMap((s) => { const n = s.numero ?? s.ultimoNumero; return n ? [{ numero: n, em: new Date().toISOString(), tipo }] : []; });
  const repetidos = new Set(novos.map((n) => n.numero));
  return [...novos, ...antigos.filter((a) => !repetidos.has(a.numero))].slice(0, 30);
}

/** Tira UM WhatsApp da campanha na hora, mesmo em andamento (sem a espera da troca). Fica no histórico como "excluído". A campanha precisa manter ao menos 1 (decisão #415). */
export async function excluirWhatsappCampanha(id: string, sessaoId: string): Promise<R> {
  const x = await minhaCampanha(id);
  if (!x || ![StatusCampanha.EM_ANDAMENTO, StatusCampanha.PAUSADA, StatusCampanha.AGENDADA].includes(x.c.status as never)) return { ok: false, mensagem: "Não dá para mexer no WhatsApp desta campanha." };
  const atuais = x.c.sessoes.length ? x.c.sessoes : [x.u.id];
  if (!atuais.includes(sessaoId)) return { ok: false, mensagem: "Este WhatsApp não está mais na campanha." };
  if (atuais.length <= 1) return { ok: false, mensagem: "A campanha precisa de pelo menos 1 WhatsApp." };
  const restam = atuais.filter((i) => i !== sessaoId);
  const anteriores = await historicoComSaidas(x.c.numerosAnteriores, [sessaoId], "excluido");
  const r = await prisma.campanha.updateMany({ where: { id, status: x.c.status }, data: { sessoes: restam, numerosAnteriores: anteriores } });
  if (!r.count) return { ok: false, mensagem: "A campanha mudou de situação. Tente de novo." };
  revalidatePath("/campanhas");
  await logDaSessao("CAMPANHAS", `WhatsApp excluído da campanha: "${x.c.assunto}"`);
  return { ok: true, mensagem: "WhatsApp excluído da campanha." };
}

/** Passo 1: o usuário pediu para trocar. Em andamento: segura o envio (sem mudar o status) e devolve os números. Outros status: só devolve os números. */
export async function iniciarTrocaWhatsapp(id: string): Promise<RTroca> {
  const x = await minhaCampanha(id);
  if (!x || ![StatusCampanha.EM_ANDAMENTO, StatusCampanha.PAUSADA, StatusCampanha.AGENDADA].includes(x.c.status as never)) return { ok: false, mensagem: "Não dá para trocar o WhatsApp desta campanha." };
  if (x.c.status === StatusCampanha.EM_ANDAMENTO) {
    const r = await prisma.campanha.updateMany({ where: { id, status: StatusCampanha.EM_ANDAMENTO }, data: { pausaTrocaAte: new Date(Date.now() + ESPERA_POPUP_MIN * 60_000), trocaConfirmada: false } });
    if (!r.count) return { ok: false, mensagem: "A campanha mudou de situação. Tente de novo." };
  }
  return { ok: true, mensagem: "", numeros: await numerosParaTroca(x.u.id, id, x.c.sessoes) };
}

/** O usuário desistiu: tira a espera e a campanha segue normalmente com o WhatsApp de antes */
export async function desistirTrocaWhatsapp(id: string): Promise<R> {
  const x = await minhaCampanha(id);
  if (!x) return { ok: false, mensagem: "Campanha não encontrada." };
  // Só desfaz a espera do popup; uma troca já confirmada não é desfeita
  await prisma.campanha.updateMany({ where: { id, trocaConfirmada: false }, data: { pausaTrocaAte: null } });
  revalidatePath("/campanhas");
  return { ok: true, mensagem: "Tudo certo, a campanha segue com o WhatsApp de antes." };
}

/** Passo 2: confirma os números novos. Em andamento: o envio recomeça com eles depois de 2 minutos. */
export async function confirmarTrocaWhatsapp(id: string, escolhidos: string[]): Promise<RTroca> {
  const x = await minhaCampanha(id);
  if (!x || ![StatusCampanha.EM_ANDAMENTO, StatusCampanha.PAUSADA, StatusCampanha.AGENDADA].includes(x.c.status as never)) return { ok: false, mensagem: "Não dá para trocar o WhatsApp desta campanha." };
  const lista = await numerosParaTroca(x.u.id, id, x.c.sessoes);
  const ids = [...new Set(escolhidos)].slice(0, 10);
  if (!ids.length) return { ok: false, mensagem: "Escolha pelo menos um WhatsApp." };
  for (const i of ids) {
    const n = lista.find((y) => y.id === i);
    if (!n) return { ok: false, mensagem: "Um dos números escolhidos não está mais disponível." };
    // Número novo (que a campanha ainda não usava) precisa estar conectado e respeitar a pausa de 30 min entre campanhas.
    // Número que a campanha já usa pode continuar marcado mesmo desconectado (volta a enviar quando reconectar)
    if (!n.atual && !n.conectado) return { ok: false, mensagem: `${n.rotulo} está desconectado. Conecte-o no menu WhatsApp e tente de novo.` };
    if (!n.atual && n.pausaMin > 0) return { ok: false, mensagem: `${n.rotulo} foi usado em outra campanha há pouco e fica livre em ${n.pausaMin} min.` };
  }
  if (!ids.some((i) => lista.find((y) => y.id === i)?.conectado)) return { ok: false, mensagem: "Escolha pelo menos um WhatsApp conectado." };
  // Pausada porque todos os WhatsApp caíram: com um número conectado na lista, o worker retoma sozinho — também com a espera de 2 min
  const caiu = x.c.status === StatusCampanha.PAUSADA && (x.c.motivo ?? "").startsWith("Pausada automaticamente: WhatsApp desconectado");
  const comEspera = x.c.status === StatusCampanha.EM_ANDAMENTO || caiu;
  // Histórico (decisão #414): guarda o número de cada WhatsApp que saiu da campanha, com a hora da troca
  const antes = x.c.sessoes.length ? x.c.sessoes : [x.u.id];
  const anteriores = await historicoComSaidas(x.c.numerosAnteriores, antes.filter((i) => !ids.includes(i)), "troca");
  const r = await prisma.campanha.updateMany({
    where: { id, status: x.c.status },
    data: { sessoes: ids, numerosAnteriores: anteriores, ...(comEspera ? { pausaTrocaAte: new Date(Date.now() + ESPERA_NOVO_MIN * 60_000), trocaConfirmada: true } : { pausaTrocaAte: null, trocaConfirmada: false }) },
  });
  if (!r.count) return { ok: false, mensagem: "A campanha mudou de situação. Tente de novo." };
  revalidatePath("/campanhas");
  await logDaSessao("CAMPANHAS", `WhatsApp da campanha trocado: "${x.c.assunto}"`);
  return comEspera
    ? { ok: true, mensagem: `WhatsApp trocado. O novo WhatsApp inicia em ${ESPERA_NOVO_MIN} minutos.`, esperaNovoMin: ESPERA_NOVO_MIN }
    : { ok: true, mensagem: "WhatsApp da campanha trocado." };
}
