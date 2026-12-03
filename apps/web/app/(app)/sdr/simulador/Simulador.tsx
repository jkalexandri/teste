"use client";

// Simulador do SDR: conversa estilo WhatsApp que fica só na tela (nada é gravado e nada vai para o WhatsApp real).
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import type { EstadoSdr, MensagemSdr, OpcaoSdr } from "@filapro/ia/src/sdr";
import { aprovarScript, simular } from "./actions";

type S = { id: string; nome: string; status: "ATIVO" | "INATIVO" | "ARQUIVADO"; produtoOrigem: string };
const INICIAL: EstadoSdr = { passoAtual: 0, totalPassos: 0, opcaoAtual: 0, ultimaPergunta: "", ultimaRespostaCliente: "", status: "EM_CONVERSA" };
const OPCAO_VAZIA: OpcaoSdr = { nomeEmpreendimento: "", valor: "", regiao: "", diferencial: "" };
const STATUS_TXT = { EM_CONVERSA: "Em conversa", INTERESSADO: "Interessado", SEM_INTERESSE: "Sem interesse" } as const;

export default function Simulador({ scripts, inicial }: { scripts: S[]; inicial: string }) {
  const toast = useToast();
  const router = useRouter();
  const [scriptId, setScriptId] = useState(inicial);
  const [lead, setLead] = useState({ nome: "", produtoOrigem: "", motivoNaoFechamento: "" });
  const [opcoes, setOpcoes] = useState<OpcaoSdr[]>([]);
  const [msgs, setMsgs] = useState<MensagemSdr[]>([]);
  const [estado, setEstado] = useState<EstadoSdr>(INICIAL);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [dia, setDia] = useState(0);
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [testou, setTestou] = useState(false);
  const fim = useRef<HTMLDivElement>(null);
  useEffect(() => { fim.current?.scrollIntoView({ block: "nearest" }); }, [msgs, ocupado]);

  const script = scripts.find((s) => s.id === scriptId);
  const iniciou = msgs.length > 0;

  function exemplo() {
    setLead({ nome: "Carlos Silva", produtoOrigem: script?.produtoOrigem || "Apartamento", motivoNaoFechamento: "Achou o valor alto" });
    setOpcoes([
      { nomeEmpreendimento: "Residencial Aurora", valor: "R$ 420.000", regiao: "Zona Sul", diferencial: "Varanda gourmet" },
      { nomeEmpreendimento: "Edifício Horizonte", valor: "R$ 510.000", regiao: "Centro", diferencial: "Perto do metrô" },
      { nomeEmpreendimento: "Parque das Palmeiras", valor: "R$ 380.000", regiao: "Zona Norte", diferencial: "Lazer completo" },
    ]);
  }

  function reiniciar() { setMsgs([]); setEstado(INICIAL); setAvisos([]); setDia(0); setTexto(""); setTestou(false); }

  // Uma rodada: manda o histórico para a IA e mostra a resposta
  async function rodada(historico: MensagemSdr[], diaAtual: number) {
    setOcupado(true);
    const r = await simular({ scriptId, lead: { ...lead, nome: lead.nome.trim() || "Cliente" }, opcoes: opcoes.filter((o) => o.nomeEmpreendimento.trim()), estado, mensagens: historico, diaAtual });
    setOcupado(false);
    if (!r.ok) { toast(r.mensagem, "erro"); setMsgs(historico); return; }
    setMsgs([...historico, { autor: "IA", texto: r.resposta, dia: diaAtual }]);
    setEstado(r.estado);
    setAvisos(r.avisos);
    setTestou(true);
  }

  const iniciar = () => rodada([], 0);
  function enviar(e: React.FormEvent) {
    e.preventDefault();
    const t = texto.trim();
    if (!t || ocupado) return;
    setTexto("");
    const h = [...msgs, { autor: "CLIENTE" as const, texto: t, dia }];
    setMsgs(h);
    void rodada(h, dia);
  }

  async function aprovar() {
    const r = await aprovarScript(scriptId);
    toast(r.mensagem, r.ok ? "ok" : "erro");
    if (r.ok) router.refresh();
  }

  if (scripts.length === 0) return <div className="card p-4 mt-3"><p className="help">Crie um script na tela “Scripts” para poder testar.</p></div>;

  const setOpcao = (i: number, campo: keyof OpcaoSdr, v: string) => setOpcoes(opcoes.map((o, j) => (j === i ? { ...o, [campo]: v } : o)));

  return (
    <div className="grid gap-3 mt-3 lg:grid-cols-[1fr_320px]" data-testid="simulador">
      <div className="card p-3 flex flex-col" style={{ minHeight: 520 }}>
        <div className="flex flex-wrap items-center gap-2 mb-2">
          <select className="input !w-auto" value={scriptId} disabled={iniciou} onChange={(e) => setScriptId(e.target.value)} data-testid="sel-script">
            {scripts.map((s) => <option key={s.id} value={s.id}>{s.nome} ({s.status === "ATIVO" ? "ativo" : "inativo"})</option>)}
          </select>
          <span className="help">Teste: nada é enviado ao WhatsApp e a conversa não é salva.</span>
        </div>
        <div className="flex-1 rounded-[12px] p-3 overflow-y-auto" style={{ background: "#e5ddd5", minHeight: 360, maxHeight: 520 }} data-testid="chat">
          {!iniciou && !ocupado && <p className="text-[12px] text-center text-black/60">Preencha o lead de teste e clique em “Iniciar teste”.</p>}
          {msgs.map((m, i) => (
            <div key={i}>
              {(i === 0 || msgs[i - 1]!.dia !== m.dia) && m.dia > 0 && <p className="text-center text-[11px] text-black/50 my-1">— Dia {m.dia + 1} —</p>}
              <div className={`flex ${m.autor === "IA" ? "justify-start" : "justify-end"} my-1`}>
                <div className="max-w-[80%] rounded-[10px] px-3 py-1.5 text-[13px] whitespace-pre-wrap text-black" style={{ background: m.autor === "IA" ? "#fff" : "#d9fdd3" }} data-testid={m.autor === "IA" ? "msg-ia" : "msg-cliente"}>{m.texto}</div>
              </div>
            </div>
          ))}
          {ocupado && <p className="text-[12px] text-black/60 my-1">digitando…</p>}
          <div ref={fim} />
        </div>
        {avisos.length > 0 && (
          <ul className="mt-2 text-[11.5px] rounded-[10px] p-2 border border-amber-400/60 bg-amber-400/10" data-testid="avisos">
            <li className="font-bold">Atenção — a resposta saiu do combinado:</li>
            {avisos.map((a, i) => <li key={i}>• {a}</li>)}
          </ul>
        )}
        {!iniciou ? (
          <div className="flex gap-2 mt-2">
            <button className="btn-primary" disabled={ocupado || !lead.nome.trim()} onClick={iniciar} data-testid="iniciar">{ocupado ? "Iniciando…" : "Iniciar teste"}</button>
            {!lead.nome.trim() && <span className="help self-center">Informe pelo menos o nome do lead de teste.</span>}
          </div>
        ) : (
          <form onSubmit={enviar} className="flex gap-2 mt-2">
            <input className="input" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Responda como o cliente…" disabled={ocupado} data-testid="msg-campo" />
            <button className="btn-primary" disabled={ocupado || !texto.trim()} data-testid="enviar">Enviar</button>
          </form>
        )}
        {iniciou && (
          <div className="flex flex-wrap gap-2 mt-2">
            <button className="btn-ghost" onClick={() => setDia(dia + 1)} disabled={ocupado} data-testid="outro-dia">Simular outro dia (hoje: dia {dia + 1})</button>
            <button className="btn-ghost" onClick={reiniciar} disabled={ocupado} data-testid="reiniciar">Reiniciar teste</button>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <div className="card p-3" data-testid="painel">
          <h3 className="font-display font-bold text-[13px]">Andamento</h3>
          <dl className="text-[12px] mt-1 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
            <dt className="text-[var(--muted)]">Passo</dt><dd data-testid="p-passo">{estado.passoAtual ? `${estado.passoAtual} de ${estado.totalPassos || "?"}` : "—"}</dd>
            <dt className="text-[var(--muted)]">Opção</dt><dd data-testid="p-opcao">{estado.opcaoAtual ? `${estado.opcaoAtual}` : "—"}</dd>
            <dt className="text-[var(--muted)]">Última pergunta</dt><dd>{estado.ultimaPergunta || "—"}</dd>
            <dt className="text-[var(--muted)]">Status</dt><dd data-testid="p-status">{STATUS_TXT[estado.status]}</dd>
          </dl>
          <button className="btn-primary w-full mt-3" disabled={!testou || script?.status === "ARQUIVADO"} onClick={aprovar} data-testid="aprovar">{script?.status === "ATIVO" ? "Aprovar de novo" : "Aprovar script"}</button>
          <p className="help mt-1">{testou ? "Aprovar deixa o script ATIVO para criar Ações." : "Faça pelo menos 1 conversa de teste para aprovar."}</p>
        </div>

        <div className="card p-3">
          <div className="flex items-center justify-between"><h3 className="font-display font-bold text-[13px]">Lead de teste</h3><button className="btn-ghost" onClick={exemplo} disabled={iniciou} data-testid="exemplo">Preencher exemplo</button></div>
          <div className="grid gap-1.5 mt-2">
            <input className="input" placeholder="Nome do lead" value={lead.nome} disabled={iniciou} maxLength={80} onChange={(e) => setLead({ ...lead, nome: e.target.value })} data-testid="lead-nome" />
            <input className="input" placeholder="Produto de origem" value={lead.produtoOrigem} disabled={iniciou} maxLength={120} onChange={(e) => setLead({ ...lead, produtoOrigem: e.target.value })} />
            <input className="input" placeholder="Motivo de não fechar" value={lead.motivoNaoFechamento} disabled={iniciou} maxLength={120} onChange={(e) => setLead({ ...lead, motivoNaoFechamento: e.target.value })} />
          </div>
          <h3 className="font-display font-bold text-[13px] mt-3">Opções de teste ({opcoes.length}/5)</h3>
          {opcoes.map((o, i) => (
            <div key={i} className="grid grid-cols-2 gap-1.5 mt-1.5 border-t border-[var(--border)] pt-1.5">
              <input className="input col-span-2" placeholder={`Empreendimento ${i + 1}`} value={o.nomeEmpreendimento} disabled={iniciou} maxLength={120} onChange={(e) => setOpcao(i, "nomeEmpreendimento", e.target.value)} />
              <input className="input" placeholder="Valor" value={o.valor} disabled={iniciou} maxLength={60} onChange={(e) => setOpcao(i, "valor", e.target.value)} />
              <input className="input" placeholder="Região" value={o.regiao} disabled={iniciou} maxLength={120} onChange={(e) => setOpcao(i, "regiao", e.target.value)} />
              <input className="input col-span-2" placeholder="Diferencial" value={o.diferencial} disabled={iniciou} maxLength={200} onChange={(e) => setOpcao(i, "diferencial", e.target.value)} />
              {!iniciou && <button className="btn-ghost col-span-2" onClick={() => setOpcoes(opcoes.filter((_, j) => j !== i))}>Remover</button>}
            </div>
          ))}
          {!iniciou && opcoes.length < 5 && <button className="btn-ghost mt-2" onClick={() => setOpcoes([...opcoes, { ...OPCAO_VAZIA }])} data-testid="add-opcao">+ Adicionar opção</button>}
        </div>
      </div>
    </div>
  );
}
