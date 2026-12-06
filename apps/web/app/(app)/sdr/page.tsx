// Dashboard SDR (decisão #256): entrada do módulo de reativação de leads.
// Etapa 1A: contadores zerados e atalhos; sem o SDR contratado mostra a tela de contratação.
import Link from "next/link";
import { prisma } from "@filapro/db";
import { protegerTela } from "@/lib/auth/tela";
import { acessoDaSessao } from "@/lib/auth/acesso";
import { menuSdr } from "@/lib/menu";
import Cabecalho from "@/components/app/Cabecalho";
import { ehDonoDaConta } from "@/lib/upgrade";
import { numerosPainel } from "@/lib/sdr-painel";
import { garantirPlanoSdr, sdrVendavel } from "@/lib/sdr-plano";
import { formatarReais, type PlanoPublico } from "@/lib/planos";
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
      <section className="flex-1 flex flex-col" data-testid="sdr-bloqueado">
        <Cabecalho rotulo="Reativação" titulo="SDR" />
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
      </section>
    );
  }

  // Cartões de atalho: as mesmas telas do menu do SDR
  const atalhos = menuSdr(u.cargo).filter((i) => i.href !== "/sdr");
  // Números reais (decisão #269): o dono vê a conta toda; o membro só os leads dele
  const n = await numerosPainel({ empresaId: u.empresaId!, usuarioId: dono ? undefined : u.id, periodo: "todos" });
  const contadores: [string, number][] = [["Leads na base", n.base], ["Em conversa", n.porStatus.EM_CONVERSA ?? 0], ["Interessados", (n.porStatus.INTERESSADO ?? 0) + (n.porStatus.TRANSFERIDO ?? 0)], ["Compraram", n.porStatus.COMPROU ?? 0]];
  // Leads interessados que a Roleta SDR entregou a quem está logado (decisão #265)
  const meusInteressados = await prisma.sdrLead.count({ where: { usuarioId: u.id, status: "INTERESSADO", aguardandoRoleta: false } });
  return (
    <section className="flex-1 flex flex-col" data-testid="sdr-dashboard">
      <Cabecalho rotulo="Reativação" titulo="Dashboard SDR" />
      <div className="card p-3 mt-3 flex flex-wrap items-center gap-3" data-testid="sdr-validade">
        <p className="text-[13px]">SDR liberado até <b>{sdrAte ? sdrAte.toLocaleDateString("pt-BR") : "—"}</b></p>
        {dono && vendavel && <BotaoSdr plano={publico} rotulo="Renovar o SDR" />}
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-3">
        {contadores.map(([c, v]) => (
          <div key={c} className="card p-3">
            <div className="help">{c}</div>
            <div className="text-[22px] font-extrabold">{v}</div>
          </div>
        ))}
      </div>
      <div className="card p-3 mt-3" data-testid="sdr-meus-interessados">
        <div className="help">Leads interessados com você</div>
        <div className="text-[22px] font-extrabold">{meusInteressados}</div>
        <Link href="/sdr/leads?status=INTERESSADO" className="underline text-[12.5px]" data-testid="ver-interessados">Ver e atender</Link>
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-3">
        {atalhos.map((i) => (
          <Link key={i.href} href={i.href} className="card p-3 font-bold text-[13px]">
            {i.label}
            <span className="help block font-normal">Etapa {i.etapa} do SDR</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
