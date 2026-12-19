"use client";

// Atendimento IA > Produtos (decisão #452): cada produto com o seu atendimento. Mostra se tem script próprio, os apelidos,
// os materiais, os arquivos e quantos leads ele está atendendo agora. No computador, tabela; no celular, um cartão por produto.
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { MAX_NOME_PRODUTO } from "@/lib/produtos-ia";
import { criarProduto } from "../../empresa-ia/actions";
import { ExcluirTudo } from "../../empresa-ia/ProdutosIA";

export type LinhaProduto = {
  id: string; nome: string; temScript: boolean; apelidos: string[]; lidos: number; lendo: number; erros: number; materiais: number; arquivos: number; leads: number;
};

const SELO_PROPRIO = { background: "var(--primary-soft)", color: "var(--primary-dark)" };
const SELO_GERAL = { background: "#fff7e0", color: "#8a5a00" };
const textoMateriais = (p: LinhaProduto) => {
  if (!p.materiais) return "nenhum";
  const partes = [p.lidos && `${p.lidos} ${p.lidos === 1 ? "lido" : "lidos"}`, p.lendo && `${p.lendo} lendo`, p.erros && `${p.erros} com erro`].filter(Boolean);
  return partes.join(" · ");
};
const textoLeads = (n: number) => (n === 1 ? "1 lead" : `${n} leads`);

export default function ListaAtendimento({ produtos, podeEditar }: { produtos: LinhaProduto[]; podeEditar: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [novo, setNovo] = useState(false);
  const [nome, setNome] = useState("");
  const [excluir, setExcluir] = useState<LinhaProduto | null>(null);
  const [pendente, iniciar] = useTransition();
  const Selo = ({ p }: { p: LinhaProduto }) => <span className="chip" style={p.temScript ? SELO_PROPRIO : SELO_GERAL} data-testid="selo-script">{p.temScript ? "script próprio" : "usa o da recepção"}</span>;
  return (
    <div className="mt-3" data-testid="lista-produtos-atendimento">
      {podeEditar && (
        <div className="flex justify-end mb-3">
          <button type="button" className="btn-primary w-full sm:w-auto min-h-[44px]" onClick={() => { setNome(""); setNovo(true); }} data-testid="novo-produto">＋ Novo produto</button>
        </div>
      )}
      {produtos.length === 0 ? (
        <div className="card p-4 text-[13px]" style={{ color: "var(--muted)" }} data-testid="sem-produtos">
          Nenhum produto ainda.{podeEditar ? " Crie o primeiro com “Novo produto”: cada produto tem o seu script, os seus materiais e os seus arquivos." : ""}
        </div>
      ) : (<>
        {/* Computador: tabela */}
        <div className="card hidden md:block p-1">
          <div className="table-wrap">
            <table style={{ fontSize: 12 }}>
              <thead><tr><th>Produto</th><th>Script</th><th>Apelidos</th><th>Materiais</th><th>Arquivos</th><th>Em atendimento</th><th>Ações</th></tr></thead>
              <tbody>
                {produtos.map((p) => (
                  <tr key={p.id} data-testid="produto-linha" data-produto={p.nome}>
                    <td className="font-bold [overflow-wrap:anywhere] max-w-[260px]">{p.nome}</td>
                    <td><Selo p={p} /></td>
                    <td className="[overflow-wrap:anywhere] max-w-[260px]">{p.apelidos.length ? p.apelidos.join(", ") : <span style={{ color: "var(--muted)" }}>nenhum</span>}</td>
                    <td style={{ whiteSpace: "nowrap" }}>{textoMateriais(p)}</td>
                    <td>{p.arquivos}</td>
                    <td style={{ whiteSpace: "nowrap" }} data-testid="produto-leads">{textoLeads(p.leads)}</td>
                    <td>
                      <div className="flex gap-1">
                        <Link href={`/atendimento-ia/produtos/${p.id}`} className="btn-ghost !py-1 !px-2.5 !text-[11px]" data-testid="abrir-produto">Abrir</Link>
                        {podeEditar && <button type="button" className="btn-ghost !py-1 !px-2.5 !text-[11px]" style={{ color: "#b42318", borderColor: "#f2c7cb" }} onClick={() => setExcluir(p)} data-testid="excluir-tudo">Excluir tudo</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        {/* Celular: um cartão por produto, o cartão inteiro abre o produto */}
        <div className="md:hidden flex flex-col gap-2">
          {produtos.map((p) => (
            <Link key={p.id} href={`/atendimento-ia/produtos/${p.id}`} className="card p-3 block min-w-0" data-testid="produto-cartao">
              <div className="flex items-start justify-between gap-2 min-w-0">
                <b className="text-[14px] min-w-0 [overflow-wrap:anywhere]">{p.nome}</b>
                <Selo p={p} />
              </div>
              <p className="help mt-1 [overflow-wrap:anywhere]">{p.materiais} {p.materiais === 1 ? "material" : "materiais"} · {p.arquivos} {p.arquivos === 1 ? "arquivo" : "arquivos"} · {textoLeads(p.leads)}</p>
            </Link>
          ))}
        </div>
      </>)}
      <p className="help mt-2">“Usa o da recepção”: o produto ainda não tem script próprio e a IA segue o script da Recepção. “Em atendimento”: leads que estão sendo atendidos por este produto agora.</p>

      {novo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3" style={{ background: "rgba(10,20,15,.55)" }} role="dialog" aria-modal="true" aria-label="Novo produto" onClick={() => setNovo(false)}>
          <form className="card w-full max-w-[520px] p-4" onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => { e.preventDefault(); iniciar(async () => { const r = await criarProduto(nome); toast(r.mensagem, r.ok ? "ok" : "erro"); if (r.ok && r.id) { setNovo(false); router.push(`/atendimento-ia/produtos/${r.id}`); } }); }}>
            <h2 className="font-display font-extrabold text-[16px]">Novo produto</h2>
            <label className="label mt-2" htmlFor="produto-nome">Nome do produto</label>
            <input id="produto-nome" className="input" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={MAX_NOME_PRODUTO} placeholder="Ex.: Residencial Jardim" autoFocus required data-testid="produto-nome" />
            <p className="help mt-1">A recepcionista reconhece o produto por este nome e pelos apelidos que você cadastrar dentro dele.</p>
            <div className="flex justify-end gap-2 mt-3">
              <button type="button" className="btn-ghost" onClick={() => setNovo(false)} disabled={pendente}>Cancelar</button>
              <button type="submit" className="btn-primary" disabled={pendente || nome.trim().length < 2} data-testid="produto-criar">Criar produto</button>
            </div>
          </form>
        </div>
      )}
      {excluir && <ExcluirTudo produto={excluir} quantos={excluir.materiais} aoFechar={() => setExcluir(null)} depois={() => { setExcluir(null); router.refresh(); }} />}
    </div>
  );
}
