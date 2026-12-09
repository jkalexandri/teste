// GET /api/leads/exportar — baixa em CSV a lista de leads com os mesmos filtros da tela (Módulo 5, M5).
// Mesmo escopo da tela: Usuário só os seus, Admin da Empresa os da empresa, Super Admin os dele e, só com o cofre aberto, os dos usuários.
import { NextResponse } from "next/server";
import { prisma, Cargo } from "@filapro/db";
import { obterSessao } from "@/lib/auth/session";
import { motivoSemAcesso } from "@/lib/auth/acesso";
import { cofreLiberado } from "@/lib/auth/cofre";
import { filtroDaLista, type Ator } from "@/lib/leads";
import { recusarEmManutencao } from "@/lib/manutencao-rota";
import { ORIGEM_LEAD, STATUS_LEAD, type StatusLeadId } from "@/lib/leads-status";
import { logDaSessao } from "@/lib/logs";
import { formatarTelefone } from "@/lib/telefone";
import { dentroDoLimite } from "@/lib/limite-acesso";

export const dynamic = "force-dynamic";
const MAX_LINHAS = 20_000;

/** Campo de CSV: aspas dobradas; texto que começa com = + - @ ganha um apóstrofo (planilha não executa como fórmula). */
function campo(v: unknown, protegerFormula = true) {
  let t = String(v ?? "").replace(/\r?\n/g, " ");
  if (protegerFormula && /^[=+\-@\t]/.test(t)) t = `'${t}`;
  return `"${t.replace(/"/g, '""')}"`;
}

export async function GET(req: Request) {
  const man = await recusarEmManutencao();
  if (man) return man;
  const s = await obterSessao();
  if (!s || s.precisaTrocar || motivoSemAcesso(s)) return NextResponse.json({ ok: false, mensagem: "Acesso negado." }, { status: 401 });
  const u = s.usuario;
  if (u.cargo === Cargo.USUARIO && !u.permissoes.includes("leads")) return NextResponse.json({ ok: false, mensagem: "Acesso negado." }, { status: 403 });
  if (!dentroDoLimite(`leads-exportar:${u.id}`, 6, 60_000)) return NextResponse.json({ ok: false, mensagem: "Muitas exportações seguidas. Aguarde um minuto." }, { status: 429 });
  const a: Ator = { id: u.id, cargo: u.cargo, empresaId: u.empresaId, empresa: u.empresa ? { modulo: u.empresa.modulo } : null };
  const sp = new URL(req.url).searchParams;
  const sa = u.cargo === Cargo.SUPERADMIN;
  const quadro = sa ? (sp.get("quadro") === "usuarios" ? "usuarios" : "meus") : null;
  // Leads dos usuários: só com a senha do cofre (decisão #214)
  if (quadro === "usuarios" && !cofreLiberado(s)) return NextResponse.json({ ok: false, mensagem: "Acesso aos leads dos usuários bloqueado. Peça a senha." }, { status: 403 });
  const { where } = filtroDaLista(a, quadro, { q: sp.get("q") ?? "", usuario: sp.get("usuario") ?? "", conta: sp.get("conta") ?? "", status: sp.get("status") ?? "", situacao: sp.get("situacao") ?? "", pacote: sp.get("pacote") ?? "", qualificacao: sp.get("qualificacao") ?? "" });
  const leads = await prisma.lead.findMany({
    where, orderBy: { criadoEm: "desc" }, take: MAX_LINHAS,
    include: { usuario: { select: { nome: true } }, empresa: { select: { nome: true } }, pacote: { select: { nome: true } } },
  });
  const linhas = [
    ["Código", "Nome", "Telefone", "Pacote", "Status", "Situação", "Origem", "Qualificação da IA", "Usuário", "Conta", "Criado em"].map((h) => campo(h)).join(";"),
    ...leads.map((l) => [
      l.codigo, l.nome, "TEL", l.pacote?.nome ?? "", STATUS_LEAD[l.status as StatusLeadId]?.rotulo ?? l.status, l.ativo ? "Ativo" : "Inativo",
      ORIGEM_LEAD[l.origem ?? ""] ?? "", l.qualificacao ?? "", `${l.codigoUsuario} • ${l.usuario.nome}`, l.empresa ? `${l.codigoEmpresa} • ${l.empresa.nome}` : "Super Admin",
      l.criadoEm.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }),
    ].map((v) => (v === "TEL" ? campo(formatarTelefone(l.telefone), false) : campo(v))).join(";")),
  ];
  await logDaSessao("LEADS", `Exportação de leads em CSV (${leads.length})`, u.empresaId);
  // BOM para o Excel abrir com acentos; separador ";" (padrão do Excel em português)
  return new NextResponse("﻿" + linhas.join("\r\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="leads-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "no-store" },
  });
}
