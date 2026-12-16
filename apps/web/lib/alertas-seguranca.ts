// Alertas de segurança no WhatsApp de avisos e no celular do Super Admin (decisão #105, item 9):
// - conta do Super Admin bloqueada por senha errada;
// - 3 ou mais bloqueios por senha errada na plataforma em 1 hora;
// - entrada do Super Admin por um endereço de internet novo.
import "server-only";
import { headers } from "next/headers";
import { prisma, Cargo } from "@filapro/db";
import { enviarPelaPlataforma } from "@/lib/avisos-whatsapp";
import { chamarWorker } from "@/lib/worker";
import { ipReal } from "@/lib/ip";
import { canaisDoSuperAdmin } from "@filapro/db/src/avisos-tipos";

export const BLOQUEIOS_ALERTA = 3;
let ultimoAlertaBloqueios = 0;

/** Avisa os Super Admins no WhatsApp de avisos e no celular. "url" = tela aberta ao tocar na notificação.
 *  Também usado pelos avisos do Asaas (decisão #117) e do PIX parado.
 *  tipoId = tipo do painel de Avisos (decisão #439): "seguranca" (padrão), "asaas" ou "pedido".
 *  O WhatsApp de avisos da plataforma só sai se o aviso está ligado no WhatsApp; o celular, só para os Super Admins
 *  que deixaram esse aviso ligado no celular. */
export async function avisarSuperAdmins(texto: string, url = "/logs", tipoId: "seguranca" | "asaas" | "pedido" = "seguranca") {
  const canais = await canaisDoSuperAdmin(tipoId);
  const cfg = await prisma.configVenda.findUnique({ where: { id: "config" } });
  if (canais.whatsapp && cfg?.numeroAvisos) await enviarPelaPlataforma(cfg.numeroAvisos, texto, { prioridade: "alta" }).catch(() => undefined);
  // "tipo" faz o serviço enviar sem olhar a chave geral antiga do celular (o canal já foi decidido aqui)
  for (const id of canais.celularIds) await chamarWorker(`/push/${id}/enviar`, { texto, url, tipo: tipoId }).catch(() => undefined);
  console.warn(`[alerta de segurança] ${texto}`);
}

async function ipAtual() {
  const h = await headers();
  return ipReal(h.get("x-forwarded-for"), h.get("x-real-ip")); // decisão #163: última entrada do cabeçalho
}

/** Uma conta foi bloqueada por senha errada (chamar logo depois de gravar o log do bloqueio). */
export async function alertarBloqueio(u: { nome: string; email: string; cargo?: Cargo | null }) {
  const ip = (await ipAtual()) ?? "desconhecido";
  if (u.cargo === Cargo.SUPERADMIN) {
    await avisarSuperAdmins(`🔐 Alerta de segurança: a conta do Super Admin ${u.email} foi bloqueada por 5 senhas erradas (endereço ${ip}). Se não foi você, troque a senha e ative a verificação em duas etapas.`);
    return;
  }
  const n = await prisma.log.count({ where: { tipo: "SENHA", texto: { contains: "bloqueado por" }, criadoEm: { gte: new Date(Date.now() - 3600_000) } } });
  if (n >= BLOQUEIOS_ALERTA && Date.now() - ultimoAlertaBloqueios > 3600_000) {
    ultimoAlertaBloqueios = Date.now();
    await avisarSuperAdmins(`🔐 Alerta de segurança: ${n} contas bloqueadas por senha errada na última hora (a última: ${u.email}, endereço ${ip}). Veja em Logs.`);
  }
}

/** Entrada do Super Admin: avisa se o endereço de internet nunca foi usado por ele (chamar depois de gravar o log da entrada). */
export async function alertarEntradaSuperAdmin(usuarioId: string, cargo: Cargo) {
  if (cargo !== Cargo.SUPERADMIN) return;
  const ip = await ipAtual();
  if (!ip) return;
  const antes = await prisma.log.count({ where: { usuarioId, tipo: "ENTRADA" } });
  if (antes <= 1) return; // primeira entrada: ainda não há endereço conhecido
  const mesmoIp = await prisma.log.count({ where: { usuarioId, tipo: "ENTRADA", ip } });
  if (mesmoIp > 1) return;
  const u = await prisma.usuario.findUnique({ where: { id: usuarioId }, select: { email: true } });
  await avisarSuperAdmins(`🔐 Alerta de segurança: entrada do Super Admin ${u?.email ?? ""} por um endereço de internet novo (${ip}). Se não foi você, troque a senha agora.`);
}
