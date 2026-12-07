// Endereço secreto de leads de anúncios (etapa 10b — decisões #82, #84, #90 e #94). Público, protegido pelo token na URL.
// O lead é gravado e o serviço 24/7 cria/encontra o lead e a IA começa o atendimento.
import { NextResponse } from "next/server";
import { prisma, Cargo, StatusAnuncio, type Prisma } from "@filapro/db";
import { lerFormulario } from "@/lib/anuncios";
import { chamarWorker } from "@/lib/worker";
import { dentroDoLimite, limitarPorIp } from "@/lib/limite-acesso";

export const dynamic = "force-dynamic";
const MAX_CORPO = 100 * 1024;
/** Janela em que o mesmo telefone conta como repetido (Módulo 5, A1) */
const JANELA_REPETIDO_MS = 10 * 60_000;

async function lerCorpo(req: Request): Promise<Record<string, unknown> | null> {
  const bruto = await req.text();
  if (!bruto || bruto.length > MAX_CORPO) return null;
  const tipo = req.headers.get("content-type") ?? "";
  try {
    if (tipo.includes("application/x-www-form-urlencoded")) return Object.fromEntries(new URLSearchParams(bruto));
    const j = JSON.parse(bruto) as unknown;
    return j && typeof j === "object" && !Array.isArray(j) ? (j as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // Limites (decisão #105): 120 por minuto por endereço de internet e 60 por minuto por endereço de anúncios
  const limite = await limitarPorIp("anuncios", 120, 60_000, "mensagem");
  if (limite) return limite;
  if (!dentroDoLimite(`anuncio-token:${token}`, 60, 60_000)) return NextResponse.json({ ok: false, mensagem: "Muitos leads seguidos. Aguarde um minuto." }, { status: 429 });
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(token)) return NextResponse.json({ ok: false, mensagem: "Endereço inválido." }, { status: 404 });
  const u = await prisma.usuario.findUnique({ where: { tokenAnuncios: token }, include: { empresa: true } });
  if (!u || u.status !== "ATIVO") return NextResponse.json({ ok: false, mensagem: "Endereço inválido." }, { status: 404 });
  const corpo = await lerCorpo(req);
  if (!corpo) return NextResponse.json({ ok: false, mensagem: "Envie os dados do lead em JSON." }, { status: 400 });

  const f = lerFormulario(corpo);
  // Recurso pago: só nos planos/contas com "Leads de anúncios" (o Super Admin não depende de plano — #94)
  // Roleta (decisão #198): o endereço do Admin da Empresa (plano Business com Redes Sociais) recebe os leads da empresa; eles esperam a roleta
  const viaRoleta = u.cargo === Cargo.ADMIN_EMPRESA && !!u.empresa?.redesSociais && u.empresa.ativa && u.empresa.expiraEm > new Date();
  const temRecurso = viaRoleta || u.cargo === Cargo.SUPERADMIN || (u.cargo === Cargo.USUARIO && !!u.empresa?.leadsAnuncios && u.empresa.ativa && u.empresa.expiraEm > new Date());
  const status = !temRecurso ? StatusAnuncio.SEM_RECURSO : !f.telefone ? StatusAnuncio.SEM_TELEFONE : viaRoleta ? StatusAnuncio.AGUARDANDO_ROLETA : StatusAnuncio.RECEBIDO;
  const a = await prisma.leadAnuncio.create({
    data: {
      usuarioId: u.id, origem: f.origem, nome: f.nome, telefone: f.telefone || f.telefoneBruto.slice(0, 40), email: f.email, assunto: f.assunto, produto: f.produto, status,
      dados: corpo as Prisma.InputJsonValue,
      erro: status === StatusAnuncio.SEM_RECURSO ? "Leads de anúncios não está incluído no plano." : status === StatusAnuncio.SEM_TELEFONE ? "Formulário sem telefone válido." : null,
    },
  });
  // Mesmo telefone em menos de 10 minutos (nova tentativa do Make/Zapier/Meta, formulário enviado duas vezes): só o PRIMEIRO segue. Os outros ficam
  // guardados como "Repetido", sem novo aviso e sem nova abertura da IA (Módulo 5, A1). Quem decide é o registro mais antigo, então duas chamadas
  // simultâneas chegam à mesma conclusão.
  if (status === StatusAnuncio.RECEBIDO || status === StatusAnuncio.AGUARDANDO_ROLETA) {
    const primeiro = await prisma.leadAnuncio.findFirst({
      where: { usuarioId: u.id, telefone: f.telefone, recebidoEm: { gte: new Date(Date.now() - JANELA_REPETIDO_MS) }, status: { notIn: [StatusAnuncio.REPETIDO, StatusAnuncio.SEM_RECURSO, StatusAnuncio.SEM_TELEFONE] } },
      orderBy: [{ recebidoEm: "asc" }, { id: "asc" }], select: { id: true },
    });
    if (primeiro && primeiro.id !== a.id) {
      await prisma.leadAnuncio.update({ where: { id: a.id }, data: { status: StatusAnuncio.REPETIDO, erro: "Mesmo telefone recebido há menos de 10 minutos: não foi atendido de novo." } });
      return NextResponse.json({ ok: true, mensagem: "Lead recebido." });
    }
  }
  if (status === StatusAnuncio.SEM_RECURSO) return NextResponse.json({ ok: false, mensagem: "Leads de anúncios não está incluído no plano desta conta." }, { status: 402 });
  if (status === StatusAnuncio.SEM_TELEFONE) return NextResponse.json({ ok: true, mensagem: "Recebido, mas sem telefone válido: o lead não foi cadastrado." });
  // Roleta: o serviço 24/7 entrega o lead a um participante (a varredura dele repete a cada 20 s); depois a IA atende pelo WhatsApp dele
  if (viaRoleta) {
    await chamarWorker("/roleta/processar");
    return NextResponse.json({ ok: true, mensagem: "Lead recebido." });
  }
  // A IA começa o atendimento no serviço 24/7 (se ele não responder agora, a varredura dele pega depois)
  await chamarWorker(`/anuncios/${a.id}/atender`);
  return NextResponse.json({ ok: true, mensagem: "Lead recebido." });
}
