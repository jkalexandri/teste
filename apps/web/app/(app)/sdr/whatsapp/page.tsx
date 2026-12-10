// WhatsApp do SDR (decisões #262 e #318): até 2 números dedicados por conta, conectados pelo dono por QR Code.
// São separados dos números do FilaPro e não contam no limite de números do plano.
import { notFound } from "next/navigation";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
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
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho rotulo="Reativação" titulo="WhatsApp do SDR" /></CabecalhoFixo><AreaRolagem>
      <div className="card p-4 mt-3">
        <p className="text-[13px] font-bold">Números dedicados ao SDR (até 2)</p>
        <p className="help mt-1">Use chips só para o SDR, diferentes dos números do FilaPro (o mesmo número não pode estar nos dois). Com os 2 conectados, os primeiros contatos se alternam entre eles; cada lead continua sempre no número que falou com ele primeiro. Se um número cair, os contatos novos saem pelo outro e os leads do número caído esperam ele voltar. O WhatsApp 2 é opcional.</p>
      </div>
      <div className="mt-3" data-testid="conexao-sdr">
        <ConexaoWhatsapp alvo="sdr" titulo="WhatsApp 1" inicial={await lerEstado(`sdr-${u.empresaId}`)} semAjuda />
      </div>
      <div className="mt-3" data-testid="conexao-sdr2">
        <ConexaoWhatsapp alvo="sdr2" titulo="WhatsApp 2 (opcional)" inicial={await lerEstado(`sdr2-${u.empresaId}`)} semAjuda />
      </div>
    </AreaRolagem></PaginaFixa>
  );
}
