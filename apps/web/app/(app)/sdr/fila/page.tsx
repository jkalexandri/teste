// Fila de envio do SDR (decisão #269, só o dono): 1º contatos esperando, retornos de 48 h agendados e falhas recentes.
import { notFound } from "next/navigation";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import { prisma } from "@filapro/db";
import { protegerTela } from "@/lib/auth/tela";
import { acessoDaSessao } from "@/lib/auth/acesso";
import { ehDonoDaConta } from "@/lib/upgrade";
import Cabecalho from "@/components/app/Cabecalho";
import { formatarTelefone } from "@/lib/telefone";

export const dynamic = "force-dynamic";
const TIPO: Record<string, string> = { TENTATIVA_1: "1º contato", TENTATIVA_2: "Retorno (2ª)", TENTATIVA_3: "Retorno (3ª em diante)" };

export default async function FilaSdr() {
  const sessao = await protegerTela();
  const u = sessao.usuario;
  if (!acessoDaSessao(sessao).sdr || !ehDonoDaConta(u) || !u.empresaId) notFound();
  const empresaId = u.empresaId;
  const [acoes, retornos, falhas, sessaoSdr] = await Promise.all([
    prisma.sdrAcao.findMany({ where: { empresaId, status: { in: ["ATIVA", "PAUSADA"] } }, select: { id: true, nome: true, status: true, _count: { select: { leads: { where: { status: "AGUARDANDO", conversaAtiva: false, conversas: { none: {} } } } } } }, orderBy: { criadoEm: "asc" } }),
    prisma.sdrFilaEnvio.findMany({ where: { status: "AGENDADO", sdrAcao: { empresaId } }, orderBy: { agendadoPara: "asc" }, take: 100, include: { sdrLead: { select: { id: true, nome: true, telefone: true } }, sdrAcao: { select: { nome: true, status: true } } } }),
    prisma.sdrFilaEnvio.findMany({ where: { motivoFalha: { not: null }, sdrAcao: { empresaId } }, orderBy: { agendadoPara: "desc" }, take: 50, include: { sdrLead: { select: { nome: true, telefone: true } }, sdrAcao: { select: { nome: true } } } }),
    prisma.whatsappSessao.findMany({ where: { id: { in: [`sdr-${empresaId}`, `sdr2-${empresaId}`] } }, select: { id: true, status: true } }),
  ]);
  const tel = (t: string) => (/^\d{10,15}$/.test(t) ? formatarTelefone(t) : t);
  const hora = (d: Date) => d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const st1 = sessaoSdr.find((x) => x.id === `sdr-${empresaId}`)?.status === "CONECTADO";
  const sessao2 = sessaoSdr.find((x) => x.id === `sdr2-${empresaId}`);
  const st2 = sessao2?.status === "CONECTADO";
  const conectado = st1 || st2;
  const esperando = acoes.reduce((s, a) => s + (a.status === "ATIVA" ? a._count.leads : 0), 0);
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho rotulo="Reativação" titulo="Fila de envio" descricao="O que o SDR vai enviar e o que deu problema. O envio é automático, um contato por vez." /></CabecalhoFixo><AreaRolagem>
      <div className="card p-3 mt-3 flex flex-wrap gap-4 text-[13px]" data-testid="fila-resumo">
        <span>WhatsApp do SDR: <b data-testid="fila-whatsapp">{conectado ? "Conectado" : "Desconectado (envio pausado)"}</b>
          {sessao2 && <span className="help" data-testid="fila-whatsapp-2"> (WhatsApp 1: {st1 ? "conectado" : "desconectado"} • WhatsApp 2: {st2 ? "conectado" : "desconectado"})</span>}</span>
        <span>1º contatos esperando: <b data-testid="fila-primeiros">{esperando}</b></span>
        <span>Retornos agendados: <b data-testid="fila-retornos">{retornos.length}</b></span>
      </div>

      <div className="card p-4 mt-3" data-testid="fila-por-acao">
        <h2 className="font-display font-extrabold text-[16px]">1º contatos por Ação</h2>
        {acoes.length === 0 ? <p className="help mt-2">Nenhuma Ação ativa ou pausada.</p> : (
          <ul className="mt-2 grid gap-1 text-[13px]">
            {acoes.map((a) => <li key={a.id}><b>{a.nome}</b> — {a._count.leads} esperando {a.status === "PAUSADA" && <span className="chip" style={{ background: "#fef3c7", color: "#8a5a00" }}>Ação pausada</span>}</li>)}
          </ul>
        )}
      </div>

      <div className="card p-4 mt-3" data-testid="fila-retornos-lista">
        <h2 className="font-display font-extrabold text-[16px]">Retornos agendados (48 h)</h2>
        <p className="help">Se o lead não responder até a data, a IA chama de novo (dentro do horário e dos limites de proteção do número).</p>
        {retornos.length === 0 ? <p className="help mt-2">Nenhum retorno agendado.</p> : (
          <div className="overflow-x-auto mt-2">
            <table className="w-full text-[12.5px]">
              <thead><tr className="text-left text-[11px] text-[var(--muted)]"><th className="p-2">Quando</th><th className="p-2">Lead</th><th className="p-2">Telefone</th><th className="p-2">Ação</th><th className="p-2">Tipo</th></tr></thead>
              <tbody>
                {retornos.map((r) => (
                  <tr key={r.id} className="border-t border-[var(--border)]" data-testid="retorno-linha">
                    <td className="p-2 whitespace-nowrap">{hora(r.agendadoPara)}</td><td className="p-2 font-bold">{r.sdrLead.nome || "(sem nome)"}</td><td className="p-2 whitespace-nowrap">{tel(r.sdrLead.telefone)}</td>
                    <td className="p-2">{r.sdrAcao.nome}{r.sdrAcao.status === "PAUSADA" && " (pausada)"}</td><td className="p-2">{TIPO[r.tipo] ?? r.tipo}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card p-4 mt-3" data-testid="fila-falhas">
        <h2 className="font-display font-extrabold text-[16px]">Falhas recentes</h2>
        {falhas.length === 0 ? <p className="help mt-2">Nenhuma falha.</p> : (
          <ul className="mt-2 grid gap-1 text-[13px]">
            {falhas.map((f) => <li key={f.id}><b>{f.sdrLead.nome || "(sem nome)"}</b> <span className="help">{tel(f.sdrLead.telefone)} • {f.sdrAcao.nome} • {hora(f.agendadoPara)}</span> — {f.motivoFalha}</li>)}
          </ul>
        )}
      </div>
    </AreaRolagem></PaginaFixa>
  );
}
