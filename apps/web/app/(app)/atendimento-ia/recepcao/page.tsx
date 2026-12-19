// Atendimento IA > Recepção (decisão #452): uma recepcionista para a conta toda. Ela se apresenta, descobre o produto e passa a conversa
// para o atendimento do produto. O script dela é o "Script de atendimento" de antes (que ficava no menu ⋮ do Conversas IA).
import { redirect } from "next/navigation";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import Cabecalho from "@/components/app/Cabecalho";
import { prisma, Cargo } from "@filapro/db";
import { atorEmpresaIA } from "@/lib/empresa-ia";
import { protegerTela } from "@/lib/auth/tela";
import { MAX_SCRIPT_ATENDIMENTO } from "@/lib/script-atendimento";
import { MAX_COMO_QUALIFICAR, sugestaoQualificar } from "@/lib/sugestao-qualificar";
import { salvarScriptPadraoConversas } from "../../conversas/actions";
import { salvarScriptRecepcao, voltarScriptRecepcao } from "../actions";
import EditorScript from "../EditorScript";
import ComoQualificar from "./ComoQualificar";

export const dynamic = "force-dynamic";

/** Um passo do desenho "Como a conversa anda" */
function Passo({ titulo, texto, destaque = false }: { titulo: string; texto: string; destaque?: boolean }) {
  return (
    <div className="rounded-xl p-2.5 min-w-0 flex-1 basis-[150px]" style={{ border: `1px solid ${destaque ? "var(--primary)" : "var(--border)"}`, background: "var(--surface)" }}>
      <div className="font-extrabold text-[13px] [overflow-wrap:anywhere]">{titulo}</div>
      <div className="text-[11px] mt-0.5 [overflow-wrap:anywhere]" style={{ color: "var(--muted)" }}>{texto}</div>
    </div>
  );
}
const Seta = () => <span className="hidden md:inline self-center font-black" style={{ color: "var(--muted-2)" }} aria-hidden="true">→</span>;

export default async function RecepcaoPage() {
  await protegerTela("/atendimento-ia/recepcao");
  const a = await atorEmpresaIA().catch(() => null);
  if (!a) redirect("/dashboard");
  const f = a.ficha;
  const superAdmin = a.u.cargo === Cargo.SUPERADMIN;
  const [produtos, config] = await Promise.all([
    prisma.produto.count({ where: { fichaId: f.id } }),
    a.podeEditar ? prisma.configVenda.findUnique({ where: { id: "config" }, select: { scriptPadraoAtendimento: true } }) : null,
  ]);
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho
        rotulo="Atendimento IA • Recepção"
        titulo="Recepção"
        descricao="Quem é a atendente, como ela se apresenta e como descobre o que o lead procura. O resto vem do script de cada produto."
      /></CabecalhoFixo><AreaRolagem>
      <div className="card p-4 mt-3" data-testid="fluxo-recepcao">
        <h2 className="font-display font-extrabold text-[16px]">Como a conversa anda</h2>
        <div className="flex flex-col md:flex-row gap-2 mt-3">
          <Passo titulo="Lead chega" texto="campanha, anúncio ou mensagem direta" />
          <Seta />
          <Passo titulo="Recepção" texto="este script" destaque />
          <Seta />
          <Passo titulo="Identifica o produto" texto="campanha, anúncio, nome, sigla ou apelido" />
          <Seta />
          <Passo titulo="Atendimento do produto" texto="script, materiais e arquivos só dele" />
        </div>
        <p className="help mt-2">
          {produtos === 0
            ? "Você ainda não tem produtos: a IA atende só com este script e a ficha, como antes. Cadastre os produtos em Atendimento IA > Produtos."
            : produtos === 1
              ? "Sua conta tem 1 produto: o lead vai direto ao atendimento dele, sem passar pela recepção."
              : "Se o lead mudar de produto no meio da conversa, o atendimento troca e a troca fica registrada na conversa."}
          {" "}A mesma pessoa atende do começo ao fim: o nome e a apresentação vêm daqui.
        </p>
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 mt-3 items-start">
        <EditorScript
          id="script-recepcao" testid="script-recepcao" titulo="Script da recepção" rotulo={`Texto (até ${MAX_SCRIPT_ATENDIMENTO.toLocaleString("pt-BR")} letras)`}
          selo={f.scriptAtendimento.trim() ? <span className="chip" style={{ background: "var(--primary-soft)", color: "var(--primary-dark)" }}>em uso</span> : <span className="chip" style={{ background: "#fff7e0", color: "#8a5a00" }}>vazio</span>}
          inicial={f.scriptAtendimento} max={MAX_SCRIPT_ATENDIMENTO} podeEditar={a.podeEditar} temAnterior={!!f.scriptAtendimentoAnterior.trim()}
          placeholder="Ex.: Você é a Camila, da empresa. Cumprimente pelo nome quando souber. Pergunte o que a pessoa procura, uma pergunta por vez. Não fale de preço nem de prazo: isso é com o atendimento do produto."
          ajuda={<>Antes era o “Script de atendimento” do menu ⋮ de Conversas IA: o texto foi trazido para cá. Produto sem script próprio usa este texto.</>}
          salvar={salvarScriptRecepcao} voltar={voltarScriptRecepcao}
          padrao={a.podeEditar ? config?.scriptPadraoAtendimento ?? "" : undefined}
          definirPadrao={superAdmin ? salvarScriptPadraoConversas : undefined}
        />
        <div className="card p-4 min-w-0">
          <h2 className="font-display font-extrabold text-[16px]">Como qualificar o lead</h2>
          <div className="mt-2">
            <ComoQualificar inicial={f.comoQualificar} max={MAX_COMO_QUALIFICAR} sugestao={a.podeEditar ? await sugestaoQualificar() : ""} podeEditar={a.podeEditar} />
          </div>
          <h2 className="font-display font-extrabold text-[16px] mt-4">Quando nenhum produto serve</h2>
          <p className="text-[12px] mt-1 leading-relaxed" style={{ color: "var(--muted)" }} data-testid="nenhum-produto-serve">
            A recepcionista pergunta o que o lead procura, a região e a faixa de valor, e diz que um consultor vai entrar em contato.
            Você recebe o aviso <b>Lead sem produto</b> (uma vez por lead; liga e desliga em Avisos).
          </p>
        </div>
      </div>
    </AreaRolagem></PaginaFixa>
  );
}
