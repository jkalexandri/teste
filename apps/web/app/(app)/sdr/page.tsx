// Dashboard SDR (decisão #256): entrada do módulo de reativação de leads.
// Etapa 1A: contadores zerados e atalhos; sem o SDR contratado mostra a tela de contratação.
import Link from "next/link";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import { prisma } from "@filapro/db";
import { protegerTela } from "@/lib/auth/tela";
import { acessoDaSessao } from "@/lib/auth/acesso";
import { menuSdr } from "@/lib/menu";
import Cabecalho from "@/components/app/Cabecalho";
import { ehDonoDaConta } from "@/lib/upgrade";
import { numerosPainel } from "@/lib/sdr-painel";
import { AVISO_SEM_TREINAMENTO, produtosTreinadosSdr } from "@/lib/sdr-treinamento";
import { garantirPlanoSdr, sdrVendavel } from "@/lib/sdr-plano";
import { formatarReais, type PlanoPublico } from "@/lib/planos";
import { atendimentosAoVivo } from "@/lib/sdr-atendimento";
import HistoricoNumero from "@/components/numero/HistoricoNumero";
import { numerosDoSdr } from "@/lib/sdr-saude";
import { COR_SAUDE } from "@/lib/metricas";
import { formatarTelefone } from "@/lib/telefone";
import BotaoSdr from "./BotaoSdr";

export const dynamic = "force-dynamic";

export default async function DashboardSdr() {
  const sessao = await protegerTela();
  const { sdr } = acessoDaSessao(sessao);
  const u = sessao.usuario;
  // Plano SDR e dono da conta: só o dono contrata ou renova (decisão #257)
  const plano = await garantirPlanoSdr();
  const dono = ehDonoDaConta(u);
  const vendavel = sdrVendavel(plano);
  const publico = (({ criadoEm, atualizadoEm, ...p }) => p)(plano) as unknown as PlanoPublico;
  const sdrAte = u.empresa?.sdrAte ?? null;
  const venceu = !!sdrAte && sdrAte < new Date();

  // Sem o SDR contratado: tela de contratação (a compra chega na etapa 1B)
  if (!sdr) {
    return (
      <PaginaFixa>
        <CabecalhoFixo><Cabecalho rotulo="Reativação" titulo="SDR" /></CabecalhoFixo><AreaRolagem>
        <div className="card p-4 mt-3">
          <p className="text-[13px] font-bold">O SDR não está contratado nesta conta.</p>
          <p className="help mt-1">O SDR reativa leads antigos pelo WhatsApp com uma IA que segue o seu script. Ele é um plano à parte, com validade própria de 30 dias.</p>
          {venceu && <p className="help mt-1" data-testid="sdr-venceu">O SDR venceu em <b>{sdrAte!.toLocaleDateString("pt-BR")}</b>. Renove para voltar a usar.</p>}
          {!vendavel ? (
            <p className="help mt-2" data-testid="sdr-em-breve">O SDR ainda não está à venda. Em breve.</p>
          ) : dono ? (
            <>
              <p className="text-[13px] font-bold mt-2">{formatarReais(plano.precoAtual!)} por 30 dias</p>
              <BotaoSdr plano={publico} rotulo={venceu ? "Renovar o SDR" : "Contratar o SDR"} />
            </>
          ) : (
            <p className="help mt-2" data-testid="sdr-so-dono">Só o dono da conta contrata o SDR. Fale com o administrador.</p>
          )}
        </div>
      </AreaRolagem></PaginaFixa>
    );
  }

  // Cartões de atalho: as mesmas telas do menu do SDR
  const atalhos = menuSdr(u.cargo).filter((i) => i.href !== "/sdr");
  // Números reais (decisão #269): o dono vê a conta toda; o membro só os leads dele
  const n = await numerosPainel({ empresaId: u.empresaId!, usuarioId: dono ? undefined : u.id, periodo: "todos" });
  const contadores: [string, number][] = [["Leads na base", n.base], ["Em conversa", n.porStatus.EM_CONVERSA ?? 0], ["Resgatados (enviados ao FilaPro)", n.porStatus.TRANSFERIDO ?? 0], ["Compraram", n.porStatus.COMPROU ?? 0]];
  const semTreino = dono ? (await produtosTreinadosSdr(u.empresaId!)) === 0 : false;
  // Saúde dos WhatsApps (só o dono) e conversas em atendimento agora (decisão #318)
  const numeros = dono ? await numerosDoSdr(u.empresaId!) : [];
  const aoVivo = await atendimentosAoVivo({ empresaId: u.empresaId!, id: u.id, dono });
  const COR_NUMERO = { 1: "#7a1f74", 2: "#2e7d1f" } as const;
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho rotulo="Reativação" titulo="Dashboard SDR" /></CabecalhoFixo><AreaRolagem>
      <div className="card p-3 mt-3 flex flex-wrap items-center gap-3" data-testid="sdr-validade">
        <p className="text-[13px]">SDR liberado até <b>{sdrAte ? sdrAte.toLocaleDateString("pt-BR") : "—"}</b></p>
        {dono && vendavel && <BotaoSdr plano={publico} rotulo="Renovar o SDR" />}
      </div>
      {semTreino && (
        <div className="card p-3 mt-3 text-[13px] font-bold" style={{ color: "#b54708" }} data-testid="sdr-aviso-treino">
          {AVISO_SEM_TREINAMENTO} <Link href="/sdr/treinamento" className="underline">Treinar agora</Link>
        </div>
      )}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-3">
        {contadores.map(([c, v]) => (
          <div key={c} className="card p-3">
            <div className="help">{c}</div>
            <div className="text-[22px] font-extrabold">{v}</div>
          </div>
        ))}
      </div>
      {dono && (
        <div className="grid md:grid-cols-2 gap-3 mt-3" data-testid="sdr-saude">
          {numeros.map((nm) => {
            const sd = nm.saude;
            const on = nm.status === "CONECTADO";
            return (
              <div key={nm.numero} className="card p-3" data-testid={`saude-sdr-${nm.numero}`}>
                <div className="flex items-center justify-between gap-2">
                  <HistoricoNumero sessaoId={nm.sessaoId} className="text-left min-w-0"><b className="text-[14px] flex items-center gap-1.5 underline decoration-dotted underline-offset-4"><i className="w-2.5 h-2.5 rounded-full" style={{ background: COR_NUMERO[nm.numero] }} aria-hidden />WhatsApp {nm.numero}</b></HistoricoNumero>
                  <span className="chip" style={{ background: COR_SAUDE[sd.nivel].fundo, color: COR_SAUDE[sd.nivel].cor }}>{sd.rotulo}</span>
                </div>
                <p className="help mt-1">
                  {nm.telefone ? `${/^\d{10,15}$/.test(nm.telefone.replace(/\D/g, "")) ? formatarTelefone(nm.telefone.replace(/\D/g, "")) : nm.telefone} • ` : ""}
                  <b style={{ color: on ? "#067647" : "#b42318" }} data-testid={`estado-sdr-${nm.numero}`}>● {on ? "Conectado" : "Desconectado"}</b>
                  {!on && <> <Link href="/sdr/whatsapp" className="btn-ghost !py-0.5 !px-2 text-[11px]">Reconectar</Link></>} • {sd.enviados7d} enviados {sd.historico ? "no histórico" : "em 7 dias"}
                </p>
                {sd.nivel === "poucos-dados" ? (
                  <p className="help mt-2">Avaliação depois de 20 envios na semana.</p>
                ) : (
                  <div className="grid grid-cols-4 gap-2 mt-2 text-center">
                    {([["Respostas", sd.taxaResposta, false], ["Falhas", sd.taxaFalha, sd.taxaFalha > 5], ["Sair", sd.taxaSair, sd.taxaSair > 1], ["Sem WA", sd.taxaSemWhatsapp, sd.taxaSemWhatsapp > 15]] as [string, number, boolean][]).map(([r, v, alerta]) => (
                      <div key={r} className="rounded-lg py-1.5" style={{ background: "var(--surface-3)" }}>
                        <div className="text-[17px] font-extrabold" style={alerta ? { color: "#b42318" } : undefined}>{String(v).replace(".", ",")}%</div>
                        <div className="help">{r}</div>
                      </div>
                    ))}
                  </div>
                )}
                {sd.dicas[0] && <p className="text-[11px] mt-2" style={{ color: "#8a5a00" }}>{sd.dicas[0]}</p>}
              </div>
            );
          })}
          {numeros.length < 2 && (
            <Link href="/sdr/whatsapp" className="card p-3 border-dashed flex flex-col justify-center" data-testid="saude-sdr-2-vazio">
              <b className="text-[14px]">WhatsApp 2 (opcional)</b>
              <span className="help">Conecte um segundo número: os primeiros contatos se alternam entre os dois e a saúde de cada um aparece aqui.</span>
            </Link>
          )}
        </div>
      )}
      <div className="card p-3 mt-3" data-testid="sdr-atendimento-agora">
        <div className="flex items-center justify-between gap-2">
          <b className="text-[13px]">Atendimento agora <span className="help font-normal">({aoVivo.total} {aoVivo.total === 1 ? "conversa" : "conversas"})</span></b>
          <Link href="/sdr/atendimento" className="btn-ghost !py-1 !px-2.5 text-[12px]">Abrir Painel de Atendimento →</Link>
        </div>
        {aoVivo.itens.length === 0 ? <p className="help mt-1">Nenhuma conversa em atendimento agora.</p> : (
          <div className="flex flex-wrap gap-2 mt-2">
            {aoVivo.itens.slice(0, 4).map((i) => (
              <Link key={i.leadId} href={`/sdr/leads/${i.leadId}`} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px] font-bold" style={{ background: "var(--surface-3)" }}>
                <i className="w-2 h-2 rounded-full" style={{ background: COR_NUMERO[i.whatsapp] }} aria-hidden />{i.nome || "(sem nome)"} · WhatsApp {i.whatsapp}
              </Link>
            ))}
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-2 mt-3" data-testid="sdr-atalhos">
        {atalhos.map((i) => (
          <Link key={i.href} href={i.href} className="btn-ghost text-[12.5px]">{i.label}</Link>
        ))}
      </div>
    </AreaRolagem></PaginaFixa>
  );
}
