// GET /sdr/leads/csv — exporta em CSV a lista de leads do SDR com os mesmos filtros da tela (decisão #270). Só o dono da conta.
import { prisma } from "@filapro/db";
import { obterSessao } from "@/lib/auth/session";
import { motivoSemAcesso, acessoDaSessao } from "@/lib/auth/acesso";
import { ehDonoDaConta } from "@/lib/upgrade";
import { registrarLog } from "@/lib/logs";
import { lerFiltro, whereLeads, campoCsv } from "@/lib/sdr-leads-filtro";
import { ROTULO_STATUS_SDR } from "@/lib/sdr-leads-status";

export const dynamic = "force-dynamic";
const MAX_LINHAS = 20_000;
const ORIGEM: Record<string, string> = { PLANILHA: "Planilha", MANUAL: "Digitado", FILAPRO: "FilaPro" };

export async function GET(req: Request) {
  const s = await obterSessao();
  if (!s || s.precisaTrocar || motivoSemAcesso(s)) return new Response("Não autorizado", { status: 401 });
  const u = s.usuario;
  // Só o dono exporta; o membro da equipe não
  if (!acessoDaSessao(s).sdr || !ehDonoDaConta(u) || !u.empresaId) return new Response("Não autorizado", { status: 403 });
  const sp = Object.fromEntries(new URL(req.url).searchParams.entries());
  const f = lerFiltro(sp, true);
  const where = whereLeads(f, { empresaId: u.empresaId, usuarioId: u.id, dono: true });
  const leads = await prisma.sdrLead.findMany({ where, orderBy: { atualizadoEm: "desc" }, take: MAX_LINHAS, include: { sdrAcao: { select: { nome: true } }, usuario: { select: { nome: true } } } });
  const data = (d: Date | null) => (d ? d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "");
  const cab = ["Nome", "Telefone", "Status", "Ação", "Responsável", "Origem", "Produto de origem", "Última resposta do lead", "Tentativas", "Última tentativa", "Interessado em", "Resultado marcado em", "Observação", "Criado em"];
  const linhas = [cab.map(campoCsv).join(";"), ...leads.map((l) => [
    l.nome, /^\d{10,11}$/.test(l.telefone) ? `55${l.telefone}` : l.telefone, ROTULO_STATUS_SDR[l.status] ?? l.status, l.sdrAcao.nome, l.usuario.nome, ORIGEM[l.origem] ?? l.origem, l.produtoOrigem,
    l.ultimaRespostaCliente ?? "", l.tentativasEnviadas, data(l.ultimaTentativaEm), data(l.interessadoEm), data(l.resultadoEm), l.observacao ?? "", data(l.criadoEm),
  ].map(campoCsv).join(";"))];
  await registrarLog(u, "SDR", `Exportou ${leads.length} lead(s) do SDR em CSV`);
  const dia = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  return new Response("﻿" + linhas.join("\r\n") + "\r\n", {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="leads-sdr-${dia}.csv"`, "cache-control": "no-store" },
  });
}
