"use server";

// Empresa | IA (etapa 9b — decisões #74, #75 e #77). A leitura pesada (sites, PDFs, imagens) e a
// montagem da ficha acontecem no serviço 24/7; aqui só cadastramos e pedimos o processamento.
import { limiteIaValido } from "@/lib/limite-ia";
import { MAX_COMO_QUALIFICAR } from "@/lib/sugestao-qualificar";
import { MAX_ORIENTACOES_SUPORTE } from "@/lib/sugestao-suporte";
import { MAX_ORIENTACOES_VISITANTE } from "@/lib/sugestao-visitante";
import { exigirSuperAdmin } from "@/lib/auth/exigir";
import { revalidatePath } from "next/cache";
import { prisma, StatusMaterial, TipoMaterial, tipoAceitoPelaIA, lerUsoNome } from "@filapro/db";
import { salvarAnexo } from "@/lib/anexo-campanha";
import { atorEmpresaIA, LIMITES_MATERIAL, mesAtual } from "@/lib/empresa-ia";
import { limparNomeProduto, MIN_NOME_PRODUTO } from "@/lib/produtos-ia";
import { apagarArquivoDoWorker, chamarWorker, chamarWorkerJson, guardarArquivoNoWorker } from "@/lib/worker";

type R = { ok: boolean; mensagem: string };
const txt = (v: FormDataEntryValue | null, max: number) => String(v ?? "").trim().slice(0, max);

/** Quem pode treinar: edita a ficha e a conta está com o treinamento ligado. */
async function quemTreina() {
  const a = await atorEmpresaIA();
  if (!a.podeEditar) return { erro: "Só o administrador da conta pode alterar o Atendimento IA." } as const;
  if (!a.treinarIA) return { erro: "O treinamento da IA está desligado para esta conta. Fale com o suporte." } as const;
  return a;
}

/** Confere os limites do plano antes de aceitar um material novo (decisão #77). */
async function conferirLimites(a: Awaited<ReturnType<typeof atorEmpresaIA>>) {
  // Materiais enviados no período do plano (decisão #91): "Esquecer" não devolve a vaga; zera na renovação
  if (a.limiteMateriais != null && a.ficha.materiaisPeriodo >= a.limiteMateriais) {
    return `Limite de ${a.limiteMateriais} materiais do plano atingido neste período. Libera na renovação do plano ou com o suporte.`;
  }
  if (a.limitePaginasMes != null) {
    const usadas = a.ficha.mesRef === mesAtual() ? a.ficha.paginasMes : 0;
    if (usadas >= a.limitePaginasMes) return `Limite de ${a.limitePaginasMes} páginas por mês atingido. Libera no mês que vem ou com o suporte.`;
  }
  return null;
}

/** Conta o material novo no período do plano (decisão #91). */
async function contarMaterial(fichaId: string) {
  await prisma.fichaEmpresa.update({ where: { id: fichaId }, data: { materiaisPeriodo: { increment: 1 } } });
}

function atualizar() {
  revalidatePath("/atendimento-ia", "layout"); // telas do Atendimento IA (decisão #452)
  revalidatePath("/sdr/treinamento");
}

/** Os 5 campos da empresa. Salvar refaz a ficha. */
export async function salvarCampos(form: FormData): Promise<R> {
  const a = await atorEmpresaIA();
  if (!a.podeEditar) return { ok: false, mensagem: "Só o administrador da conta pode alterar o Atendimento IA." };
  const dados = {
    nome: txt(form.get("nome"), 120),
    endereco: txt(form.get("endereco"), 300),
    telefone: txt(form.get("telefone"), 40),
    whatsapp: txt(form.get("whatsapp"), 40),
    atividade: txt(form.get("atividade"), 2000),
    // Orientação opcional para a IA qualificar os leads (decisão #92). Decisão #452: o campo passou para a tela Recepção;
    // o formulário de Dados da empresa não o envia mais e, sem ele, o texto salvo continua como está.
    ...(form.has("comoQualificar") ? { comoQualificar: txt(form.get("comoQualificar"), MAX_COMO_QUALIFICAR) } : {}), // decisão #121 (era 2.000)
    // Uso do nome do lead pela IA (decisão #254)
    usoNomeLead: lerUsoNome(form.get("usoNomeLead")),
    // Limite de respostas da IA por conversa por dia (decisão #272): 10 a 200; fora disso volta ao padrão 30
    limiteIaDia: limiteIaValido(form.get("limiteIaDia")),
  };
  if (!dados.nome) return { ok: false, mensagem: "Informe o nome da empresa." };
  await prisma.fichaEmpresa.update({ where: { id: a.ficha.id }, data: dados });
  // A ficha só é refeita pela IA quando o treinamento está ligado
  const r = a.treinarIA ? await chamarWorker(`/ia/fichas/${a.ficha.id}/montar`) : { ok: true };
  atualizar();
  return { ok: true, mensagem: r.ok ? "Dados salvos. A ficha da IA está sendo atualizada." : "Dados salvos. A ficha será atualizada quando o serviço voltar." };
}

async function processar(materialId: string): Promise<R> {
  const r = await chamarWorker(`/ia/materiais/${materialId}/processar`);
  if (!r.ok) {
    await prisma.materialIA.update({ where: { id: materialId }, data: { status: StatusMaterial.ERRO, erro: "Serviço fora do ar. Use “Ler de novo” mais tarde." } });
    return { ok: false, mensagem: r.mensagem };
  }
  return { ok: true, mensagem: "Material recebido. A IA está lendo." };
}

/** Link ou site: a página e as do mesmo site ligadas a ela, até 20 (decisão #74). */
export async function adicionarLink(form: FormData): Promise<R> {
  const a = await quemTreina();
  if ("erro" in a) return { ok: false, mensagem: a.erro! };
  let url = txt(form.get("url"), 500);
  if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".")) throw new Error();
  } catch {
    return { ok: false, mensagem: "Endereço inválido. Exemplo: https://suaempresa.com.br" };
  }
  const prod = await meuProduto(String(form.get("produtoId") ?? ""), a.ficha.id);
  if (!prod) return { ok: false, mensagem: "Escolha o produto deste material." };
  const limite = await conferirLimites(a);
  if (limite) return { ok: false, mensagem: limite };
  const m = await prisma.materialIA.create({ data: { fichaId: a.ficha.id, produtoId: prod.id, tipo: TipoMaterial.LINK, origem: url } });
  await tocarProduto(prod.id);
  await contarMaterial(a.ficha.id);
  const r = await processar(m.id);
  atualizar();
  return r;
}

export async function adicionarTexto(form: FormData): Promise<R> {
  const a = await quemTreina();
  if ("erro" in a) return { ok: false, mensagem: a.erro! };
  const titulo = txt(form.get("titulo"), 120) || "Texto";
  const texto = String(form.get("texto") ?? "").trim();
  if (texto.length < 20) return { ok: false, mensagem: "Escreva o texto (pelo menos uma frase)." };
  if (texto.length > LIMITES_MATERIAL.textoMax) return { ok: false, mensagem: `Texto muito longo (máximo ${LIMITES_MATERIAL.textoMax.toLocaleString("pt-BR")} caracteres).` };
  const prod = await meuProduto(String(form.get("produtoId") ?? ""), a.ficha.id);
  if (!prod) return { ok: false, mensagem: "Escolha o produto deste material." };
  const limite = await conferirLimites(a);
  if (limite) return { ok: false, mensagem: limite };
  const m = await prisma.materialIA.create({ data: { fichaId: a.ficha.id, produtoId: prod.id, tipo: TipoMaterial.TEXTO, origem: titulo, conteudo: texto } });
  await tocarProduto(prod.id);
  await contarMaterial(a.ficha.id);
  const r = await processar(m.id);
  atualizar();
  return r;
}

/** Imagem JPG/PNG até 5 MB ou PDF até 20 MB / 100 páginas (decisão #74). */
export async function enviarMaterialArquivo(form: FormData): Promise<R> {
  const a = await quemTreina();
  if ("erro" in a) return { ok: false, mensagem: a.erro! };
  const f = form.get("arquivo");
  if (!(f instanceof File) || f.size === 0) return { ok: false, mensagem: "Escolha um arquivo." };
  const pdf = f.type === "application/pdf";
  const imagem = (LIMITES_MATERIAL.tiposImagem as readonly string[]).includes(f.type);
  if (!pdf && !imagem) return { ok: false, mensagem: "Tipo não aceito. Use imagem JPG/PNG ou PDF." };
  // O arquivo precisa ser do tipo da aba escolhida
  const esperado = String(form.get("esperado") ?? "");
  if (esperado === "IMAGEM" && !imagem) return { ok: false, mensagem: "Escolha uma imagem JPG ou PNG." };
  if (esperado === "PDF" && !pdf) return { ok: false, mensagem: "Escolha um arquivo PDF." };
  const maxMB = pdf ? LIMITES_MATERIAL.pdfMB : LIMITES_MATERIAL.imagemMB;
  if (f.size > maxMB * 1024 * 1024) return { ok: false, mensagem: `${pdf ? "PDF" : "Imagem"}: máximo de ${maxMB} MB.` };
  const prod = await meuProduto(String(form.get("produtoId") ?? ""), a.ficha.id);
  if (!prod) return { ok: false, mensagem: "Escolha o produto deste material." };
  const limite = await conferirLimites(a);
  if (limite) return { ok: false, mensagem: limite };
  // Guarda o tipo no nome (o serviço usa a extensão para saber se é PNG ou JPG)
  let nome = f.name.slice(0, 120) || (pdf ? "arquivo.pdf" : "imagem.jpg");
  if (imagem && !/\.(png|jpe?g)$/i.test(nome)) nome += f.type === "image/png" ? ".png" : ".jpg";
  const m = await prisma.materialIA.create({ data: { fichaId: a.ficha.id, produtoId: prod.id, tipo: pdf ? TipoMaterial.PDF : TipoMaterial.IMAGEM, origem: nome } });
  await tocarProduto(prod.id);
  const g = await guardarArquivoNoWorker(`mat-${m.id}`, await f.arrayBuffer());
  if (!g.ok) {
    await prisma.materialIA.delete({ where: { id: m.id } });
    return { ok: false, mensagem: g.mensagem };
  }
  await contarMaterial(a.ficha.id);
  const r = await processar(m.id);
  atualizar();
  return r;
}

/** Produto da conta de quem está na tela (decisão #246) */
async function meuProduto(id: string, fichaId: string) {
  const prod = await prisma.produto.findUnique({ where: { id: String(id ?? "") } });
  return prod && prod.fichaId === fichaId ? prod : null;
}
/** Marca que o produto (ou um material dele) mudou agora: é o "Alterado em" da lista */
const tocarProduto = (produtoId: string | null) => (produtoId ? prisma.produto.updateMany({ where: { id: produtoId }, data: { atualizadoEm: new Date() } }) : Promise.resolve());

async function meuMaterial(id: string) {
  const a = await atorEmpresaIA();
  const m = await prisma.materialIA.findUnique({ where: { id } });
  return m && m.fichaId === a.ficha.id ? { a, m } : null;
}

/** "Esquecer": apaga o material e refaz a ficha sem ele. */
export async function esquecerMaterial(id: string): Promise<R> {
  const x = await meuMaterial(id);
  if (!x) return { ok: false, mensagem: "Material não encontrado." };
  if (!x.a.podeEditar) return { ok: false, mensagem: "Só o administrador da conta pode alterar o Atendimento IA." };
  await prisma.materialIA.delete({ where: { id } });
  await tocarProduto(x.m.produtoId);
  if (x.m.tipo === TipoMaterial.PDF || x.m.tipo === TipoMaterial.IMAGEM) await apagarArquivoDoWorker(`mat-${id}`);
  if (x.a.treinarIA) await chamarWorker(`/ia/fichas/${x.a.ficha.id}/montar`);
  atualizar();
  return { ok: true, mensagem: "Material esquecido. A ficha está sendo refeita sem ele." };
}

/** "Ler de novo": lê o material outra vez (ex.: o site mudou — decisão #74). */
export async function lerDeNovo(id: string): Promise<R> {
  const x = await meuMaterial(id);
  if (!x) return { ok: false, mensagem: "Material não encontrado." };
  const a = await quemTreina();
  if ("erro" in a) return { ok: false, mensagem: a.erro! };
  if (x.m.status === StatusMaterial.LENDO) return { ok: false, mensagem: "Este material ainda está sendo lido." };
  if (a.limitePaginasMes != null) {
    const usadas = a.ficha.mesRef === mesAtual() ? a.ficha.paginasMes : 0;
    if (usadas >= a.limitePaginasMes) return { ok: false, mensagem: `Limite de ${a.limitePaginasMes} páginas por mês atingido. Libera no mês que vem ou com o suporte.` };
  }
  await prisma.materialIA.update({ where: { id }, data: { status: StatusMaterial.LENDO, erro: null } });
  await tocarProduto(x.m.produtoId);
  const r = await processar(id);
  atualizar();
  return r.ok ? { ok: true, mensagem: "Lendo de novo…" } : r;
}

/** Estado atual (a tela consulta enquanto houver material sendo lido ou ficha sendo montada). */
export async function estadoEmpresaIA() {
  const a = await atorEmpresaIA();
  const [ficha, lendo] = await Promise.all([
    prisma.fichaEmpresa.findUnique({ where: { id: a.ficha.id }, select: { montando: true, resumoEm: true } }),
    prisma.materialIA.count({ where: { fichaId: a.ficha.id, status: StatusMaterial.LENDO } }),
  ]);
  return { lendo, montando: !!ficha?.montando, resumoEm: ficha?.resumoEm?.toISOString() ?? null };
}

// ===== Orientações do suporte (decisão #148) — só o Super Admin =====

/** Salva as orientações que só a IA do suporte dos clientes lê. Não refaz a ficha nem gasta IA. */
export async function salvarOrientacoesSuporte(form: FormData): Promise<R> {
  const s = await exigirSuperAdmin();
  const texto = String(form.get("orientacoes") ?? "").trim().slice(0, MAX_ORIENTACOES_SUPORTE);
  await prisma.fichaEmpresa.upsert({
    where: { superAdminId: s.usuario.id },
    update: { orientacoesSuporte: texto },
    create: { superAdminId: s.usuario.id, nome: "", orientacoesSuporte: texto },
  });
  revalidatePath("/atendimento-ia", "layout");
  return { ok: true, mensagem: texto ? "Orientações do suporte salvas." : "Orientações do suporte apagadas." };
}

export type TesteSuporte = { ok: true; resposta: string; vaiParaAtendente: boolean; motivo: string } | { ok: false; mensagem: string };

/** Mostra o que a IA do suporte responderia a esta pergunta (usa o texto SALVO). Não cria conversa nem avisa ninguém. */
export async function testarSuporteIA(pergunta: string): Promise<TesteSuporte> {
  const s = await exigirSuperAdmin();
  return chamarWorkerJson<{ ok: true; resposta: string; vaiParaAtendente: boolean; motivo: string }>("/suporte/testar", { superAdminId: s.usuario.id, pergunta: String(pergunta ?? "").slice(0, 1000) });
}

// ===== Script de atendimento do Fale conosco (decisão #178) — só o Super Admin =====

/** Salva o script que só a IA do Fale conosco (chat da tela de Planos) lê. Não refaz a ficha nem gasta IA. */
export async function salvarOrientacoesVisitante(form: FormData): Promise<R> {
  const s = await exigirSuperAdmin();
  const texto = String(form.get("orientacoesVisitante") ?? "").trim().slice(0, MAX_ORIENTACOES_VISITANTE);
  const apagar = form.get("apagar") === "1";
  const atual = (await prisma.fichaEmpresa.findUnique({ where: { superAdminId: s.usuario.id }, select: { orientacoesVisitante: true } }))?.orientacoesVisitante ?? "";
  // Proteção contra perder o script por engano (decisão #181): salvar com o campo VAZIO não apaga um script que já está salvo; para apagar, use "Apagar script"
  if (!texto && !apagar && atual.trim()) {
    return { ok: false, mensagem: `O campo está vazio e há um script salvo (${atual.trim().length.toLocaleString("pt-BR")} caracteres). NADA foi alterado. Cole o script de novo e salve, ou use "Apagar script" se quer mesmo apagar.` };
  }
  // Guarda a versão anterior (decisão #182) sempre que o salvamento muda um script que já existia
  const anterior = atual.trim() && atual.trim() !== texto ? { orientacoesVisitanteAnterior: atual } : {};
  await prisma.fichaEmpresa.upsert({
    where: { superAdminId: s.usuario.id },
    update: { orientacoesVisitante: texto, ...anterior },
    create: { superAdminId: s.usuario.id, nome: "", orientacoesVisitante: texto },
  });
  revalidatePath("/atendimento-ia", "layout");
  return { ok: true, mensagem: texto ? `Script do Fale conosco salvo (${texto.length.toLocaleString("pt-BR")} caracteres).` : "Script do Fale conosco apagado. A versão anterior continua guardada para restaurar." };
}

/** Troca o script atual pela versão anterior guardada (e guarda o atual como anterior: dá para desfazer de novo). */
export async function restaurarVersaoAnteriorVisitante(): Promise<R> {
  const s = await exigirSuperAdmin();
  const f = await prisma.fichaEmpresa.findUnique({ where: { superAdminId: s.usuario.id }, select: { orientacoesVisitante: true, orientacoesVisitanteAnterior: true } });
  if (!f?.orientacoesVisitanteAnterior.trim()) return { ok: false, mensagem: "Não há versão anterior guardada." };
  await prisma.fichaEmpresa.update({ where: { superAdminId: s.usuario.id }, data: { orientacoesVisitante: f.orientacoesVisitanteAnterior, orientacoesVisitanteAnterior: f.orientacoesVisitante } });
  revalidatePath("/atendimento-ia", "layout");
  return { ok: true, mensagem: `Versão anterior restaurada (${f.orientacoesVisitanteAnterior.trim().length.toLocaleString("pt-BR")} caracteres).` };
}

export type TesteVisitante = { ok: true; resposta: string; vaiParaAtendente: boolean; temperatura: string; usando: { script: number; material: number; planos: number; promocoes: number } } | { ok: false; mensagem: string };

/** Mostra o que a IA do Fale conosco responderia a esta mensagem (usa o script SALVO). Não cria conversa nem avisa ninguém. */
export async function testarVisitanteIA(pergunta: string): Promise<TesteVisitante> {
  const s = await exigirSuperAdmin();
  return chamarWorkerJson<TesteVisitante>("/interessados/testar", { superAdminId: s.usuario.id, pergunta: String(pergunta ?? "").slice(0, 1000) });
}

// ===== Testar pergunta (decisão #244): o que a IA do Conversas IA responderia a um lead =====
export type TesteConversa =
  | { ok: true; /** Recepção e atendimento por produto (decisão #452): onde o lead do teste foi atendido */ atendimento?: { modo: "legado" | "recepcao" | "produto"; produto: string; motivo: string; perguntarEntre: string[]; nenhumProdutoServe: boolean; passouPelaRecepcao: boolean }; arquivoQueSeriaEnviado?: { nome: string; produto: string; enviaria: boolean; motivo: string } | null; resposta: string; proibidasUsadas?: string[]; estiloAtivo?: boolean; naoSei: boolean; temperatura: string; script: boolean; produtoDoLead: string; produtoDoAnuncio: string; materiais: { produto: string; origem: string; tipo: string; modo: "completo" | "trechos" | "fora"; letras: number }[]; ignorados: { origem: string; tipo: string; status: string; erro: string; produto: string }[] }
  | { ok: false; mensagem: string };

/** Mostra o que a IA responderia a esta pergunta de um lead, usando o script, a ficha e os materiais SALVOS da conta. Não cria lead nem conversa. */
export async function testarConversaIA(pergunta: string, produtoId: string | null = null, produtoAnuncioId: string | null = null): Promise<TesteConversa> {
  let a;
  try { a = await atorEmpresaIA(); } catch { return { ok: false, mensagem: "Acesso negado." }; }
  if (!a.podeEditar) return { ok: false, mensagem: "Só o administrador da conta pode testar." };
  try {
    return await chamarWorkerJson<TesteConversa>("/conversas/testar", { usuarioId: a.u.id, pergunta: String(pergunta ?? "").slice(0, 1000), produtoId: produtoId ? String(produtoId) : null, produtoAnuncioId: produtoAnuncioId ? String(produtoAnuncioId) : null });
  } catch {
    return { ok: false, mensagem: "O serviço de atendimento não respondeu agora. Tente de novo em instantes." };
  }
}

// ===== Produtos (decisão #246) =====

/** Cria um produto. O nome é único na conta (sem diferenciar maiúsculas). */
export async function criarProduto(nome: string): Promise<R & { id?: string }> {
  const a = await atorEmpresaIA();
  if (!a.podeEditar) return { ok: false, mensagem: "Só o administrador da conta pode alterar o Atendimento IA." };
  const n = limparNomeProduto(nome);
  if (n.length < MIN_NOME_PRODUTO) return { ok: false, mensagem: "Dê um nome ao produto (pelo menos 2 letras)." };
  const igual = await prisma.produto.findFirst({ where: { fichaId: a.ficha.id, nome: { equals: n, mode: "insensitive" } } });
  if (igual) return { ok: false, mensagem: "Já existe um produto com este nome." };
  const p = await prisma.produto.create({ data: { fichaId: a.ficha.id, nome: n } });
  atualizar();
  return { ok: true, mensagem: "Produto criado. Abra-o para enviar os materiais.", id: p.id };
}

export async function renomearProduto(id: string, nome: string): Promise<R> {
  const a = await atorEmpresaIA();
  if (!a.podeEditar) return { ok: false, mensagem: "Só o administrador da conta pode alterar o Atendimento IA." };
  const p = await meuProduto(id, a.ficha.id);
  if (!p) return { ok: false, mensagem: "Produto não encontrado." };
  const n = limparNomeProduto(nome);
  if (n.length < MIN_NOME_PRODUTO) return { ok: false, mensagem: "Dê um nome ao produto (pelo menos 2 letras)." };
  const igual = await prisma.produto.findFirst({ where: { fichaId: a.ficha.id, id: { not: p.id }, nome: { equals: n, mode: "insensitive" } } });
  if (igual) return { ok: false, mensagem: "Já existe um produto com este nome." };
  await prisma.produto.update({ where: { id: p.id }, data: { nome: n, atualizadoEm: new Date() } });
  atualizar();
  return { ok: true, mensagem: "Produto renomeado." };
}

/**
 * "Excluir tudo": apaga o produto e TODOS os materiais dele. Só vale com o nome do produto digitado igual (confirmação conferida aqui também).
 * As vagas de materiais do plano NÃO são devolvidas (mesma regra do "Esquecer" — decisão #91).
 */
export async function excluirProduto(id: string, nomeDigitado: string): Promise<R> {
  const a = await atorEmpresaIA();
  if (!a.podeEditar) return { ok: false, mensagem: "Só o administrador da conta pode alterar o Atendimento IA." };
  const p = await meuProduto(id, a.ficha.id);
  if (!p) return { ok: false, mensagem: "Produto não encontrado." };
  if (limparNomeProduto(nomeDigitado) !== p.nome) return { ok: false, mensagem: "Digite o nome do produto igual ao original para confirmar." };
  const materiais = await prisma.materialIA.findMany({ where: { produtoId: p.id }, select: { id: true, tipo: true } });
  await prisma.produto.delete({ where: { id: p.id } }); // apaga os materiais junto (cascata)
  for (const m of materiais) if (m.tipo === TipoMaterial.PDF || m.tipo === TipoMaterial.IMAGEM) await apagarArquivoDoWorker(`mat-${m.id}`).catch(() => undefined);
  if (a.treinarIA) await chamarWorker(`/ia/fichas/${a.ficha.id}/montar`);
  atualizar();
  return { ok: true, mensagem: `Produto “${p.nome}” excluído, com ${materiais.length === 1 ? "1 material" : `${materiais.length} materiais`}.` };
}

/** O texto que a IA recebe de um material (o texto lido inteiro; imagem: a descrição). Para conferir o que ela sabe. */
export async function textoLido(materialId: string): Promise<{ ok: boolean; mensagem: string; texto?: string }> {
  const x = await meuMaterial(materialId);
  if (!x) return { ok: false, mensagem: "Material não encontrado." };
  const texto = x.m.conteudo.trim() || x.m.resumo.trim();
  if (!texto) return { ok: false, mensagem: x.m.status === StatusMaterial.PRONTO ? "Este material não tem texto lido." : "Este material ainda não foi lido." };
  return { ok: true, mensagem: "", texto };
}

// ===== Arquivos que a IA pode enviar ao lead, por produto (decisão #250) =====
const MAX_DESCRICAO_ARQUIVO = 300;

/**
 * Coloca um arquivo no produto para a IA poder enviá-lo ao lead. Vem da lista de Arquivos do usuário (`arquivoId`) ou é enviado na hora (`arquivo`).
 * Só imagem, PDF e vídeo; a descrição (o que é e quando oferecer) é obrigatória.
 */
export async function adicionarArquivoProduto(form: FormData): Promise<R> {
  const a = await atorEmpresaIA();
  if (!a.podeEditar) return { ok: false, mensagem: "Só o administrador da conta pode alterar o Atendimento IA." };
  const p = await meuProduto(String(form.get("produtoId") ?? ""), a.ficha.id);
  if (!p) return { ok: false, mensagem: "Produto não encontrado." };
  const descricao = txt(form.get("descricao"), MAX_DESCRICAO_ARQUIVO);
  if (descricao.length < 3) return { ok: false, mensagem: "Escreva uma descrição: o que é o arquivo e quando a IA deve oferecê-lo." };
  let arquivoId = String(form.get("arquivoId") ?? "");
  const f = form.get("arquivo");
  if (f instanceof File && f.size > 0) {
    const r = await salvarAnexo(a.u.id, f);
    if (!r.ok || !r.arquivo) return { ok: false, mensagem: r.mensagem };
    arquivoId = r.arquivo.id;
  }
  if (!arquivoId) return { ok: false, mensagem: "Escolha um arquivo da lista ou envie um novo." };
  const arq = await prisma.arquivo.findUnique({ where: { id: arquivoId } });
  if (!arq || arq.usuarioId !== a.u.id) return { ok: false, mensagem: "Arquivo não encontrado." };
  if (!tipoAceitoPelaIA(arq.tipo)) return { ok: false, mensagem: "A IA só envia imagem (JPG/PNG), PDF ou vídeo (MP4). Áudio não." };
  const ja = await prisma.arquivoProduto.findUnique({ where: { produtoId_arquivoId: { produtoId: p.id, arquivoId: arq.id } } });
  if (ja) return { ok: false, mensagem: "Este arquivo já está neste produto." };
  await prisma.arquivoProduto.create({ data: { produtoId: p.id, arquivoId: arq.id, descricao } });
  await tocarProduto(p.id);
  atualizar();
  return { ok: true, mensagem: "Arquivo adicionado. A IA já pode oferecê-lo aos leads deste produto." };
}

/** Tira o arquivo do produto (o arquivo continua na lista de Arquivos). */
export async function removerArquivoProduto(id: string): Promise<R> {
  const a = await atorEmpresaIA();
  if (!a.podeEditar) return { ok: false, mensagem: "Só o administrador da conta pode alterar o Atendimento IA." };
  const ap = await prisma.arquivoProduto.findUnique({ where: { id: String(id ?? "") }, include: { produto: true } });
  if (!ap || ap.produto.fichaId !== a.ficha.id) return { ok: false, mensagem: "Arquivo não encontrado." };
  await prisma.arquivoProduto.delete({ where: { id: ap.id } });
  await tocarProduto(ap.produtoId);
  atualizar();
  return { ok: true, mensagem: "Arquivo removido do produto." };
}
