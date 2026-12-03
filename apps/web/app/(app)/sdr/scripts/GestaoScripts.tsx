"use client";

// Lista e editor dos scripts do SDR. O texto vai para o banco exatamente como foi colado.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { arquivarScript, definirAtivo, duplicarScript, salvarScript } from "./actions";

const MAX = 30_000;
type S = { id: string; nome: string; produtoOrigem: string; conteudoScript: string; status: "ATIVO" | "INATIVO" | "ARQUIVADO"; criadoEm: string; testado: boolean };
type Form = { id?: string; nome: string; produtoOrigem: string; conteudoScript: string; arquivo?: string };

const ROTULO = { ATIVO: "Ativo", INATIVO: "Inativo", ARQUIVADO: "Arquivado" } as const;

export default function GestaoScripts({ scripts }: { scripts: S[] }) {
  const toast = useToast();
  const router = useRouter();
  const [form, setForm] = useState<Form | null>(null);
  const [verArquivados, setVerArquivados] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const visiveis = scripts.filter((s) => verArquivados || s.status !== "ARQUIVADO");

  async function executar(f: () => Promise<{ ok: boolean; mensagem: string }>) {
    setOcupado(true);
    const r = await f();
    setOcupado(false);
    toast(r.mensagem, r.ok ? "ok" : "erro");
    if (r.ok) router.refresh();
    return r;
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    const r = await executar(() => salvarScript({ id: form.id, nome: form.nome, produtoOrigem: form.produtoOrigem, conteudoScript: form.conteudoScript, arquivoOriginalNome: form.arquivo }));
    if (r.ok) setForm(null);
  }

  // Importar .txt: só lê o arquivo e coloca no campo (nada é alterado)
  async function importar(e: React.ChangeEvent<HTMLInputElement>) {
    const arq = e.target.files?.[0];
    e.target.value = "";
    if (!arq || !form) return;
    if (!/\.txt$/i.test(arq.name)) return toast("Envie um arquivo .txt.", "erro");
    if (arq.size > 200_000) return toast("Arquivo grande demais para um script.", "erro");
    const t = await arq.text();
    setForm({ ...form, conteudoScript: t, arquivo: arq.name });
  }

  if (form) {
    const n = form.conteudoScript.length;
    return (
      <form onSubmit={salvar} className="card p-4 mt-3" data-testid="form-script">
        <h2 className="font-display font-bold text-[15px]">{form.id ? "Editar script" : "Novo script"}</h2>
        <div className="grid gap-2 sm:grid-cols-2 mt-2">
          <div>
            <label className="label" htmlFor="sc-nome">Nome do script *</label>
            <input id="sc-nome" className="input" value={form.nome} maxLength={120} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor="sc-prod">Produto de origem</label>
            <input id="sc-prod" className="input" value={form.produtoOrigem} maxLength={120} onChange={(e) => setForm({ ...form, produtoOrigem: e.target.value })} />
          </div>
        </div>
        <div className="flex items-center justify-between mt-3">
          <label className="label" htmlFor="sc-texto">Script *</label>
          <label className="btn-ghost cursor-pointer">
            Importar .txt
            <input type="file" accept=".txt,text/plain" className="hidden" onChange={importar} data-testid="importar-txt" />
          </label>
        </div>
        <textarea id="sc-texto" className="input" style={{ minHeight: 400 }} value={form.conteudoScript} onChange={(e) => setForm({ ...form, conteudoScript: e.target.value })} placeholder="Cole aqui o script completo. Ele é salvo exatamente como você colar." />
        <p className={`help mt-1 ${n > MAX ? "!text-red-500 font-bold" : ""}`} data-testid="contador">{n.toLocaleString("pt-BR")} / {MAX.toLocaleString("pt-BR")} caracteres{form.arquivo ? ` · importado de ${form.arquivo}` : ""}</p>
        <div className="flex gap-2 mt-3">
          <button className="btn-primary" type="submit" disabled={ocupado || n > MAX}>{ocupado ? "Salvando…" : "Salvar script"}</button>
          <button className="btn-ghost" type="button" onClick={() => setForm(null)}>Cancelar</button>
        </div>
        <p className="help mt-2">Todo script novo (ou editado) precisa ser testado no simulador antes de ser aprovado.</p>
      </form>
    );
  }

  return (
    <div className="mt-3" data-testid="lista-scripts">
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <button className="btn-primary" onClick={() => setForm({ nome: "", produtoOrigem: "", conteudoScript: "" })} data-testid="novo-script">+ Novo script</button>
        <label className="help flex items-center gap-1 ml-auto cursor-pointer">
          <input type="checkbox" checked={verArquivados} onChange={(e) => setVerArquivados(e.target.checked)} /> Mostrar arquivados
        </label>
      </div>
      {visiveis.length === 0 ? (
        <div className="card p-4"><p className="help">Nenhum script ainda. Clique em “Novo script” e cole o script de atendimento do SDR.</p></div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-[12.5px]">
            <thead><tr className="text-left text-[11px] text-[var(--muted)]"><th className="p-2">Nome</th><th className="p-2">Produto</th><th className="p-2">Criado em</th><th className="p-2">Status</th><th className="p-2">Ações</th></tr></thead>
            <tbody>
              {visiveis.map((s) => (
                <tr key={s.id} className="border-t border-[var(--border)]" data-testid={`script-${s.nome}`}>
                  <td className="p-2 font-bold">{s.nome}</td>
                  <td className="p-2">{s.produtoOrigem || "—"}</td>
                  <td className="p-2">{new Date(s.criadoEm).toLocaleDateString("pt-BR")}</td>
                  <td className="p-2"><b data-testid="status">{ROTULO[s.status]}</b>{s.status === "INATIVO" && !s.testado && <span className="help block">sem teste</span>}</td>
                  <td className="p-2">
                    <div className="flex flex-wrap gap-1">
                      {s.status !== "ARQUIVADO" && <>
                        <button className="btn-ghost" disabled={ocupado} onClick={() => setForm({ id: s.id, nome: s.nome, produtoOrigem: s.produtoOrigem, conteudoScript: s.conteudoScript })}>Editar</button>
                        <Link className="btn-ghost" href={`/sdr/simulador?script=${s.id}`}>Testar Script</Link>
                        <button className="btn-ghost" disabled={ocupado} onClick={() => executar(() => definirAtivo(s.id, s.status !== "ATIVO"))}>{s.status === "ATIVO" ? "Inativar" : "Ativar"}</button>
                        <button className="btn-ghost" disabled={ocupado} onClick={() => executar(() => duplicarScript(s.id))}>Duplicar</button>
                      </>}
                      <button className="btn-ghost" disabled={ocupado} onClick={() => executar(() => arquivarScript(s.id, s.status !== "ARQUIVADO"))}>{s.status === "ARQUIVADO" ? "Desarquivar" : "Arquivar"}</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
