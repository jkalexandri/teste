"use server";

// IPs dos WhatsApp (decisão #320) — só o Super Admin. A senha do proxy é guardada criptografada e nunca volta para a tela.
import { revalidatePath } from "next/cache";
import { prisma, TipoIp, ModoIpPlataforma } from "@filapro/db";
import { criptografar, descriptografar } from "@filapro/ia";
import { exigirSuperAdmin } from "@/lib/auth/exigir";
import { registrarLog } from "@/lib/logs";
import { LEGADO_REAL } from "@/lib/ip-plataforma";
import { lerValor } from "@/lib/financeiro";
import { enderecoValido, lerLinhaIp, portaValida, testarProxy } from "@/lib/ips";

type R = { ok: boolean; mensagem: string; /** Só no cadastro de um IP novo: resultado do teste de conexão feito ao salvar (decisão #356) */ teste?: "OK" | "FALHA" };
const tipoDe = (v: unknown): TipoIp | null => (v === "INDIVIDUAL" || v === "EMPRESA" || v === "SDR" ? (v as TipoIp) : null);
const vagasDe = (v: unknown) => Math.min(10, Math.max(1, Math.floor(Number(v) || 2)));
/**
 * Vagas de um IP (WhatsApp por IP, pedido do dono 18/12/2026): Individual e Empresa seguem o valor do tipo, guardado em ConfigVenda
 * (o campo da tela não vale para eles); SDR continua com o valor digitado em cada IP.
 */
async function vagasDoIp(tipo: TipoIp, digitado: unknown): Promise<number> {
  if (tipo !== TipoIp.INDIVIDUAL && tipo !== TipoIp.EMPRESA) return vagasDe(digitado);
  const c = await prisma.configVenda.findUnique({ where: { id: "config" }, select: { ipsVagasIndividual: true, ipsVagasEmpresa: true } });
  return tipo === TipoIp.INDIVIDUAL ? c?.ipsVagasIndividual ?? 2 : c?.ipsVagasEmpresa ?? 2;
}
/** "12,00" → 1200 centavos; vazio = 0 */
const custoDe = (v: unknown) => { const t = String(v ?? "").trim(); if (!t) return 0; const c = lerValor(t); return Number.isFinite(c) && c >= 0 ? c : NaN; };

/** Cadastra ou edita um IP. Na edição, senha em branco mantém a que já estava. */
export async function salvarIp(form: FormData): Promise<R> {
  const s = await exigirSuperAdmin();
  const id = String(form.get("id") ?? "");
  const endereco = String(form.get("endereco") ?? "").trim();
  const porta = Math.floor(Number(form.get("porta")));
  const tipo = tipoDe(form.get("tipo"));
  const custo = custoDe(form.get("custoMensal"));
  if (!enderecoValido(endereco)) return { ok: false, mensagem: "Informe o IP ou endereço do proxy." };
  if (!portaValida(porta)) return { ok: false, mensagem: "Informe a porta do proxy (1 a 65535)." };
  if (!tipo) return { ok: false, mensagem: "Escolha o tipo do IP." };
  if (Number.isNaN(custo)) return { ok: false, mensagem: "Informe o custo mensal do IP em reais (ex.: 12,00)." };
  const usuario = String(form.get("usuario") ?? "").trim().slice(0, 200);
  const senhaNova = String(form.get("senha") ?? "");
  const dados = { endereco, porta, tipo, usuario, vagas: await vagasDoIp(tipo, form.get("vagas")), custoMensal: custo, pais: String(form.get("pais") ?? "BR").trim().slice(0, 2).toUpperCase() || "BR" };
  const repetido = await prisma.ipWhatsapp.findFirst({ where: { endereco, porta, ...(id ? { id: { not: id } } : {}) }, select: { id: true } });
  if (repetido) return { ok: false, mensagem: "Este IP e porta já estão cadastrados." };
  if (id) {
    const atual = await prisma.ipWhatsapp.findUnique({ where: { id } });
    if (!atual) return { ok: false, mensagem: "IP não encontrado." };
    await prisma.ipWhatsapp.update({ where: { id }, data: { ...dados, ...(senhaNova ? { senha: criptografar(senhaNova) } : {}), estado: "NAO_TESTADO" } });
    await registrarLog(s.usuario, "WHATSAPP", `IP editado: ${endereco}:${porta} (${tipo})`);
  } else {
    // IP novo: o servidor testa a conexão na hora de salvar (não confia no teste da tela) e guarda o resultado. Falhou? Salva mesmo assim, como "falha".
    const t = await testarProxy({ endereco, porta, usuario, senha: senhaNova });
    await prisma.ipWhatsapp.create({ data: { ...dados, senha: senhaNova ? criptografar(senhaNova) : "", estado: t.ok ? "OK" : "FALHA", erro: t.erro, testadoEm: new Date() } });
    await registrarLog(s.usuario, "WHATSAPP", `IP cadastrado: ${endereco}:${porta} (${tipo}, ${dados.vagas} vagas, custo ${(custo / 100).toFixed(2)}/mês) — teste: ${t.ok ? "ativo" : "falhou"}`);
    revalidatePath("/ips");
    return { ok: true, teste: t.ok ? "OK" : "FALHA", mensagem: t.ok ? `IP salvo e ativo (${t.ms} ms).` : `IP salvo, mas o teste falhou: ${t.erro}` };
  }
  revalidatePath("/ips");
  return { ok: true, mensagem: "IP salvo." };
}

/**
 * Testa os dados de um IP SEM salvar (decisão #356): a tela chama sozinha quando IP e porta estão preenchidos.
 * Só o Super Admin; o teste é o mesmo do botão "Testar" (abre o túnel até o WhatsApp Web pelo proxy).
 */
export async function testarDadosIp(form: FormData): Promise<R> {
  await exigirSuperAdmin();
  const endereco = String(form.get("endereco") ?? "").trim();
  const porta = Math.floor(Number(form.get("porta")));
  if (!enderecoValido(endereco) || !portaValida(porta)) return { ok: false, mensagem: "Informe o IP e a porta para testar." };
  const r = await testarProxy({ endereco, porta, usuario: String(form.get("usuario") ?? "").trim().slice(0, 200), senha: String(form.get("senha") ?? "") });
  return { ok: r.ok, mensagem: r.ok ? `Ativo e funcionando (${r.ms} ms).` : r.erro };
}

/** Cadastra vários de uma vez: uma linha por IP ("ip:porta:usuario:senha" ou "usuario:senha@ip:porta"). */
export async function colarIps(form: FormData): Promise<R> {
  const s = await exigirSuperAdmin();
  const tipo = tipoDe(form.get("tipo"));
  const custo = custoDe(form.get("custoMensal"));
  if (!tipo) return { ok: false, mensagem: "Escolha o tipo dos IPs." };
  if (Number.isNaN(custo)) return { ok: false, mensagem: "Informe o custo mensal de cada IP em reais (ex.: 12,00)." };
  const linhas = String(form.get("linhas") ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 200);
  if (!linhas.length) return { ok: false, mensagem: "Cole pelo menos uma linha." };
  const vagas = await vagasDoIp(tipo, form.get("vagas"));
  let criados = 0, repetidos = 0;
  const invalidas: number[] = [];
  for (const [i, l] of linhas.entries()) {
    const r = lerLinhaIp(l);
    if (!r) { invalidas.push(i + 1); continue; }
    if (await prisma.ipWhatsapp.findFirst({ where: { endereco: r.endereco, porta: r.porta }, select: { id: true } })) { repetidos++; continue; }
    await prisma.ipWhatsapp.create({ data: { endereco: r.endereco, porta: r.porta, usuario: r.usuario, senha: r.senha ? criptografar(r.senha) : "", tipo, vagas, custoMensal: custo } });
    criados++;
  }
  if (criados) await registrarLog(s.usuario, "WHATSAPP", `${criados} IP(s) cadastrados de uma vez (${tipo})`);
  revalidatePath("/ips");
  const extra = [repetidos ? `${repetidos} já existiam` : "", invalidas.length ? `linha(s) inválida(s): ${invalidas.slice(0, 10).join(", ")}` : ""].filter(Boolean).join("; ");
  return { ok: criados > 0, mensagem: `${criados} IP(s) cadastrado(s)${extra ? ` (${extra})` : ""}.` };
}

/** Testa a conexão do IP pelo proxy e guarda o resultado. */
export async function testarIp(id: string): Promise<R> {
  await exigirSuperAdmin();
  const ip = await prisma.ipWhatsapp.findUnique({ where: { id: String(id) } });
  if (!ip) return { ok: false, mensagem: "IP não encontrado." };
  const r = await testarProxy({ endereco: ip.endereco, porta: ip.porta, usuario: ip.usuario, senha: ip.senha ? descriptografar(ip.senha) : "" });
  await prisma.ipWhatsapp.update({ where: { id: ip.id }, data: { estado: r.ok ? "OK" : "FALHA", erro: r.erro, testadoEm: new Date() } });
  revalidatePath("/ips");
  return { ok: r.ok, mensagem: r.ok ? `Conexão ok (${r.ms} ms).` : r.erro };
}

export async function alternarIp(id: string): Promise<R> {
  const s = await exigirSuperAdmin();
  const ip = await prisma.ipWhatsapp.findUnique({ where: { id: String(id) } });
  if (!ip) return { ok: false, mensagem: "IP não encontrado." };
  await prisma.ipWhatsapp.update({ where: { id: ip.id }, data: { ativo: !ip.ativo } });
  await registrarLog(s.usuario, "WHATSAPP", `IP ${ip.endereco}:${ip.porta} ${ip.ativo ? "desativado" : "ativado"}`);
  revalidatePath("/ips");
  return { ok: true, mensagem: ip.ativo ? "IP desativado (não gera mais despesa nem recebe números)." : "IP ativado." };
}

export async function removerIp(id: string): Promise<R> {
  const s = await exigirSuperAdmin();
  const ip = await prisma.ipWhatsapp.findUnique({ where: { id: String(id) } });
  if (!ip) return { ok: false, mensagem: "IP não encontrado." };
  if (await prisma.whatsappSessao.count({ where: { ipId: ip.id } })) return { ok: false, mensagem: "Há números usando este IP. Só dá para remover depois que eles saírem dele." };
  await prisma.ipWhatsapp.delete({ where: { id: ip.id } });
  await registrarLog(s.usuario, "WHATSAPP", `IP removido: ${ip.endereco}:${ip.porta}`);
  revalidatePath("/ips");
  return { ok: true, mensagem: "IP removido." };
}

/** Configurações dos IPs: aviso de vagas, espera da queda e intervalo entre migrações. */
export async function salvarConfigIps(form: FormData): Promise<R> {
  await exigirSuperAdmin();
  const n = (k: string, min: number, max: number, pad: number) => Math.min(max, Math.max(min, Math.floor(Number(form.get(k))) || pad));
  const dados = { ipsAvisarVagas: n("ipsAvisarVagas", 0, 50, 2), ipsEsperaQuedaMin: n("ipsEsperaQuedaMin", 1, 120, 5), ipsIntervaloMigracaoMin: n("ipsIntervaloMigracaoMin", 1, 120, 3) };
  await prisma.configVenda.upsert({ where: { id: "config" }, update: dados, create: { id: "config", ...dados } });
  revalidatePath("/ips");
  return { ok: true, mensagem: "Configurações dos IPs salvas." };
}

/**
 * WhatsApp por IP (pedido do dono, 18/12/2026): quantos números cabem em cada IP Individual ou de Empresa (1 a 10).
 * Vale na hora para todos os IPs do tipo. Se diminuir, quem já está conectado continua no IP até desconectar: o serviço 24/7
 * só deixa de pôr números novos no IP enquanto ele estiver cheio (não tira ninguém). SDR fica de fora (vagas de cada IP).
 */
export async function salvarVagasPorTipo(form: FormData): Promise<R> {
  const s = await exigirSuperAdmin();
  const tipo = form.get("tipo") === "INDIVIDUAL" ? TipoIp.INDIVIDUAL : form.get("tipo") === "EMPRESA" ? TipoIp.EMPRESA : null;
  if (!tipo) return { ok: false, mensagem: "Escolha Individual ou Empresa." };
  const n = Math.floor(Number(form.get("vagas")));
  if (!Number.isInteger(n) || n < 1 || n > 10) return { ok: false, mensagem: "Informe de 1 a 10 números por IP." };
  const campo = tipo === TipoIp.INDIVIDUAL ? "ipsVagasIndividual" : "ipsVagasEmpresa";
  const nome = tipo === TipoIp.INDIVIDUAL ? "Individual" : "Empresa";
  const atual = await prisma.configVenda.findUnique({ where: { id: "config" }, select: { ipsVagasIndividual: true, ipsVagasEmpresa: true } });
  const antes = atual?.[campo] ?? 2;
  // Valor do tipo e as vagas de todos os IPs do tipo mudam juntos (ou nada muda)
  const [, ips] = await prisma.$transaction([
    prisma.configVenda.upsert({ where: { id: "config" }, update: { [campo]: n }, create: { id: "config", [campo]: n } }),
    prisma.ipWhatsapp.updateMany({ where: { tipo }, data: { vagas: n } }),
  ]);
  await registrarLog(s.usuario, "WHATSAPP", `WhatsApp por IP (${nome}): ${antes} → ${n} números por IP (${ips.count} IP(s) atualizados)`);
  revalidatePath("/ips");
  return { ok: true, mensagem: `${nome}: ${n} ${n === 1 ? "número" : "números"} por IP, em ${ips.count} ${ips.count === 1 ? "IP" : "IPs"}.` };
}

/** Coloca na fila da migração gradual os números que ainda usam o IP da VPS (o serviço passa 1 por vez, no intervalo configurado). */
export async function migrarAosPoucos(): Promise<R> {
  const s = await exigirSuperAdmin();
  if (!(await prisma.ipWhatsapp.count({ where: { ativo: true } }))) return { ok: false, mensagem: "Cadastre e ative ao menos um IP antes de migrar." };
  const r = await prisma.whatsappSessao.updateMany({ where: LEGADO_REAL, data: { migrarIp: true } });
  await registrarLog(s.usuario, "WHATSAPP", `Migração aos poucos para os IPs iniciada: ${r.count} número(s) na fila`);
  revalidatePath("/ips");
  return { ok: true, mensagem: r.count ? `${r.count} número(s) na fila: passam para os IPs um de cada vez.` : "Nenhum número para migrar." };
}

// ===== IP da Plataforma (decisão #368): um proxy só, fora da distribuição por vagas =====
const NOME_FASE: Record<ModoIpPlataforma, string> = { DESLIGADO: "Desligado (todos na VPS)", PLATAFORMA: "Ligado", USUARIOS: "Ligado, todos os usuários no IP da Plataforma" };

/** Cadastra ou edita o IP da Plataforma (só existe um). Salva testando; senha em branco, na edição, mantém a que já estava. */
export async function salvarIpPlataforma(form: FormData): Promise<R> {
  const s = await exigirSuperAdmin();
  const endereco = String(form.get("endereco") ?? "").trim();
  const porta = Math.floor(Number(form.get("porta")));
  const custo = custoDe(form.get("custoMensal"));
  if (!enderecoValido(endereco)) return { ok: false, mensagem: "Informe o IP ou endereço do proxy." };
  if (!portaValida(porta)) return { ok: false, mensagem: "Informe a porta do proxy (1 a 65535)." };
  if (Number.isNaN(custo)) return { ok: false, mensagem: "Informe o custo mensal do IP em reais (ex.: 12,00)." };
  const usuario = String(form.get("usuario") ?? "").trim().slice(0, 200);
  const senhaNova = String(form.get("senha") ?? "");
  const atual = await prisma.ipWhatsapp.findFirst({ where: { tipo: TipoIp.PLATAFORMA } });
  const repetido = await prisma.ipWhatsapp.findFirst({ where: { endereco, porta, ...(atual ? { id: { not: atual.id } } : {}) }, select: { id: true } });
  if (repetido) return { ok: false, mensagem: "Este IP e porta já estão cadastrados em outro IP." };
  const senhaClara = senhaNova || (atual?.senha ? descriptografar(atual.senha) : "");
  const t = await testarProxy({ endereco, porta, usuario, senha: senhaClara });
  const dados = { endereco, porta, usuario, tipo: TipoIp.PLATAFORMA, vagas: 1, custoMensal: custo, pais: String(form.get("pais") ?? "BR").trim().slice(0, 2).toUpperCase() || "BR", estado: t.ok ? ("OK" as const) : ("FALHA" as const), erro: t.erro, testadoEm: new Date(), quedaEm: null, quedaConfirmadaEm: null };
  if (atual) await prisma.ipWhatsapp.update({ where: { id: atual.id }, data: { ...dados, ...(senhaNova ? { senha: criptografar(senhaNova) } : {}) } });
  else await prisma.ipWhatsapp.create({ data: { ...dados, senha: senhaNova ? criptografar(senhaNova) : "" } });
  await registrarLog(s.usuario, "WHATSAPP", `IP da Plataforma ${atual ? "editado" : "cadastrado"}: ${endereco}:${porta} — teste: ${t.ok ? "ativo" : "falhou"}`);
  revalidatePath("/ips"); revalidatePath("/dashboard");
  return { ok: true, teste: t.ok ? "OK" : "FALHA", mensagem: t.ok ? `IP da Plataforma salvo e ativo (${t.ms} ms).` : `IP da Plataforma salvo, mas o teste falhou: ${t.erro}` };
}

/** Remove o IP da Plataforma. Só com a fase Desligado (senão alguém ficaria sem conexão). */
export async function removerIpPlataforma(): Promise<R> {
  const s = await exigirSuperAdmin();
  const cfg = await prisma.configVenda.findUnique({ where: { id: "config" }, select: { ipPlataformaModo: true } });
  if ((cfg?.ipPlataformaModo ?? "DESLIGADO") !== "DESLIGADO") return { ok: false, mensagem: "Coloque a chave em Desligado antes de remover o IP da Plataforma." };
  const ip = await prisma.ipWhatsapp.findFirst({ where: { tipo: TipoIp.PLATAFORMA } });
  if (!ip) return { ok: false, mensagem: "Não há IP da Plataforma cadastrado." };
  await prisma.ipWhatsapp.delete({ where: { id: ip.id } });
  await registrarLog(s.usuario, "WHATSAPP", `IP da Plataforma removido: ${ip.endereco}:${ip.porta}`);
  revalidatePath("/ips"); revalidatePath("/dashboard");
  return { ok: true, mensagem: "IP da Plataforma removido." };
}

/**
 * Interruptor do IP da Plataforma (#412): Ligado (verde), Ligado com todos os usuários no IP da Plataforma (amarelo) ou Desligado (vermelho).
 * Verde e amarelo exigem o IP cadastrado, ativo e com teste OK feito AGORA (não confia no teste antigo).
 * A tela só grava a fase: o serviço 24/7 aplica (reconecta a Plataforma e troca os números dos clientes aos poucos).
 */
export async function definirFaseIpPlataforma(fase: string): Promise<R> {
  const s = await exigirSuperAdmin();
  if (fase !== "DESLIGADO" && fase !== "PLATAFORMA" && fase !== "USUARIOS") return { ok: false, mensagem: "Fase inválida." };
  const modo = fase as ModoIpPlataforma;
  if (modo !== "DESLIGADO") {
    const ip = await prisma.ipWhatsapp.findFirst({ where: { tipo: TipoIp.PLATAFORMA } });
    if (!ip) return { ok: false, mensagem: "Cadastre o IP da Plataforma em IPs antes de ligar." };
    if (!ip.ativo) return { ok: false, mensagem: "O IP da Plataforma está desativado." };
    const t = await testarProxy({ endereco: ip.endereco, porta: ip.porta, usuario: ip.usuario, senha: ip.senha ? descriptografar(ip.senha) : "" });
    await prisma.ipWhatsapp.update({ where: { id: ip.id }, data: { estado: t.ok ? "OK" : "FALHA", erro: t.erro, testadoEm: new Date() } });
    if (!t.ok) { revalidatePath("/dashboard"); return { ok: false, mensagem: `O teste do IP da Plataforma falhou: ${t.erro} A fase não foi alterada.` }; }
  }
  const antes = (await prisma.configVenda.findUnique({ where: { id: "config" }, select: { ipPlataformaModo: true } }))?.ipPlataformaModo ?? "DESLIGADO";
  if (antes === modo) return { ok: true, mensagem: `A fase já é ${NOME_FASE[modo]}.` };
  await prisma.configVenda.upsert({ where: { id: "config" }, update: { ipPlataformaModo: modo }, create: { id: "config", ipPlataformaModo: modo } });
  await registrarLog(s.usuario, "WHATSAPP", `IP da Plataforma: fase ${NOME_FASE[antes]} → ${NOME_FASE[modo]}`);
  revalidatePath("/ips"); revalidatePath("/dashboard");
  const minutos = (await prisma.configVenda.findUnique({ where: { id: "config" }, select: { ipsIntervaloMigracaoMin: true } }))?.ipsIntervaloMigracaoMin ?? 3;
  const efeito = ` Os números trocam de IP aos poucos (1 a cada ${minutos} min).`;
  return { ok: true, mensagem: `${NOME_FASE[modo]}.${efeito}` };
}
