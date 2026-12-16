"use server";

// Avisos do usuário (etapa 10b — decisões #81 e #94): número que recebe e liga/desliga de cada tipo.
import { revalidatePath } from "next/cache";
import { prisma, Cargo, type Prisma } from "@filapro/db";
import { TIPOS_AVISO } from "@filapro/db/src/avisos-tipos";
import { obterSessao } from "@/lib/auth/session";
import { motivoSemAcesso } from "@/lib/auth/acesso";
import { enviarPelaPlataforma } from "@/lib/avisos-whatsapp";
import { chamarWorker } from "@/lib/worker";

type R = { ok: boolean; mensagem: string };

async function ator() {
  const s = await obterSessao();
  if (!s || s.precisaTrocar || motivoSemAcesso(s)) throw new Error("Acesso negado.");
  return s.usuario;
}

/** Só dígitos, com 55 quando for número do Brasil sem o código do país; "" se inválido. */
function numeroValido(bruto: string) {
  const d = bruto.replace(/\D/g, "");
  const n = d.length === 10 || d.length === 11 ? "55" + d : d;
  return /^\d{12,15}$/.test(n) ? n : "";
}

/** Horário "HH:MM" válido; senão o padrão. */
function hora(v: FormDataEntryValue | null, padrao: string) {
  const t = String(v ?? "");
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? t : padrao;
}

export async function salvarAvisos(form: FormData): Promise<R> {
  const u = await ator();
  const bruto = String(form.get("numeroAvisos") ?? "").trim();
  const numero = bruto ? numeroValido(bruto) : "";
  if (bruto && !numero) return { ok: false, mensagem: "Número inválido. Use DDD + número, ex.: (11) 98765-4321." };
  // Painel de Avisos (decisão #439): WhatsApp e Celular de cada aviso que a pessoa controla.
  // O Super Admin controla todos para ele mesmo; o usuário, só os do tipo "usuario" (os fixos vêm travados e não são lidos).
  const ehSuper = u.cargo === Cargo.SUPERADMIN;
  const canais: Record<string, { w: boolean; c: boolean }> = {};
  for (const t of TIPOS_AVISO) {
    if (!ehSuper && t.controle !== "usuario") continue;
    canais[t.id] = { w: form.get(`w:${t.id}`) === "on", c: form.get(`c:${t.id}`) === "on" };
  }
  // Campos antigos acompanham (ligado se algum canal estiver ligado), para o que ainda lê o liga/desliga único
  const antigos: Record<string, boolean> = {};
  for (const t of TIPOS_AVISO) if (t.antigo && canais[t.id]) antigos[t.antigo] = canais[t.id]!.w || canais[t.id]!.c;
  if (ehSuper) {
    // Avisos fixos dos usuários: o Super Admin escolhe para todos
    const fixos: Record<string, { w: boolean; c: boolean }> = {};
    for (const t of TIPOS_AVISO) if (t.controle === "fixo") fixos[t.id] = { w: form.get(`fw:${t.id}`) === "on", c: form.get(`fc:${t.id}`) === "on" };
    await prisma.configVenda.upsert({ where: { id: "config" }, update: { avisosFixos: fixos as Prisma.InputJsonValue }, create: { id: "config", avisosFixos: fixos as Prisma.InputJsonValue } });
  }
  await prisma.usuario.update({
    where: { id: u.id },
    data: {
      numeroAvisos: numero || null,
      ...antigos,
      avisoCanais: canais as Prisma.InputJsonValue,
      // A chave geral antiga "Receber também no celular" saiu da tela e não é mais mexida aqui: os avisos do painel
      // usam a escolha salva por aviso, e ela só vale para quem não salvou e para o aviso da roleta (fora do painel).
      silencioAtivo: form.get("silencioAtivo") === "on",
      silencioDe: hora(form.get("silencioDe"), "22:00"),
      silencioAte: hora(form.get("silencioAte"), "07:00"),
    },
  });
  revalidatePath("/avisos");
  return { ok: true, mensagem: "Avisos salvos." };
}

/** Manda um aviso de teste pelo número da plataforma. */
export async function testarAviso(): Promise<R> {
  const u = await ator();
  // Notificação no celular (se houver aparelho ativado — decisão #99)
  const push = u.avisoCelular ? await chamarWorker(`/push/${u.id}/teste`) : { ok: false, mensagem: "" };
  const numero = numeroValido(u.numeroAvisos || u.whatsapp || "");
  if (!numero) return push.ok ? { ok: true, mensagem: push.mensagem } : { ok: false, mensagem: "Cadastre o número que recebe os avisos e salve antes de testar." };
  const r = await enviarPelaPlataforma(numero, "✅ FilaPro Leads: este é um aviso de teste. Os avisos dos seus leads chegam neste número.", { aguardar: true });
  const extra = push.ok ? ` ${push.mensagem}` : "";
  return r.ok ? { ok: true, mensagem: `Aviso de teste enviado. Confira o seu WhatsApp.${extra}` } : { ok: push.ok, mensagem: `Não foi possível enviar pelo WhatsApp: ${r.mensagem}.${extra}` };
}
