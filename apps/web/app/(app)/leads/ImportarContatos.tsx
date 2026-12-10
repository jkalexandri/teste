"use client";

// Importar dos contatos do celular (decisão #206): botão que abre a lista de contatos, com busca enquanto se digita,
// marcar quem entra e salvar como leads. No Android (Chrome) usa o seletor de contatos do aparelho; no iPhone e no computador,
// um arquivo .vcf exportado da agenda. O que for escolhido aparece numa lista pesquisável antes de salvar.
import { useEffect, useMemo, useRef, useState } from "react";
import { X } from "@/components/icons";
import { deSeletor, filtrarContatos, lerVcf, linhasParaSalvar, type Contato } from "@/lib/contatos";
import { formatarTelefone } from "@/lib/telefone";

const MAX_MOSTRADOS = 300;

type Seletor = { select: (props: string[], opts?: { multiple?: boolean }) => Promise<{ name?: string[]; tel?: string[] }[]> };

export default function ImportarContatos({ desabilitado, salvando, aoSalvar, aoEscolher }: {
  desabilitado: boolean; salvando: boolean; aoSalvar: (linhas: string[]) => Promise<boolean>;
  /** Celular (cadastro em passos): em vez de salvar na hora, entrega as linhas escolhidas; o salvamento acontece no último passo */
  aoEscolher?: (linhas: string[]) => void;
}) {
  const [contatos, setContatos] = useState<Contato[]>([]);
  const [repetidos, setRepetidos] = useState(0);
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [aviso, setAviso] = useState("");
  const arquivo = useRef<HTMLInputElement>(null);
  const campoBusca = useRef<HTMLInputElement>(null);
  const [temSeletor, setTemSeletor] = useState(false);
  useEffect(() => { setTemSeletor(typeof navigator !== "undefined" && "contacts" in navigator && "ContactsManager" in window); }, []);
  useEffect(() => { if (aberto) setTimeout(() => campoBusca.current?.focus(), 50); }, [aberto]);

  function abrirLista(lista: Contato[], rep: number) {
    setContatos(lista); setRepetidos(rep); setBusca("");
    setMarcados(new Set(lista.filter((c) => c.digitos).map((c) => c.id)));
    setAberto(true);
  }

  async function doSeletor() {
    setAviso("");
    try {
      const escolhidos = await (navigator as unknown as { contacts: Seletor }).contacts.select(["name", "tel"], { multiple: true });
      if (!escolhidos.length) return;
      const r = deSeletor(escolhidos);
      abrirLista(r.contatos, r.repetidos);
    } catch {
      setAviso("Não foi possível abrir os contatos do aparelho. Use o arquivo .vcf.");
    }
  }

  async function doArquivo(f: File | undefined) {
    setAviso("");
    if (!f) return;
    if (f.size > 20 * 1024 * 1024) { setAviso("Arquivo muito grande (máximo 20 MB)."); return; }
    const r = lerVcf(await f.text());
    if (!r.contatos.length) { setAviso("Não encontrei contatos com telefone nesse arquivo. Use um arquivo .vcf exportado da agenda."); return; }
    abrirLista(r.contatos, r.repetidos);
  }

  const visiveis = useMemo(() => filtrarContatos(contatos, busca), [contatos, busca]);
  const mostrados = visiveis.slice(0, MAX_MOSTRADOS);
  const validos = contatos.filter((c) => c.digitos).length;
  const qtd = [...marcados].filter((id) => contatos[Number(id)]?.digitos).length;
  const alternar = (c: Contato) => c.digitos && setMarcados((a) => { const n = new Set(a); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n; });

  return (
    <div className="mt-1">
      <div className="my-2 text-center text-[10px] font-bold" style={{ color: "var(--muted)" }}>IMPORTAR DOS CONTATOS DO CELULAR</div>
      <button type="button" className="btn-ghost w-full justify-center" disabled={desabilitado || salvando} data-testid="importar-contatos"
        onClick={() => (temSeletor ? void doSeletor() : arquivo.current?.click())}>
        📇 Importar dos contatos
      </button>
      {/* Decisão #211: a tela de busca do seletor do Android é do sistema e pode não deixar marcar vários; o arquivo .vcf abre a lista do FilaPro, com busca e marcação livres */}
      {temSeletor && (
        <button type="button" className="btn-ghost w-full justify-center mt-1.5" disabled={desabilitado || salvando} data-testid="importar-vcf" onClick={() => arquivo.current?.click()}>
          📄 Importar arquivo de contatos (.vcf) — pesquisar e marcar vários
        </button>
      )}
      <input ref={arquivo} type="file" accept=".vcf,text/vcard,text/x-vcard,text/directory" className="hidden" data-testid="arquivo-contatos"
        onChange={(e) => { void doArquivo(e.target.files?.[0]); e.target.value = ""; }} />
      <p className="help mt-1">
        {temSeletor ? "O primeiro botão abre a lista de contatos do aparelho (a tela de busca é do Android). Para pesquisar e marcar vários com liberdade, use o arquivo .vcf." : "Escolha o arquivo de contatos (.vcf) exportado da sua agenda."}
      </p>
      <details className="mt-1 text-[12px]">
        <summary className="cursor-pointer font-bold">Como gerar o arquivo .vcf</summary>
        <ul className="help mt-1 space-y-0.5 list-disc pl-4">
          <li><b>Android:</b> app Contatos → menu (☰) → Corrigir e gerenciar → <b>Exportar para arquivo</b> (ou Configurações → Exportar). Escolha “Contatos” e salve em .vcf.</li>
          <li><b>iPhone:</b> iCloud.com → Contatos → selecione tudo → engrenagem → <b>Exportar vCard</b>.</li>
          <li>Depois volte aqui, toque no botão do .vcf e escolha o arquivo: a lista mostra todos os contatos, com busca enquanto você digita.</li>
        </ul>
      </details>
      {aviso && <p className="text-[12px] font-semibold mt-1" style={{ color: "#b42318" }} data-testid="aviso-contatos">{aviso}</p>}

      {aberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3" style={{ background: "rgba(10,20,15,.6)" }} role="dialog" aria-modal="true" aria-label="Contatos para importar" data-testid="painel-contatos"
          onClick={() => setAberto(false)}>
          <div className="card w-full max-w-[560px] flex flex-col" style={{ maxHeight: "88vh" }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-2 px-4 pt-4 pb-2">
              <div>
                <h2 className="font-display font-extrabold text-[16px]">Importar dos contatos</h2>
                <p className="help">{contatos.length} contato(s) lidos • {validos} com telefone válido{repetidos ? ` • ${repetidos} repetido(s) ignorado(s)` : ""}. Marque quem vira lead.</p>
              </div>
              <button type="button" className="btn-ghost !p-2" aria-label="Fechar" onClick={() => setAberto(false)}><X size={15} /></button>
            </div>
            <div className="px-4">
              <input ref={campoBusca} className="input" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar por nome ou número…" aria-label="Pesquisar contatos" data-testid="busca-contatos" autoComplete="off" />
              <div className="flex flex-wrap items-center justify-between gap-2 mt-2 text-[12px]">
                <span data-testid="contagem-contatos"><b>{visiveis.length}</b> {visiveis.length === 1 ? "contato" : "contatos"}{busca.trim() ? " na busca" : ""} • <b data-testid="marcados-contatos">{qtd}</b> marcado(s)</span>
                <span className="flex gap-1.5">
                  <button type="button" className="btn-ghost !py-1 !px-2 !text-[11px]" data-testid="marcar-visiveis" onClick={() => setMarcados((a) => { const n = new Set(a); visiveis.forEach((c) => c.digitos && n.add(c.id)); return n; })}>Marcar os da lista</button>
                  <button type="button" className="btn-ghost !py-1 !px-2 !text-[11px]" data-testid="desmarcar-visiveis" onClick={() => setMarcados((a) => { const n = new Set(a); visiveis.forEach((c) => n.delete(c.id)); return n; })}>Desmarcar os da lista</button>
                </span>
              </div>
            </div>
            <ul className="flex-1 min-h-0 overflow-y-auto px-4 py-2 grid gap-1 content-start" data-testid="lista-contatos">
              {mostrados.map((c) => (
                <li key={c.id}>
                  <label className="flex items-center gap-2 rounded-lg px-2 py-1.5 cursor-pointer" style={{ border: "1px solid var(--border)", opacity: c.digitos ? 1 : 0.55 }}>
                    <input type="checkbox" className="w-4 h-4 accent-emerald-600" checked={marcados.has(c.id) && !!c.digitos} disabled={!c.digitos} onChange={() => alternar(c)} data-testid={`contato-${c.id}`} />
                    <span className="flex-1 min-w-0">
                      <b className="text-[13px] block truncate">{c.nome || "(sem nome)"}</b>
                      <span className="help">{c.digitos ? formatarTelefone(c.digitos) : `${c.telefone} — número inválido`}</span>
                    </span>
                  </label>
                </li>
              ))}
              {visiveis.length === 0 && <li className="help py-3 text-center" data-testid="sem-resultado-contatos">Nenhum contato encontrado para “{busca}”.</li>}
              {visiveis.length > MAX_MOSTRADOS && <li className="help py-2 text-center">Mostrando {MAX_MOSTRADOS} de {visiveis.length}. Continue digitando para filtrar.</li>}
            </ul>
            <div className="flex justify-end gap-2 px-4 py-3" style={{ borderTop: "1px solid var(--border)" }}>
              <button type="button" className="btn-ghost" onClick={() => setAberto(false)}>Cancelar</button>
              <button type="button" className="btn-primary" disabled={!qtd || salvando} data-testid="salvar-contatos"
                onClick={async () => {
                  const linhas = linhasParaSalvar(contatos.filter((c) => marcados.has(c.id)));
                  if (aoEscolher) { aoEscolher(linhas); setAberto(false); return; }
                  if (await aoSalvar(linhas)) setAberto(false);
                }}>
                {aoEscolher ? `Usar ${qtd} contato${qtd === 1 ? "" : "s"}` : salvando ? "Salvando…" : `Adicionar ${qtd} lead${qtd === 1 ? "" : "s"}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
