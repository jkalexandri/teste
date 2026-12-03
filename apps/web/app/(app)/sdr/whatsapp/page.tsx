// WhatsApp do SDR (decisão #262): um número dedicado por conta, conectado pelo dono por QR Code.
// É separado dos números do FilaPro e não conta no limite de números do plano.
import { notFound } from "next/navigation";
import { protegerTela } from "@/lib/auth/tela";
import { acessoDaSessao } from "@/lib/auth/acesso";
import { ehDonoDaConta } from "@/lib/upgrade";
import { lerEstado } from "@/lib/whatsapp";
import Cabecalho from "@/components/app/Cabecalho";
import ConexaoWhatsapp from "@/components/app/ConexaoWhatsapp";

export const dynamic = "force-dynamic";

export default async function TelaWhatsappSdr() {
  const sessao = await protegerTela();
  const u = sessao.usuario;
  if (!acessoDaSessao(sessao).sdr || !ehDonoDaConta(u) || !u.empresaId) notFound();
  return (
    <section className="flex-1 flex flex-col">
      <Cabecalho rotulo="Reativação" titulo="WhatsApp do SDR" />
      <div className="card p-4 mt-3">
        <p className="text-[13px] font-bold">Número dedicado ao SDR</p>
        <p className="help mt-1">Use um chip só para o SDR, diferente dos números do FilaPro (o mesmo número não pode estar nos dois). Todos os leads das suas Ações saem por ele. Se o número cair, o envio pausa sozinho e volta quando reconectar.</p>
      </div>
      <div className="mt-3" data-testid="conexao-sdr">
        <ConexaoWhatsapp alvo="sdr" titulo="WhatsApp do SDR" inicial={await lerEstado(`sdr-${u.empresaId}`)} semAjuda />
      </div>
    </section>
  );
}
