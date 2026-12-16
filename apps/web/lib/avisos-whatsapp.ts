// Avisos do sistema enviados pelo número da plataforma (decisões #38, #42 e #51).
// Se o WhatsApp da plataforma não estiver conectado ou o serviço estiver fora do ar,
// o aviso só não sai: a compra/renovação continua normalmente (o pedido segue no
// contador do menu Pedidos e o link de renovação continua indo por e-mail).
import "server-only";
import { prisma } from "@filapro/db";
import { chamarWorker, workerConfigurado, type RespostaWorker } from "@/lib/worker";
import { formatarReais } from "@/lib/planos";
import { SESSAO_PLATAFORMA } from "@/lib/whatsapp";
import { canaisDoSuperAdmin } from "@filapro/db/src/avisos-tipos";

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://filaproleads.com.br";

/**
 * Envia um texto pelo número da plataforma. Nunca lança erro.
 * Tudo entra na fila do serviço 24/7 (decisão #143): cadência de 5–10 s, limite de 200 por dia e validade de 6 h.
 * prioridade "alta" = Super Admin, suporte e segurança (não espera o limite do dia); o resto é "normal".
 * aguardar = espera o resultado real (botões de teste); sem isso, devolve ok assim que entra na fila.
 */
export async function enviarPelaPlataforma(para: string, texto: string, opcoes: { prioridade?: "alta" | "normal"; aguardar?: boolean } = {}): Promise<RespostaWorker> {
  if (!para) return { ok: false, mensagem: "Número não informado." };
  if (!workerConfigurado()) {
    // Desenvolvimento sem o serviço: mostra no console, como os e-mails.
    if (process.env.NEXT_PUBLIC_APP_ENV !== "production") console.log(`[whatsapp de desenvolvimento] para ${para}:\n${texto}`);
    return { ok: false, mensagem: "Serviço do WhatsApp não configurado." };
  }
  const r = await chamarWorker(`/sessoes/${SESSAO_PLATAFORMA}/enviar`, { para, texto, prioridade: opcoes.prioridade ?? "normal", aguardar: opcoes.aguardar ?? false });
  if (!r.ok) console.warn(`[whatsapp] aviso não enviado para ${para}: ${r.mensagem}`);
  return r;
}

/** Decisão #38: avisa o Super Admin de um novo pedido.
 *  Tipo "pedido" do painel de Avisos (decisão #439): WhatsApp de avisos só se ligado; celular só para os Super Admins com ele ligado. */
export async function avisarNovoPedido(p: { codigo: string; planoNome: string; valor: number; nome: string; email: string; whatsapp: string; empresaNome?: string | null; renovacao: boolean }) {
  const canais = await canaisDoSuperAdmin("pedido");
  const c = await prisma.configVenda.findUnique({ where: { id: "config" } });
  const texto =
    `🛒 *Novo pedido ${p.codigo}*${p.renovacao ? " (renovação)" : ""}\n` +
    `Plano: ${p.planoNome} — ${formatarReais(p.valor)}\n` +
    `Cliente: ${p.nome}${p.empresaNome ? ` (${p.empresaNome})` : ""}\n` +
    `E-mail: ${p.email}\nWhatsApp: ${p.whatsapp}\n\n` +
    `Confira o PIX e confirme em: ${SITE}/pedidos`;
  if (canais.whatsapp && c?.numeroAvisos) await enviarPelaPlataforma(c.numeroAvisos, texto, { prioridade: "alta" });
  // "tipo" faz o serviço enviar sem olhar a chave geral antiga do celular (o canal já foi decidido aqui)
  for (const id of canais.celularIds) await chamarWorker(`/push/${id}/enviar`, { texto: texto.slice(0, 280), url: "/pedidos", tipo: "pedido" }).catch(() => undefined);
}
