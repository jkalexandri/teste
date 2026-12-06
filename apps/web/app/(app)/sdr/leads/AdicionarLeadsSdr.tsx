"use client";

// Entrada rápida de leads no SDR (decisão #312): planilha ou cadastro manual entram direto na Ação padrão ativa e o resgate começa sozinho.
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { adicionarManual, importarPlanilha } from "../acoes/actions";

/** Coloca as barras sozinho enquanto digita: 11102026 → 11/10/2026. */
function mascaraData(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 8);
  return d.length <= 2 ? d : d.length <= 4 ? `${d.slice(0, 2)}/${d.slice(2)}` : `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}
const VAZIO = { nome: "", telefone: "", produtoOrigem: "", dataEntrada: "", motivoNaoFechamento: "" };

export default function AdicionarLeadsSdr({ acaoPadrao, aviso }: { acaoPadrao: { id: string; nome: string } | null; aviso: string }) {
  const router = useRouter();
  const toast = useToast();
  const [aba, setAba] = useState<"planilha" | "manual">("planilha");
  const [man, setMan] = useState(VAZIO);
  const [ocupado, setOcupado] = useState(false);
  const [erros, setErros] = useState<{ linha: number; nome: string; telefone: string; motivo: string }[]>([]);
  const arq = useRef<HTMLInputElement>(null);

  if (!acaoPadrao) {
    return (
      <div className="card p-4 mt-3" data-testid="adicionar-sem-padrao">
        <h2 className="font-display font-extrabold text-[16px]">Adicionar leads</h2>
        <p className="help mt-1">Para importar uma planilha ou cadastrar leads aqui, escolha a <b>Ação padrão</b> ativa em <Link className="underline" href="/sdr/configuracoes">SDR &gt; Configurações</Link>. Os leads entram nela e o resgate começa sozinho.</p>
      </div>
    );
  }
  const depois = (r: { ok: boolean; mensagem: string; erros?: typeof erros }) => {
    toast(r.mensagem, r.ok ? "ok" : "erro");
    setErros(r.erros ?? []);
    if (r.ok) router.refresh();
  };
  async function enviarPlanilha(e: React.FormEvent) {
    e.preventDefault();
    const f = arq.current?.files?.[0];
    if (!f) return toast("Escolha um arquivo .xlsx ou .csv.", "erro");
    const fd = new FormData(); fd.set("acaoId", acaoPadrao!.id); fd.set("arquivo", f);
    setOcupado(true); depois(await importarPlanilha(fd)); setOcupado(false);
    if (arq.current) arq.current.value = "";
  }
  async function enviarManual(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    const r = await adicionarManual(acaoPadrao!.id, man);
    setOcupado(false); depois(r);
    if (r.ok) setMan(VAZIO);
  }
  return (
    <div className="card p-4 mt-3" data-testid="adicionar-leads-sdr">
      <h2 className="font-display font-extrabold text-[16px]">Adicionar leads</h2>
      <p className="help">Os leads entram na Ação padrão <b>{acaoPadrao.nome}</b> e o resgate começa sozinho, com o nome, produto, data e motivo que você informar.</p>
      {aviso && <p className="text-[12.5px] font-bold mt-2" style={{ color: "#b54708" }} data-testid="aviso-sem-treinamento">{aviso}</p>}
      <div className="flex gap-2 my-3">
        <button type="button" className={aba === "planilha" ? "btn-primary" : "btn-ghost"} onClick={() => setAba("planilha")} data-testid="aba-planilha">Importar planilha</button>
        <button type="button" className={aba === "manual" ? "btn-primary" : "btn-ghost"} onClick={() => setAba("manual")} data-testid="aba-manual">Cadastrar um lead</button>
      </div>
      {aba === "planilha" ? (
        <form onSubmit={enviarPlanilha}>
          <p className="mb-2"><a className="btn-ghost" href="/modelos/modelo-leads-sdr.csv" download="modelo-leads-sdr.csv">⬇ Baixar modelo da planilha</a></p>
          <input ref={arq} type="file" accept=".xlsx,.csv" className="input" data-testid="arquivo-padrao" />
          <button className="btn-primary mt-2" disabled={ocupado} data-testid="importar-padrao">{ocupado ? "Importando…" : "Importar leads"}</button>
        </form>
      ) : (
        <form onSubmit={enviarManual} className="grid gap-2 sm:grid-cols-2">
          <input className="input" placeholder="Nome" value={man.nome} onChange={(e) => setMan({ ...man, nome: e.target.value })} data-testid="pm-nome" />
          <input className="input" placeholder="Telefone com DDD *" value={man.telefone} onChange={(e) => setMan({ ...man, telefone: e.target.value })} data-testid="pm-tel" />
          <input className="input" placeholder="Produto de origem (por onde entrou)" value={man.produtoOrigem} onChange={(e) => setMan({ ...man, produtoOrigem: e.target.value })} />
          <input className="input" placeholder="Data de entrada (dd/mm/aaaa)" inputMode="numeric" maxLength={10} value={man.dataEntrada} onChange={(e) => setMan({ ...man, dataEntrada: mascaraData(e.target.value) })} />
          <input className="input sm:col-span-2" placeholder="Motivo de não fechamento" value={man.motivoNaoFechamento} onChange={(e) => setMan({ ...man, motivoNaoFechamento: e.target.value })} />
          <div className="sm:col-span-2"><button className="btn-primary" disabled={ocupado} data-testid="pm-add">{ocupado ? "Salvando…" : "Adicionar lead"}</button></div>
        </form>
      )}
      {erros.length > 0 && (
        <div className="mt-3 text-[12.5px]" data-testid="erros-padrao">
          <p className="font-bold">{erros.length} lead(s) não entraram:</p>
          <ul className="list-disc pl-5">{erros.slice(0, 20).map((e, i) => <li key={i}>{e.nome || e.telefone}: {e.motivo}</li>)}</ul>
        </div>
      )}
    </div>
  );
}
