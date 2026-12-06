// Painel de Atendimento do SDR (decisão #317): até 4 telas com as conversas em atendimento agora, em tempo real.
import { notFound } from "next/navigation";
import { protegerTela } from "@/lib/auth/tela";
import { acessoDaSessao } from "@/lib/auth/acesso";
import { ehDonoDaConta } from "@/lib/upgrade";
import Cabecalho from "@/components/app/Cabecalho";
import { atendimentosAoVivo } from "@/lib/sdr-atendimento";
import PainelAtendimento from "./PainelAtendimento";

export const dynamic = "force-dynamic";

export default async function TelaAtendimentoSdr() {
  const sessao = await protegerTela();
  const u = sessao.usuario;
  if (!acessoDaSessao(sessao).sdr || !u.empresaId) notFound();
  const inicial = await atendimentosAoVivo({ empresaId: u.empresaId, id: u.id, dono: ehDonoDaConta(u) });
  return (
    <section className="flex-1 flex flex-col">
      <Cabecalho rotulo="Reativação" titulo="Painel de Atendimento" descricao="Conversas da IA com os leads, ao vivo. Até 4 telas: cada conversa em atendimento ocupa uma tela livre." />
      <PainelAtendimento inicial={inicial} />
    </section>
  );
}
