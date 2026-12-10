// Painel do SDR (decisão #269): funil, números por status e por Ação, com filtro de período.
// O dono vê a conta toda; o membro só os leads que estão com ele.
import Link from "next/link";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import { notFound } from "next/navigation";
import { protegerTela } from "@/lib/auth/tela";
import { acessoDaSessao } from "@/lib/auth/acesso";
import { ehDonoDaConta } from "@/lib/upgrade";
import Cabecalho from "@/components/app/Cabecalho";
import { ROTULO_STATUS_SDR, STATUS_FILTRAVEIS } from "@/lib/sdr-leads-status";
import { numerosPainel, PERIODOS, type Periodo } from "@/lib/sdr-painel";

export const dynamic = "force-dynamic";
const ROTULO_ACAO: Record<string, string> = { ATIVA: "Ativa", PAUSADA: "Pausada", CONCLUIDA: "Concluída" };

export default async function PainelSdr({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sessao = await protegerTela();
  const u = sessao.usuario;
  if (!acessoDaSessao(sessao).sdr || !u.empresaId) notFound();
  const dono = ehDonoDaConta(u);
  const sp = await searchParams;
  const periodo = (PERIODOS.some((p) => p.id === sp.periodo) ? sp.periodo : "30") as Periodo;
  const n = await numerosPainel({ empresaId: u.empresaId, usuarioId: dono ? undefined : u.id, periodo });
  const cartao = (rotulo: string, valor: number | string, id: string, dica?: string) => (
    <div className="card p-3" data-testid={id} title={dica}>
      <div className="help">{rotulo}</div>
      <div className="text-[22px] font-extrabold">{valor}</div>
    </div>
  );
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho rotulo="Reativação" titulo="Painel do SDR" descricao={dono ? "Resultados das suas Ações." : "Resultados dos leads que estão com você."} /></CabecalhoFixo><AreaRolagem>
      <div className="flex flex-wrap gap-2 mt-3" role="tablist" aria-label="Período" data-testid="periodos">
        {PERIODOS.map((p) => (
          <Link key={p.id} href={`/sdr/painel?periodo=${p.id}`} className={periodo === p.id ? "btn-primary" : "btn-ghost"} data-testid={`periodo-${p.id}`}>{p.rotulo}</Link>
        ))}
      </div>

      <h2 className="font-display font-extrabold text-[15px] mt-4">Funil no período</h2>
      <p className="help">Conta o que aconteceu no período escolhido (envios, respostas, interesses e compras).</p>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-2">
        {cartao("Contatados", n.funil.contatados, "funil-contatados", "Leads que receberam mensagem do SDR")}
        {cartao("Responderam", n.funil.responderam, "funil-responderam")}
        {cartao("Interessados", n.funil.interessados, "funil-interessados")}
        {cartao("Compraram", n.funil.compraram, "funil-compraram")}
      </div>
      <div className="grid grid-cols-3 gap-3 mt-3">
        {cartao("Taxa de resposta", `${n.taxas.resposta}%`, "taxa-resposta", "Responderam ÷ contatados")}
        {cartao("Taxa de interesse", `${n.taxas.interesse}%`, "taxa-interesse", "Interessados ÷ contatados")}
        {cartao("Taxa de compra", `${n.taxas.compra}%`, "taxa-compra", "Compraram ÷ contatados")}
      </div>

      <h2 className="font-display font-extrabold text-[15px] mt-5">Leads agora, por status</h2>
      <p className="help">Situação atual de todos os leads ({n.base} no total).</p>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-2" data-testid="por-status">
        {[...STATUS_FILTRAVEIS, "TRANSFERIDO"].map((k) => cartao(ROTULO_STATUS_SDR[k]!, n.porStatus[k] ?? 0, `status-${k}`))}
        {cartao("Na base", n.base, "status-base")}
      </div>

      {dono && (
        <>
          <h2 className="font-display font-extrabold text-[15px] mt-5">Por Ação</h2>
          <div className="card overflow-x-auto mt-2">
            {n.porAcao.length === 0 ? <p className="help p-4">Nenhuma Ação iniciada ainda.</p> : (
              <table className="w-full text-[12.5px]" data-testid="tabela-por-acao">
                <thead><tr className="text-left text-[11px] text-[var(--muted)]"><th className="p-2">Ação</th><th className="p-2">Status</th><th className="p-2">Leads</th><th className="p-2">Contatados</th><th className="p-2">Responderam</th><th className="p-2">Interessados</th><th className="p-2">Compraram</th><th className="p-2">Sem interesse</th></tr></thead>
                <tbody>
                  {n.porAcao.map((a) => (
                    <tr key={a.id} className="border-t border-[var(--border)]" data-testid={`acao-${a.nome}`}>
                      <td className="p-2 font-bold">{a.nome}</td><td className="p-2">{ROTULO_ACAO[a.status] ?? a.status}</td><td className="p-2">{a.leads}</td>
                      <td className="p-2">{a.contatados}</td><td className="p-2">{a.responderam}</td><td className="p-2">{a.interessados}</td><td className="p-2">{a.compraram}</td><td className="p-2">{a.semInteresse}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </AreaRolagem></PaginaFixa>
  );
}
