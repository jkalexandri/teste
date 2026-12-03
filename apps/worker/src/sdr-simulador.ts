// Simulador do SDR (decisão #260): roda uma rodada do motor com o script salvo, SEM WhatsApp e SEM gravar conversa.
// A tela guarda a conversa no navegador e manda o histórico a cada rodada. Só o dono da conta (Admin da Empresa ou Usuário Individual).
import { prisma, Cargo, Modulo } from "@filapro/db";
import { ErroIA } from "@filapro/ia/src/tipos.ts";
import { ESTADO_SDR_INICIAL, responderSdr, type EstadoSdr, type LeadSdr, type MensagemSdr, type OpcaoSdr } from "@filapro/ia/src/sdr.ts";

export type PedidoSimulacao = {
  usuarioId: string; scriptId: string; lead: LeadSdr; opcoes: OpcaoSdr[]; nomeAtendente?: string;
  estado?: EstadoSdr; mensagens?: MensagemSdr[]; diaAtual?: number;
};

const usos = new Map<string, number[]>();
const MAX_POR_HORA = 60;

const texto = (v: unknown, max: number) => String(v ?? "").slice(0, max);

export async function simularSdr(p: PedidoSimulacao) {
  const agora = Date.now();
  const recentes = (usos.get(p.usuarioId) ?? []).filter((t) => agora - t < 3_600_000);
  if (recentes.length >= MAX_POR_HORA) return { ok: false as const, mensagem: `Limite de ${MAX_POR_HORA} respostas de teste por hora. Tente de novo em ${Math.ceil((3_600_000 - (agora - recentes[0]!)) / 60_000)} min.` };

  const u = await prisma.usuario.findUnique({ where: { id: p.usuarioId }, include: { empresa: true } });
  if (!u?.empresa) return { ok: false as const, mensagem: "Usuário não encontrado." };
  const dono = (u.empresa.modulo === Modulo.INDIVIDUAL && u.cargo === Cargo.USUARIO) || (u.empresa.modulo === Modulo.EMPRESARIAL && u.cargo === Cargo.ADMIN_EMPRESA);
  if (!dono) return { ok: false as const, mensagem: "Só o dono da conta usa o simulador." };
  const script = await prisma.sdrScript.findFirst({ where: { id: p.scriptId, empresaId: u.empresaId! } });
  if (!script) return { ok: false as const, mensagem: "Script não encontrado." };

  // Limpa o que veio da tela (tamanhos máximos) antes de mandar para a IA
  const lead: LeadSdr = { nome: texto(p.lead?.nome, 80).trim() || "Cliente", produtoOrigem: texto(p.lead?.produtoOrigem, 120), dataEntrada: texto(p.lead?.dataEntrada, 30), motivoNaoFechamento: texto(p.lead?.motivoNaoFechamento, 120) };
  const opcoes: OpcaoSdr[] = (Array.isArray(p.opcoes) ? p.opcoes : []).slice(0, 5).map((o) => ({
    nomeEmpreendimento: texto(o?.nomeEmpreendimento, 120), valor: texto(o?.valor, 60), regiao: texto(o?.regiao, 120), metragem: texto(o?.metragem, 60),
    tipologia: texto(o?.tipologia, 60), finalidade: texto(o?.finalidade, 40), diferencial: texto(o?.diferencial, 200), link: texto(o?.link, 300),
  })).filter((o) => o.nomeEmpreendimento.trim());
  const mensagens: MensagemSdr[] = (Array.isArray(p.mensagens) ? p.mensagens : []).slice(-60).map((m) => ({ autor: m?.autor === "IA" ? "IA" : "CLIENTE", texto: texto(m?.texto, 1500), dia: Math.max(0, Math.min(30, Math.floor(Number(m?.dia) || 0))) }));
  const e = p.estado ?? ESTADO_SDR_INICIAL;
  const estado: EstadoSdr = { passoAtual: Math.max(0, Math.floor(Number(e.passoAtual) || 0)), totalPassos: Math.max(0, Math.floor(Number(e.totalPassos) || 0)), opcaoAtual: Math.max(0, Math.floor(Number(e.opcaoAtual) || 0)), ultimaPergunta: texto(e.ultimaPergunta, 500), ultimaRespostaCliente: texto(e.ultimaRespostaCliente, 1500), status: e.status ?? "EM_CONVERSA" };
  const ultimoCliente = [...mensagens].reverse().find((m) => m.autor === "CLIENTE");
  if (ultimoCliente) estado.ultimaRespostaCliente = ultimoCliente.texto;

  usos.set(p.usuarioId, [...recentes, agora]);
  try {
    const r = await responderSdr(
      { script: script.conteudoScript, lead, opcoes, nomeAtendente: texto(p.nomeAtendente, 60), estado, mensagens, diaAtual: Math.max(0, Math.min(30, Math.floor(Number(p.diaAtual) || 0))) },
      { empresaId: u.empresaId, usuarioId: u.id },
    );
    return { ok: true as const, resposta: r.resposta, estado: r.estado, avisos: r.avisos };
  } catch (err) {
    return { ok: false as const, mensagem: err instanceof ErroIA ? err.message : "A IA não respondeu agora. Tente de novo." };
  }
}
