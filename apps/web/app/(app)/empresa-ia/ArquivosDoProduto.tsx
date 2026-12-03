"use client";

// Arquivos que a IA pode enviar ao lead (decisão #250): cartão dentro do produto aberto. A IA só envia o que está aqui.
import { useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { X } from "@/components/icons";
import { useToast } from "@/components/app/Toast";
import { regraAnexo } from "@filapro/db/src/envio";
import { adicionarArquivoProduto, removerArquivoProduto } from "./actions";

export type ArquivoDoProduto = { id: string; arquivoId: string; nome: string; tipo: string; tamanho: number; descricao: string };
export type ArquivoDisponivel = { id: string; nome: string; tipo: string; tamanho: number };

const LIMITES = "Imagem (JPG/PNG) até 5 MB • PDF até 15 MB • Vídeo (MP4) até 16 MB";
const mb = (n: number) => `${(n / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
const tipoRotulo = (t: string) => regraAnexo(t)?.rotulo ?? t;

export default function ArquivosDoProduto({ produtoId, arquivos, disponiveis, podeEditar }: { produtoId: string; arquivos: ArquivoDoProduto[]; disponiveis: ArquivoDisponivel[]; podeEditar: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [aberto, setAberto] = useState(false);
  const [escolhido, setEscolhido] = useState("");
  const [descricao, setDescricao] = useState("");
  const [pendente, iniciar] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const [novoNome, setNovoNome] = useState("");

  function fechar() { setAberto(false); setEscolhido(""); setDescricao(""); setNovoNome(""); }
  function salvar() {
    const fd = new FormData();
    fd.set("produtoId", produtoId);
    fd.set("descricao", descricao);
    const f = fileRef.current?.files?.[0];
    if (f) fd.set("arquivo", f); else fd.set("arquivoId", escolhido);
    iniciar(async () => {
      const r = await adicionarArquivoProduto(fd);
      toast(r.mensagem, r.ok ? "ok" : "erro");
      if (r.ok) { fechar(); router.refresh(); }
    });
  }
  const livres = disponiveis.filter((d) => !arquivos.some((a) => a.arquivoId === d.id));
  const pronto = descricao.trim().length >= 3 && (!!novoNome || !!escolhido);

  return (
    <div className="card p-4 mt-3" data-testid="arquivos-produto">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <div>
          <h2 className="font-display font-extrabold text-[16px]">Arquivos que a IA pode enviar ao lead</h2>
          <p className="help">
            A IA <b>oferece</b> o arquivo depois de conhecer o lead e só <b>envia</b> quando ele aceitar ou pedir. Só envia o que está nesta lista, para leads <b>deste produto</b>.
            Limites: {LIMITES}.
          </p>
        </div>
        {podeEditar && <button type="button" className="btn-primary" onClick={() => setAberto(true)} data-testid="arquivo-adicionar">＋ Adicionar arquivo</button>}
      </div>
      {arquivos.length === 0 ? (
        <p className="text-[12px] mt-3" style={{ color: "var(--muted)" }} data-testid="sem-arquivos-produto">Nenhum arquivo ainda. A IA só responde por texto.</p>
      ) : (
        <div className="table-wrap mt-3">
          <table style={{ minWidth: 560, fontSize: 12 }}>
            <thead><tr><th>Arquivo</th><th>Tipo</th><th>Tamanho</th><th>Descrição (para a IA)</th>{podeEditar && <th>Ações</th>}</tr></thead>
            <tbody>
              {arquivos.map((a) => (
                <tr key={a.id} data-testid="arquivo-produto-linha" data-arquivo={a.nome}>
                  <td className="font-bold [overflow-wrap:anywhere]">{a.nome}</td>
                  <td>{tipoRotulo(a.tipo)}</td>
                  <td style={{ whiteSpace: "nowrap" }}>{mb(a.tamanho)}</td>
                  <td className="[overflow-wrap:anywhere]">{a.descricao}</td>
                  {podeEditar && (
                    <td>
                      <button type="button" className="btn-ghost !py-1 !px-2.5 !text-[11px]" style={{ color: "#b42318", borderColor: "#f2c7cb" }} disabled={pendente} data-testid="arquivo-remover"
                        onClick={() => iniciar(async () => { const r = await removerArquivoProduto(a.id); toast(r.mensagem, r.ok ? "ok" : "erro"); if (r.ok) router.refresh(); })}>Remover</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {aberto && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3" style={{ background: "rgba(10,20,15,.55)" }} role="dialog" aria-modal="true" aria-label="Adicionar arquivo" onClick={fechar}>
          <div className="card w-full max-w-[520px] p-4" onClick={(e) => e.stopPropagation()} data-testid="arquivo-janela">
            <div className="flex justify-between items-start gap-2">
              <h2 className="font-display font-extrabold text-[16px]">Adicionar arquivo ao produto</h2>
              <button type="button" className="btn-ghost !p-1.5 shrink-0" onClick={fechar} aria-label="Fechar"><X size={14} /></button>
            </div>
            <label className="label mt-2" htmlFor="arq-lista">Escolher da sua lista de Arquivos</label>
            <select id="arq-lista" className="input" value={escolhido} disabled={!!novoNome} onChange={(e) => setEscolhido(e.target.value)} data-testid="arquivo-lista">
              <option value="">{livres.length ? "— escolha um arquivo —" : "Nenhum arquivo na lista"}</option>
              {livres.map((d) => <option key={d.id} value={d.id}>{d.nome} ({tipoRotulo(d.tipo)}, {mb(d.tamanho)})</option>)}
            </select>
            <label className="label mt-2" htmlFor="arq-novo">…ou enviar um arquivo novo</label>
            <input id="arq-novo" ref={fileRef} type="file" className="input" accept="image/jpeg,image/png,application/pdf,video/mp4,video/3gpp,video/quicktime" data-testid="arquivo-novo"
              onChange={(e) => { setNovoNome(e.target.files?.[0]?.name ?? ""); if (e.target.files?.[0]) setEscolhido(""); }} />
            <p className="help mt-1">{LIMITES}. Áudio não.</p>
            <label className="label mt-2" htmlFor="arq-desc">Descrição (obrigatória)</label>
            <textarea id="arq-desc" className="input" rows={3} maxLength={300} value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex.: Book completo do VM268 com plantas e valores. Oferecer quando o lead quiser ver as plantas." data-testid="arquivo-descricao" />
            <p className="help mt-1">Diz à IA o que é o arquivo e quando oferecê-lo.</p>
            <div className="flex justify-end gap-2 mt-3">
              <button type="button" className="btn-ghost" onClick={fechar} disabled={pendente}>Cancelar</button>
              <button type="button" className="btn-primary" onClick={salvar} disabled={pendente || !pronto} data-testid="arquivo-salvar">{pendente ? "Salvando…" : "Adicionar"}</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
