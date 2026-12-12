// Ficha do lead do SDR (decisão #268): dados, histórico da conversa da IA (só leitura), "Abrir no WhatsApp" e resultado (Comprou / Sem interesse).
import Link from "next/link";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import { notFound } from "next/navigation";
import { prisma } from "@filapro/db";
import { protegerTela } from "@/lib/auth/tela";
import { acessoDaSessao } from "@/lib/auth/acesso";
import { ehDonoDaConta } from "@/lib/upgrade";
import Cabecalho from "@/components/app/Cabecalho";
import { formatarTelefone } from "@/lib/telefone";
import { ROTULO_STATUS_SDR, COR_STATUS_SDR, linkWhatsapp, podeMarcar } from "@/lib/sdr-leads-status";
import BotoesResultado from "./BotoesResultado";
import { Marcas } from "@/components/app/MarcasEntrega";
import AudioSdr from "./AudioSdr";

export const dynamic = "force-dynamic";

export default async function FichaLeadSdr({ params }: { params: Promise<{ id: string }> }) {
  const sessao = await protegerTela();
  const u = sessao.usuario;
  if (!acessoDaSessao(sessao).sdr || !u.empresaId) notFound();
  const { id } = await params;
  const dono = ehDonoDaConta(u);
  const lead = await prisma.sdrLead.findFirst({
    where: { id, empresaId: u.empresaId, ...(dono ? {} : { usuarioId: u.id }) },
    include: { sdrAcao: { select: { nome: true } }, usuario: { select: { nome: true } }, conversas: { orderBy: { enviadoEm: "asc" }, take: 500 } },
  });
  if (!lead) notFound();
  const c = COR_STATUS_SDR[lead.status]!;
  const base = { dono, meuLead: lead.usuarioId === u.id, status: lead.status, resultadoManual: !!lead.resultadoEm };
  const pode = { comprou: podeMarcar(base, "COMPROU"), semInteresse: podeMarcar(base, "SEM_INTERESSE"), desfazer: podeMarcar(base, "DESFAZER") };
  const tel = /^\d{10,15}$/.test(lead.telefone) ? formatarTelefone(lead.telefone) : lead.telefone;
  const hora = (d: Date) => d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho rotulo="Reativação" titulo={lead.nome || "(sem nome)"} /></CabecalhoFixo><AreaRolagem>
      <div className="mt-2"><Link href="/sdr/leads" className="underline text-[12.5px]">← Voltar aos leads</Link></div>
      <div className="card p-4 mt-3" data-testid="ficha-sdr-lead">
        <div className="flex flex-wrap items-center gap-2">
          <span className="chip" style={{ background: c.bg, color: c.fg }} data-testid="ficha-status">{ROTULO_STATUS_SDR[lead.status]}</span>
          <b className="text-[14px]">{tel}</b>
          <a className="btn-primary" href={linkWhatsapp(lead.telefone)} target="_blank" rel="noopener noreferrer" data-testid="abrir-whatsapp">Abrir no WhatsApp</a>
        </div>
        <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-1 mt-3 text-[12.5px]">
          <div><dt className="help inline">Ação: </dt><dd className="inline font-bold">{lead.sdrAcao.nome}</dd></div>
          <div><dt className="help inline">WhatsApp do SDR: </dt><dd className="inline font-bold" data-testid="lead-whatsapp-sdr">{lead.sessaoId?.startsWith("sdr2-") ? "WhatsApp 2" : "WhatsApp 1"}</dd></div>
          <div><dt className="help inline">Responsável: </dt><dd className="inline font-bold">{lead.usuario.nome}</dd></div>
          {lead.produtoOrigem && <div><dt className="help inline">Produto de origem: </dt><dd className="inline font-bold">{lead.produtoOrigem}</dd></div>}
          {lead.motivoNaoFechamento && <div><dt className="help inline">Motivo de não fechamento: </dt><dd className="inline font-bold">{lead.motivoNaoFechamento}</dd></div>}
          {lead.interessadoEm && <div><dt className="help inline">Interessado em: </dt><dd className="inline font-bold">{hora(lead.interessadoEm)}</dd></div>}
          {lead.resultadoEm && <div><dt className="help inline">Resultado marcado em: </dt><dd className="inline font-bold">{hora(lead.resultadoEm)}</dd></div>}
          {lead.observacao && <div className="sm:col-span-2"><dt className="help inline">Observação: </dt><dd className="inline">{lead.observacao}</dd></div>}
        </dl>
        <BotoesResultado id={lead.id} pode={pode} />
      </div>
      <div className="card p-4 mt-3" data-testid="historico-sdr-lead">
        <h2 className="font-display font-extrabold text-[16px]">Conversa da IA com o lead</h2>
        <p className="help">Só leitura. Depois que o lead fica interessado, a IA para e quem atende é você, pelo seu WhatsApp.</p>
        {lead.conversas.length === 0 ? <p className="help mt-2">Ainda não há mensagens.</p> : (
          // Balões no estilo do WhatsApp (decisão #289): lead em branco à esquerda, IA em verde à direita, hora e marcas de entrega
          <ul className="mt-3 grid gap-1.5 p-3 wa-papel" data-testid="papel-sdr">
            {lead.conversas.map((m) => (
              <li key={m.id} className={`max-w-[85%] rounded-lg px-2.5 py-1.5 text-[13px] shadow-sm ${m.remetente === "CLIENTE" ? "wa-lead justify-self-start" : "wa-eu justify-self-end"}`}
                data-testid="msg-sdr" data-de={m.remetente}>
                {m.remetente !== "CLIENTE" && <div className="text-[10px] font-bold" style={{ color: "var(--primary-dark)" }}>{m.remetente === "IA" ? "IA" : "Sistema"}</div>}
                {m.tipo === "audio" ? (
                  <AudioSdr id={m.id} arquivoId={m.arquivoId} voz={m.voz} seg={m.audioSeg} ouvido={!!m.ouvidoEm} inicial={(lead.nome.trim().charAt(0) || "👤").toUpperCase()} />
                ) : <div className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.mensagem}</div>}
                <div className="text-[10px] text-right mt-0.5" style={{ color: "#667781" }} data-testid="hora-sdr">{hora(m.enviadoEm)}{m.remetente !== "CLIENTE" && <Marcas n={m.entrega} />}</div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </AreaRolagem></PaginaFixa>
  );
}
