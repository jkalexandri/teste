"use client";

// Produtos do Empresa | IA (decisão #246): a lista de produtos (criado em, alterado em, situação, abrir e excluir tudo) e o cabeçalho de um produto aberto
// (renomear e excluir tudo). "Excluir tudo" só libera depois de digitar o nome do produto igual (confirmação).
import { useState, useTransition, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { X } from "@/components/icons";
import { useToast } from "@/components/app/Toast";
import { situacaoProduto, MAX_NOME_PRODUTO, type SituacaoProduto } from "@/lib/produtos-ia";
import { criarProduto, excluirProduto, renomearProduto } from "./actions";

export type ProdutoLinha = { id: string; nome: string; criadoEm: string; atualizadoEm: string; materiais: { status: "LENDO" | "PRONTO" | "ERRO" }[] };

const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const SITUACAO: Record<SituacaoProduto, { rotulo: string; fundo: string; cor: string }> = {
  LIDO: { rotulo: "✓ Lido", fundo: "#e8f7ee", cor: "#18864b" },
  LENDO: { rotulo: "… Lendo", fundo: "#fff7e0", cor: "#8a5a00" },
  ERRO: { rotulo: "⚠ Com erro", fundo: "#ffeef0", cor: "#b42318" },
  VAZIO: { rotulo: "Sem materiais", fundo: "#eef2f0", cor: "#51615a" },
};

/** Janela por cima de tudo (desenhada no body para nenhum cartão cobri-la) */
function Janela({ titulo, aoFechar, children }: { titulo: string; aoFechar: () => void; children: ReactNode }) {
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3" style={{ background: "rgba(10,20,15,.55)" }} role="dialog" aria-modal="true" aria-label={titulo} onClick={aoFechar}>
      <div className="card w-full max-w-[520px] p-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-start gap-2">
          <h2 className="font-display font-extrabold text-[16px] [overflow-wrap:anywhere]">{titulo}</h2>
          <button type="button" className="btn-ghost !p-1.5 shrink-0" onClick={aoFechar} aria-label="Fechar"><X size={14} /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Confirmação do "Excluir tudo": o botão só libera com o nome do produto digitado igual */
export function ExcluirTudo({ produto, quantos, aoFechar, depois }: { produto: { id: string; nome: string }; quantos: number; aoFechar: () => void; depois: () => void }) {
  const toast = useToast();
  const [digitado, setDigitado] = useState("");
  const [pendente, iniciar] = useTransition();
  const igual = digitado.trim().replace(/\s+/g, " ") === produto.nome;
  return (
    <Janela titulo={`Excluir “${produto.nome}”?`} aoFechar={aoFechar}>
      <div data-testid="confirmar-excluir-produto">
        <p className="text-[13px] leading-relaxed mt-2">
          Isto apaga o produto e <b>{quantos === 1 ? "o 1 material" : `todos os ${quantos} materiais`}</b> dele. A IA deixa de saber qualquer coisa sobre este produto.
          <b> Não dá para desfazer</b> e as vagas de materiais do seu plano <b>não são devolvidas</b>.
        </p>
        <label className="label mt-2" htmlFor="excluir-nome">Para confirmar, digite o nome do produto:</label>
        <input id="excluir-nome" className="input" value={digitado} onChange={(e) => setDigitado(e.target.value)} placeholder={produto.nome} autoFocus autoComplete="off" data-testid="excluir-nome" />
        <div className="flex justify-end gap-2 mt-3">
          <button type="button" className="btn-ghost" onClick={aoFechar} disabled={pendente}>Cancelar</button>
          <button type="button" className="btn-primary" style={{ background: "#b42318" }} disabled={!igual || pendente} data-testid="excluir-confirmar"
            onClick={() => iniciar(async () => { const r = await excluirProduto(produto.id, digitado); toast(r.mensagem, r.ok ? "ok" : "erro"); if (r.ok) depois(); })}>
            {pendente ? "Excluindo…" : "Excluir tudo"}
          </button>
        </div>
        <p className="help mt-2">O botão “Excluir tudo” só fica ativo depois de digitar o nome igual.</p>
      </div>
    </Janela>
  );
}

/** Endereço-base da tela: o treinamento do SDR usa os mesmos componentes (decisão #312); fora dele, a lista de Produtos do Atendimento IA (decisão #452). */
export function useBaseIA() {
  return usePathname().startsWith("/sdr/treinamento") ? "/sdr/treinamento" : "/atendimento-ia/produtos";
}
/** Endereço de um produto aberto: no SDR, ?produto=id; no Atendimento IA, /atendimento-ia/produtos/id */
export const hrefProduto = (base: string, id: string) => (base.startsWith("/sdr/") ? `${base}?produto=${id}` : `${base}/${id}`);

export function ListaProdutos({ produtos, podeEditar }: { produtos: ProdutoLinha[]; podeEditar: boolean }) {
  const base = useBaseIA();
  const router = useRouter();
  const toast = useToast();
  const [novo, setNovo] = useState(false);
  const [nome, setNome] = useState("");
  const [excluir, setExcluir] = useState<ProdutoLinha | null>(null);
  const [pendente, iniciar] = useTransition();
  return (
    <div className="card p-4 mt-3" data-testid="lista-produtos">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <div>
          <h2 className="font-display font-extrabold text-[16px]">Produtos</h2>
          <p className="help">Dê um nome a cada produto e coloque os materiais dele dentro. A IA sabe que tudo dentro de um produto é sobre ele.</p>
        </div>
        {podeEditar && <button type="button" className="btn-primary" onClick={() => { setNome(""); setNovo(true); }} data-testid="novo-produto">＋ Novo produto</button>}
      </div>
      {produtos.length === 0 ? (
        <p className="text-[12px] mt-3" style={{ color: "var(--muted)" }} data-testid="sem-produtos">Nenhum produto ainda.{podeEditar ? " Crie o primeiro com “Novo produto” e envie os materiais dentro dele." : ""}</p>
      ) : (
        <div className="table-wrap mt-3">
          <table style={{ minWidth: 760, fontSize: 12 }}>
            <thead><tr><th>Produto</th><th>Materiais</th><th>Criado em</th><th>Alterado em</th><th>Situação</th><th>Ações</th></tr></thead>
            <tbody>
              {produtos.map((p) => {
                const sit = situacaoProduto(p.materiais);
                const erros = p.materiais.filter((m) => m.status === "ERRO").length;
                const c = SITUACAO[sit];
                return (
                  <tr key={p.id} data-testid="produto-linha" data-produto={p.nome}>
                    <td className="font-bold [overflow-wrap:anywhere]">{p.nome}</td>
                    <td>{p.materiais.length}{erros > 0 && <span style={{ color: "var(--muted)" }}> ({erros} com erro)</span>}</td>
                    <td style={{ whiteSpace: "nowrap" }}>{dataHora(p.criadoEm)}</td>
                    <td style={{ whiteSpace: "nowrap" }}>{dataHora(p.atualizadoEm)}</td>
                    <td><span className="chip" style={{ background: c.fundo, color: c.cor }} data-testid="produto-situacao" data-situacao={sit}>{c.rotulo}</span></td>
                    <td>
                      <div className="flex gap-1">
                        <Link href={hrefProduto(base, p.id)} className="btn-ghost !py-1 !px-2.5 !text-[11px]" data-testid="abrir-produto">Abrir</Link>
                        {podeEditar && <button type="button" className="btn-ghost !py-1 !px-2.5 !text-[11px]" style={{ color: "#b42318", borderColor: "#f2c7cb" }} onClick={() => setExcluir(p)} data-testid="excluir-tudo">Excluir tudo</button>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="help mt-2">Situação: <b>Lido</b> = todos os materiais lidos • <b>Lendo</b> = algum ainda está sendo lido • <b>Com erro</b> = algum material falhou (abra o produto para ver qual). “Alterado em” muda quando você acrescenta, lê de novo ou esquece um material.</p>

      {novo && (
        <Janela titulo="Novo produto" aoFechar={() => setNovo(false)}>
          <form onSubmit={(e) => { e.preventDefault(); iniciar(async () => { const r = await criarProduto(nome); toast(r.mensagem, r.ok ? "ok" : "erro"); if (r.ok && r.id) { setNovo(false); router.push(hrefProduto(base, r.id)); } }); }}>
            <label className="label mt-2" htmlFor="produto-nome">Nome do produto</label>
            <input id="produto-nome" className="input" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={MAX_NOME_PRODUTO} placeholder="Ex.: VM268 Vila Mariana" autoFocus required data-testid="produto-nome" />
            <p className="help mt-1">A IA lê este nome e trata tudo o que está dentro do produto como sendo sobre ele.</p>
            <div className="flex justify-end gap-2 mt-3">
              <button type="button" className="btn-ghost" onClick={() => setNovo(false)} disabled={pendente}>Cancelar</button>
              <button type="submit" className="btn-primary" disabled={pendente || nome.trim().length < 2} data-testid="produto-criar">Criar produto</button>
            </div>
          </form>
        </Janela>
      )}
      {excluir && <ExcluirTudo produto={excluir} quantos={excluir.materiais.length} aoFechar={() => setExcluir(null)} depois={() => { setExcluir(null); router.refresh(); }} />}
    </div>
  );
}

/** Topo de um produto aberto: voltar, nome, renomear e excluir tudo */
export function CabecalhoProduto({ produto, quantos, podeEditar }: { produto: { id: string; nome: string }; quantos: number; podeEditar: boolean }) {
  const base = useBaseIA();
  const router = useRouter();
  const toast = useToast();
  const [renomear, setRenomear] = useState(false);
  const [nome, setNome] = useState(produto.nome);
  const [excluir, setExcluir] = useState(false);
  const [pendente, iniciar] = useTransition();
  return (
    <div className="card p-4 mt-3" data-testid="cabecalho-produto">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={base} className="btn-ghost !py-1 !px-2.5 !text-[12px]" data-testid="voltar-produtos">← Produtos</Link>
        <h2 className="font-display font-extrabold text-[20px] flex-1 min-w-0 max-sm:basis-full [overflow-wrap:anywhere]" data-testid="produto-titulo">{produto.nome}</h2>
        {podeEditar && <button type="button" className="btn-ghost !py-1 !px-2.5 !text-[12px]" onClick={() => { setNome(produto.nome); setRenomear(true); }} data-testid="renomear-produto">Renomear</button>}
        {podeEditar && <button type="button" className="btn-ghost !py-1 !px-2.5 !text-[12px]" style={{ color: "#b42318", borderColor: "#f2c7cb" }} onClick={() => setExcluir(true)} data-testid="excluir-tudo">Excluir tudo</button>}
      </div>
      <p className="text-[12px] rounded-lg p-2.5 mt-2" style={{ background: "#eaf1ff", color: "#1d4ed8" }}>
        A IA lê o nome <b>“{produto.nome}”</b> e trata todos os materiais abaixo como sendo desse produto. Pode escrever “o empreendimento”, “o studio” ou a sigla: ela sabe que é sobre ele.
      </p>
      {renomear && (
        <Janela titulo="Renomear produto" aoFechar={() => setRenomear(false)}>
          <form onSubmit={(e) => { e.preventDefault(); iniciar(async () => { const r = await renomearProduto(produto.id, nome); toast(r.mensagem, r.ok ? "ok" : "erro"); if (r.ok) { setRenomear(false); router.refresh(); } }); }}>
            <label className="label mt-2" htmlFor="produto-novo-nome">Novo nome</label>
            <input id="produto-novo-nome" className="input" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={MAX_NOME_PRODUTO} autoFocus required data-testid="produto-novo-nome" />
            <div className="flex justify-end gap-2 mt-3">
              <button type="button" className="btn-ghost" onClick={() => setRenomear(false)} disabled={pendente}>Cancelar</button>
              <button type="submit" className="btn-primary" disabled={pendente || nome.trim().length < 2} data-testid="produto-renomear-salvar">Salvar</button>
            </div>
          </form>
        </Janela>
      )}
      {excluir && <ExcluirTudo produto={produto} quantos={quantos} aoFechar={() => setExcluir(false)} depois={() => router.push(base)} />}
    </div>
  );
}
