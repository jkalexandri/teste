"use client";

// Assistente de Nova Ação do SDR (4 passos). Cada "Avançar" grava no banco; voltar de passo não perde nada.
import { MAX_MENSAGEM_CONSULTOR, MENSAGEM_CONSULTOR_PADRAO } from "@/lib/sdr-mensagem-consultor";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { formatarTelefone } from "@/lib/telefone";
import { adicionarManual, importarPlanilha, removerLead, salvarConfig, salvarOpcoes, salvarPasso1 } from "../actions";
import { buscarSemRetorno, transferirParaAcao, type LeadSemRetorno } from "../transferencia";

type Script = { id: string; nome: string; produtoOrigem: string; conteudoScript: string };
type Acao = { id: string; nome: string; sdrScriptId: string; produtoOrigem: string; objetivo: string; nomeAtendenteIA: string; mensagemConsultor: string; horarioInicio: string; horarioFim: string; intervaloMinSeg: number; intervaloMaxSeg: number };
type Lead = { id: string; nome: string; telefone: string; produtoOrigem: string; dataEntrada: string | null; motivoNaoFechamento: string; origem: string };
type Opcao = { nomeEmpreendimento: string; valor: string; regiao: string; metragem: string; tipologia: string; finalidade: string; diferencial: string; link: string };
type Erro = { linha: number; nome: string; telefone: string; motivo: string };

const VAZIA: Opcao = { nomeEmpreendimento: "", valor: "", regiao: "", metragem: "", tipologia: "", finalidade: "", diferencial: "", link: "" };
const TITULOS = ["Script e produto", "Leads", "Opções", "Envio"];
const ORIGEM = { PLANILHA: "Planilha", MANUAL: "Manual", FILAPRO: "FilaPro" } as Record<string, string>;

/** Coloca as barras sozinho enquanto digita: 11102026 → 11/10/2026 (aceita apagar). */
function mascaraData(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 8);
  return d.length <= 2 ? d : d.length <= 4 ? `${d.slice(0, 2)}/${d.slice(2)}` : `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

export default function Assistente({ scripts, passoInicial, acao, totalLeads, leads, opcoes }: { scripts: Script[]; passoInicial: number; acao: Acao | null; totalLeads: number; leads: Lead[]; opcoes: Opcao[] }) {
  const toast = useToast();
  const router = useRouter();
  const [passo, setPasso] = useState(passoInicial);
  const [acaoId, setAcaoId] = useState(acao?.id ?? "");
  const [ocupado, setOcupado] = useState(false);
  // Passo 1
  const [nome, setNome] = useState(acao?.nome ?? "");
  const [scriptId, setScriptId] = useState(acao?.sdrScriptId ?? scripts[0]?.id ?? "");
  const [produto, setProduto] = useState(acao?.produtoOrigem ?? scripts[0]?.produtoOrigem ?? "");
  // Passo 2
  const [aba, setAba] = useState<"planilha" | "manual" | "filapro">("planilha");
  const [erros, setErros] = useState<Erro[]>([]);
  const arquivo = useRef<HTMLInputElement>(null);
  const [man, setMan] = useState({ nome: "", telefone: "", produtoOrigem: "", dataEntrada: "", motivoNaoFechamento: "" });
  const [colado, setColado] = useState("");
  const [dias, setDias] = useState(7);
  const [sem, setSem] = useState<{ leads: LeadSemRetorno[]; total: number } | null>(null);
  const [marcados, setMarcados] = useState<string[]>([]);
  // Passo 3
  const [ops, setOps] = useState<Opcao[]>(() => Array.from({ length: 5 }, (_, i) => opcoes[i] ?? { ...VAZIA }));
  // Passo 4
  const [cfg, setCfg] = useState({
    mensagemConsultor: acao?.mensagemConsultor || MENSAGEM_CONSULTOR_PADRAO,
    nomeAtendenteIA: acao?.nomeAtendenteIA ?? "", objetivo: acao?.objetivo ?? "REATIVAR", horarioInicio: acao?.horarioInicio ?? "09:00", horarioFim: acao?.horarioFim ?? "19:00",
    intervaloMinSeg: acao?.intervaloMinSeg ?? 40, intervaloMaxSeg: acao?.intervaloMaxSeg ?? 120
  });

  const script = scripts.find((s) => s.id === scriptId);
  const ir = (p: number, id = acaoId) => { setPasso(p); router.replace(`/sdr/acoes/nova?acao=${id}&passo=${p}`); };
  async function exec<T extends { ok: boolean; mensagem: string }>(f: () => Promise<T>) { setOcupado(true); const r = await f(); setOcupado(false); toast(r.mensagem, r.ok ? "ok" : "erro"); return r; }

  if (scripts.length === 0) return <div className="card p-4 mt-3" data-testid="sem-script"><p className="text-[13px] font-bold">Nenhum script ativo.</p><p className="help mt-1">Para criar uma Ação você precisa de um script <b>ativo</b>. Cadastre e teste um em <Link className="underline" href="/sdr/scripts">Scripts</Link>, e aprove-o no Simulador.</p></div>;

  async function avancar1(e: React.FormEvent) {
    e.preventDefault();
    const r = await exec(() => salvarPasso1({ acaoId: acaoId || undefined, nome, scriptId, produtoOrigem: produto }));
    if (r.ok && r.id) { setAcaoId(r.id); ir(2, r.id); }
  }
  async function aposLeads(r: { ok: boolean; erros?: Erro[] }) { if (r.ok) { setErros(r.erros ?? []); router.refresh(); } else if (r.erros) setErros(r.erros); }
  async function enviarPlanilha(e: React.FormEvent) {
    e.preventDefault();
    const f = arquivo.current?.files?.[0];
    if (!f) return toast("Escolha um arquivo .xlsx ou .csv.", "erro");
    const fd = new FormData(); fd.set("acaoId", acaoId); fd.set("arquivo", f);
    aposLeads(await exec(() => importarPlanilha(fd)));
    if (arquivo.current) arquivo.current.value = "";
  }
  async function addManual(e: React.FormEvent) {
    e.preventDefault();
    const r = await exec(() => adicionarManual(acaoId, man));
    aposLeads(r);
    if (r.ok) setMan({ nome: "", telefone: "", produtoOrigem: "", dataEntrada: "", motivoNaoFechamento: "" });
  }
  async function addColado() { const r = await exec(() => adicionarManual(acaoId, { colado })); aposLeads(r); if (r.ok) setColado(""); }
  async function buscar() { const r = await buscarSemRetorno(dias); setSem({ leads: r.leads, total: r.total }); setMarcados([]); }
  async function transferir() { const r = await exec(() => transferirParaAcao(acaoId, marcados, dias)); if (r.ok) { setSem(null); setMarcados([]); router.refresh(); } }
  async function tirar(id: string) { const r = await exec(() => removerLead(acaoId, id)); if (r.ok) router.refresh(); }

  async function avancar3() { const r = await exec(() => salvarOpcoes(acaoId, ops, true)); if (r.ok) ir(4); }
  async function rascunho3() { await exec(() => salvarOpcoes(acaoId, ops, false)); }
  const duplicar = (i: number) => { const proxima = ops.findIndex((o, j) => j > i && !o.nomeEmpreendimento); const alvo = proxima >= 0 ? proxima : ops.findIndex((o, j) => j !== i && !o.nomeEmpreendimento); if (alvo < 0) return toast("Todas as opções já estão preenchidas.", "erro"); setOps(ops.map((o, j) => (j === alvo ? { ...ops[i]!, nomeEmpreendimento: `${ops[i]!.nomeEmpreendimento} (cópia)` } : o))); };
  const setOp = (i: number, k: keyof Opcao, v: string) => setOps(ops.map((o, j) => (j === i ? { ...o, [k]: v } : o)));

  async function salvar4(iniciar: boolean) {
    if (iniciar && !confirm("Iniciar a Ação? Depois de iniciada ela não pode mais ser editada.")) return;
    const r = await exec(() => salvarConfig(acaoId, cfg, iniciar));
    if (r.ok && iniciar) router.push("/sdr/acoes");
  }

  return (
    <div className="mt-3" data-testid="assistente">
      <ol className="flex flex-wrap gap-2 mb-3 text-[12px]">
        {TITULOS.map((t, i) => (
          <li key={t}><button className={passo === i + 1 ? "btn-primary" : "btn-ghost"} disabled={!acaoId && i > 0} onClick={() => ir(i + 1)} data-testid={`passo-${i + 1}`}>{i + 1}. {t}</button></li>
        ))}
      </ol>

      {passo === 1 && (
        <form onSubmit={avancar1} className="card p-4" data-testid="form-passo1">
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="sm:col-span-2"><label className="label" htmlFor="a-nome">Nome da Ação *</label><input id="a-nome" className="input" value={nome} maxLength={120} onChange={(e) => setNome(e.target.value)} /></div>
            <div><label className="label" htmlFor="a-script">Script SDR (só os ativos) *</label>
              <select id="a-script" className="input" value={scriptId} onChange={(e) => { setScriptId(e.target.value); const s = scripts.find((x) => x.id === e.target.value); if (s?.produtoOrigem) setProduto(s.produtoOrigem); }}>
                {scripts.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
              </select></div>
            <div><label className="label" htmlFor="a-prod">Produto de origem *</label><input id="a-prod" className="input" value={produto} maxLength={120} onChange={(e) => setProduto(e.target.value)} /></div>
          </div>
          <label className="label mt-3">Prévia do script (somente leitura)</label>
          <textarea className="input" readOnly rows={10} value={script?.conteudoScript ?? ""} data-testid="previa-script" />
          <div className="mt-3"><button className="btn-primary" disabled={ocupado} data-testid="avancar-1">{ocupado ? "Salvando…" : "Salvar e avançar"}</button></div>
        </form>
      )}

      {passo === 2 && (
        <div className="grid gap-3" data-testid="passo2">
          <div className="card p-4">
            <div className="flex flex-wrap gap-2 mb-3">
              {([["planilha", "Importar planilha"], ["manual", "Manual"], ["filapro", "Do FilaPro (sem retorno)"]] as const).map(([k, t]) => <button key={k} className={aba === k ? "btn-primary" : "btn-ghost"} onClick={() => setAba(k)} data-testid={`aba-${k}`}>{t}</button>)}
            </div>
            {aba === "planilha" && (
              <form onSubmit={enviarPlanilha}>
                <p className="mb-2"><a className="btn-ghost" href="/modelos/modelo-leads-sdr.csv" download="modelo-leads-sdr.csv" data-testid="baixar-modelo">⬇ Baixar modelo da planilha</a> <span className="help">Abra no Excel, apague as 2 linhas de exemplo e cole os seus leads.</span></p>
                <p className="help mb-2">Planilha .xlsx ou .csv com as colunas <b>Nome, Telefone, Produto de Origem, Data de Entrada, Motivo de Não Fechamento</b>. Só o telefone é obrigatório (com DDD). Linhas inválidas ou repetidas não são importadas e aparecem na lista de erros.</p>
                <input ref={arquivo} type="file" accept=".xlsx,.csv,text/csv" className="input" data-testid="arquivo" />
                <button className="btn-primary mt-2" disabled={ocupado} data-testid="importar">{ocupado ? "Importando…" : "Importar leads"}</button>
              </form>
            )}
            {aba === "manual" && (
              <div className="grid gap-3">
                <form onSubmit={addManual} className="grid gap-2 sm:grid-cols-2">
                  <input className="input" placeholder="Nome" value={man.nome} onChange={(e) => setMan({ ...man, nome: e.target.value })} data-testid="m-nome" />
                  <input className="input" placeholder="Telefone com DDD *" value={man.telefone} onChange={(e) => setMan({ ...man, telefone: e.target.value })} data-testid="m-tel" />
                  <input className="input" placeholder="Produto de origem (vazio = o da Ação)" value={man.produtoOrigem} onChange={(e) => setMan({ ...man, produtoOrigem: e.target.value })} />
                  <input className="input" placeholder="Data de entrada (dd/mm/aaaa)" value={man.dataEntrada} inputMode="numeric" maxLength={10} data-testid="man-data" onChange={(e) => setMan({ ...man, dataEntrada: mascaraData(e.target.value) })} />
                  <input className="input sm:col-span-2" placeholder="Motivo de não fechamento" value={man.motivoNaoFechamento} onChange={(e) => setMan({ ...man, motivoNaoFechamento: e.target.value })} />
                  <div className="sm:col-span-2"><button className="btn-primary" disabled={ocupado} data-testid="m-add">Adicionar lead</button></div>
                </form>
                <div><label className="label">Ou cole vários (um por linha: "Nome; telefone")</label>
                  <textarea className="input" rows={4} value={colado} onChange={(e) => setColado(e.target.value)} data-testid="m-colado" />
                  <button className="btn-ghost mt-2" disabled={ocupado || !colado.trim()} onClick={addColado} data-testid="m-colar">Adicionar colados</button></div>
              </div>
            )}
            {aba === "filapro" && (
              <div>
                <p className="help mb-2">Leads do FilaPro que <b>receberam mensagem de campanha, nunca responderam</b>, não pediram para sair e não compraram. Ao transferir, o lead <b>sai do FilaPro</b> (fica inativo lá) e passa a ser atendido pelo SDR.</p>
                <div className="flex flex-wrap items-end gap-2">
                  <div><label className="label" htmlFor="dias">Último envio há pelo menos (dias)</label><input id="dias" type="number" min={1} max={365} className="input !w-28" value={dias} onChange={(e) => setDias(Number(e.target.value))} /></div>
                  <button className="btn-ghost" onClick={buscar} data-testid="buscar-sem-retorno">Buscar</button>
                </div>
                {sem && (
                  <div className="mt-3" data-testid="sem-retorno">
                    <p className="help mb-1">{sem.total} lead(s) encontrado(s){sem.total > sem.leads.length ? ` (mostrando ${sem.leads.length})` : ""}.</p>
                    {sem.leads.length > 0 && <>
                      <label className="help flex items-center gap-1 mb-1"><input type="checkbox" checked={marcados.length === sem.leads.length} onChange={(e) => setMarcados(e.target.checked ? sem.leads.map((l) => l.id) : [])} /> Marcar todos</label>
                      <div className="max-h-64 overflow-y-auto border border-[var(--border)] rounded-[10px]">
                        {sem.leads.map((l) => (
                          <label key={l.id} className="flex items-center gap-2 px-2 py-1 text-[12.5px] border-b border-[var(--border)] last:border-0" data-testid="sr-linha">
                            <input type="checkbox" checked={marcados.includes(l.id)} onChange={(e) => setMarcados(e.target.checked ? [...marcados, l.id] : marcados.filter((x) => x !== l.id))} />
                            <b>{l.nome}</b> <span>{formatarTelefone(l.telefone)}</span> <span className="help ml-auto">{l.envios} envio(s) · último em {new Date(l.ultimoEnvio).toLocaleDateString("pt-BR")}</span>
                          </label>
                        ))}
                      </div>
                      <button className="btn-primary mt-2" disabled={ocupado || !marcados.length} onClick={transferir} data-testid="transferir">Transferir {marcados.length || ""} para esta Ação</button>
                    </>}
                  </div>
                )}
              </div>
            )}
          </div>

          {erros.length > 0 && (
            <div className="card p-3 border border-amber-400/60" data-testid="erros-importacao">
              <p className="text-[12.5px] font-bold">{erros.length} lead(s) não importado(s)</p>
              <ul className="text-[12px] max-h-40 overflow-y-auto mt-1">{erros.slice(0, 200).map((e, i) => <li key={i}>Linha {e.linha}: {e.nome || "(sem nome)"} · {e.telefone || "(vazio)"} — {e.motivo}</li>)}</ul>
            </div>
          )}

          <div className="card p-3 overflow-x-auto" data-testid="previa-leads">
            <p className="text-[12.5px] font-bold mb-1">Leads desta Ação: <span data-testid="total-leads">{totalLeads}</span>{totalLeads > leads.length ? ` (mostrando ${leads.length})` : ""}</p>
            {leads.length === 0 ? <p className="help">Nenhum lead ainda.</p> : (
              <table className="w-full text-[12px]">
                <thead><tr className="text-left text-[11px] text-[var(--muted)]"><th className="p-1">Nome</th><th className="p-1">Telefone</th><th className="p-1">Produto</th><th className="p-1">Entrada</th><th className="p-1">Motivo</th><th className="p-1">Origem</th><th /></tr></thead>
                <tbody>{leads.map((l) => (
                  <tr key={l.id} className="border-t border-[var(--border)]" data-testid="linha-lead">
                    <td className="p-1">{l.nome}</td><td className="p-1">{formatarTelefone(l.telefone)}</td><td className="p-1">{l.produtoOrigem}</td>
                    <td className="p-1">{l.dataEntrada ? new Date(l.dataEntrada).toLocaleDateString("pt-BR", { timeZone: "UTC" }) : "—"}</td><td className="p-1">{l.motivoNaoFechamento || "—"}</td><td className="p-1">{ORIGEM[l.origem] ?? l.origem}</td>
                    <td className="p-1"><button className="btn-ghost" disabled={ocupado} onClick={() => tirar(l.id)}>Remover</button></td>
                  </tr>))}</tbody>
              </table>
            )}
          </div>
          <div className="flex gap-2">
            <button className="btn-ghost" onClick={() => ir(1)}>← Voltar</button>
            <button className="btn-primary" disabled={totalLeads === 0} onClick={() => ir(3)} data-testid="avancar-2">Avançar</button>
            {totalLeads === 0 && <span className="help self-center">Adicione pelo menos 1 lead.</span>}
          </div>
        </div>
      )}

      {passo === 3 && (
        <div className="grid gap-3" data-testid="passo3">
          <p className="help">Cadastre de <b>1 a 5 opções</b> de imóvel (a Opção 1 é obrigatória; as outras são opcionais e podem ficar em branco). A IA apresenta uma por vez, na ordem. Nome e valor são obrigatórios em cada opção preenchida. Preencha o link (http…) se houver material online.</p>
          {ops.map((o, i) => (
            <div key={i} className="card p-3" data-testid={`opcao-${i + 1}`}>
              <div className="flex items-center justify-between mb-1"><b className="text-[13px]">Opção {i + 1}{i === 0 && <span className="chip ml-2">Principal — mais parecida com o produto de origem</span>}</b><button className="btn-ghost" onClick={() => duplicar(i)} disabled={!o.nomeEmpreendimento}>Duplicar para a próxima vazia</button></div>
              <div className="grid gap-1.5 sm:grid-cols-3">
                <input className="input" placeholder="Nome do empreendimento *" value={o.nomeEmpreendimento} maxLength={120} onChange={(e) => setOp(i, "nomeEmpreendimento", e.target.value)} data-testid="o-nome" />
                <input className="input" placeholder="Valor *" value={o.valor} maxLength={60} onChange={(e) => setOp(i, "valor", e.target.value)} data-testid="o-valor" />
                <input className="input" placeholder="Região" value={o.regiao} maxLength={120} onChange={(e) => setOp(i, "regiao", e.target.value)} />
                <input className="input" placeholder="Metragem" value={o.metragem} maxLength={60} onChange={(e) => setOp(i, "metragem", e.target.value)} />
                <input className="input" placeholder="Tipologia" value={o.tipologia} maxLength={60} onChange={(e) => setOp(i, "tipologia", e.target.value)} />
                <select className="input" value={o.finalidade} onChange={(e) => setOp(i, "finalidade", e.target.value)}><option value="">Finalidade</option><option value="morar">Morar</option><option value="investir">Investir</option><option value="airbnb">Airbnb</option></select>
                <input className="input sm:col-span-2" placeholder="Diferencial principal" value={o.diferencial} maxLength={200} onChange={(e) => setOp(i, "diferencial", e.target.value)} />
                <input className="input" placeholder="Link (https://…)" value={o.link} maxLength={300} onChange={(e) => setOp(i, "link", e.target.value)} />
              </div>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <button className="btn-ghost" onClick={() => ir(2)}>← Voltar</button>
            <button className="btn-ghost" disabled={ocupado} onClick={rascunho3}>Salvar rascunho</button>
            <button className="btn-primary" disabled={ocupado} onClick={avancar3} data-testid="avancar-3">Salvar e avançar</button>
          </div>
        </div>
      )}

      {passo === 4 && (
        <div className="card p-4" data-testid="passo4">
          <div className="grid gap-2 sm:grid-cols-2">
            <div><label className="label" htmlFor="c-atendente">Nome do atendente IA * (fixo na conversa)</label><input id="c-atendente" className="input" value={cfg.nomeAtendenteIA} maxLength={60} onChange={(e) => setCfg({ ...cfg, nomeAtendenteIA: e.target.value })} /></div>
            <div><label className="label" htmlFor="c-obj">Objetivo</label>
              <select id="c-obj" className="input" value={cfg.objetivo} onChange={(e) => setCfg({ ...cfg, objetivo: e.target.value })}><option value="REATIVAR">Reativar</option><option value="QUALIFICAR">Qualificar</option><option value="AGENDAR_VISITA">Agendar visita</option></select></div>
            <div><label className="label" htmlFor="c-ini">Horário de envio: início</label><input id="c-ini" type="time" className="input" value={cfg.horarioInicio} onChange={(e) => setCfg({ ...cfg, horarioInicio: e.target.value })} /></div>
            <div><label className="label" htmlFor="c-fim">Horário de envio: fim</label><input id="c-fim" type="time" className="input" value={cfg.horarioFim} onChange={(e) => setCfg({ ...cfg, horarioFim: e.target.value })} /></div>
            <div><label className="label" htmlFor="c-min">Intervalo entre envios: mínimo (s)</label><input id="c-min" type="number" min={10} className="input" value={cfg.intervaloMinSeg} onChange={(e) => setCfg({ ...cfg, intervaloMinSeg: Number(e.target.value) })} /></div>
            <div><label className="label" htmlFor="c-max">Intervalo entre envios: máximo (s)</label><input id="c-max" type="number" min={10} className="input" value={cfg.intervaloMaxSeg} onChange={(e) => setCfg({ ...cfg, intervaloMaxSeg: Number(e.target.value) })} /></div>
          </div>
          <div className="mt-2">
            <label className="label" htmlFor="c-consultor">Mensagem ao lead interessado</label>
            <textarea id="c-consultor" className="input" rows={3} maxLength={MAX_MENSAGEM_CONSULTOR} value={cfg.mensagemConsultor} onChange={(e) => setCfg({ ...cfg, mensagemConsultor: e.target.value })} data-testid="mensagem-consultor" />
            <p className="help">Quando o lead demonstrar interesse, o SDR manda esta mensagem e passa o lead para a Roleta do FilaPro Leads: um consultor fala com ele de outro número. Use <b>{"{nome}"}</b> e <b>{"{produto}"}</b>.</p>
          </div>
          <p className="help mt-2"><b>Contato automático:</b> se o cliente não responder em 48 horas, a IA chama de novo, e repete a cada 48 horas até ele responder, pedir para sair ou comprar. Se responder e calar de novo por 48 horas, o ciclo recomeça. Depois de iniciada, a Ação fica <b>Ativa</b> e os leads ficam aguardando. O envio das mensagens começa quando o WhatsApp do SDR for ligado (próxima etapa).</p>
          <div className="flex flex-wrap gap-2 mt-3">
            <button className="btn-ghost" onClick={() => ir(3)}>← Voltar</button>
            <button className="btn-ghost" disabled={ocupado} onClick={() => salvar4(false)} data-testid="salvar-rascunho">Salvar rascunho</button>
            <button className="btn-primary" disabled={ocupado} onClick={() => salvar4(true)} data-testid="iniciar-acao">Iniciar Ação</button>
          </div>
        </div>
      )}
    </div>
  );
}
