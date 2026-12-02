"use client";

// Painel da Camada 6 — Variação de Mídia (antibloqueio em camadas, decisão #236).
// Mostra as imagens que se alternam (o anexo principal do passo Mensagem, quando é imagem, mais até 4 extras), deixa adicionar e remover
// extras e avisa quando há poucas imagens para a quantidade de leads. O envio sorteia a imagem de cada lead sem repetir a do lead anterior.
import { useState } from "react";
import { FolderOpen, X } from "@/components/icons";
import { useToast } from "@/components/app/Toast";
import { MAX_MIDIAS_EXTRAS, TIPOS_IMAGEM_RODIZIO, avisoPoucasMidias, ehImagemRodizio, LEADS_AVISO_MIDIA } from "@filapro/db/src/midia";

type ArquivoInfo = { id: string; nome: string; tipo: string; tamanho: number };

export type PainelMidiasProps = {
  /** Anexo principal do passo Mensagem */
  principal: ArquivoInfo | null;
  extras: ArquivoInfo[];
  setExtras: (e: ArquivoInfo[]) => void;
  /** Arquivos que o usuário já enviou antes (para reaproveitar) */
  arquivos: ArquivoInfo[];
  variar: boolean;
  totalLeads: number;
};

export default function MidiasCampanha({ principal, extras, setExtras, arquivos, variar, totalLeads }: PainelMidiasProps) {
  const toast = useToast();
  const [envio, setEnvio] = useState<{ nome: string; pct: number; guardando: boolean } | null>(null);
  const principalNaoImagem = !!principal && !ehImagemRodizio(principal);
  const imagens: (ArquivoInfo & { principal?: boolean })[] = [
    ...(principal && ehImagemRodizio(principal) ? [{ ...principal, principal: true }] : []),
    ...extras,
  ];
  const cheio = extras.length >= MAX_MIDIAS_EXTRAS;
  const jaUsadas = new Set(imagens.map((i) => i.id));
  const reaproveitaveis = arquivos.filter((a) => ehImagemRodizio(a) && !jaUsadas.has(a.id));

  // Uma imagem que já está na campanha (mesmo conteúdo, mesmo com outro nome) não entra de novo
  function adicionar(a: ArquivoInfo, repetido = false) {
    if (jaUsadas.has(a.id)) { toast("Esta imagem é idêntica a uma que já está na campanha (mesmo conteúdo, mesmo com outro nome). Escolha uma imagem diferente.", "erro"); return; }
    if (repetido) toast("Este arquivo já estava na sua lista de arquivos.", "ok");
    setExtras([...extras, a]);
  }
  function enviarComProgresso(f: File, aoTerminar: () => void) {
    const xhr = new XMLHttpRequest();
    const fd = new FormData(); fd.set("arquivo", f);
    setEnvio({ nome: f.name, pct: 0, guardando: false });
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) setEnvio({ nome: f.name, pct: Math.round((e.loaded / e.total) * 100), guardando: e.loaded >= e.total }); };
    xhr.onload = () => {
      let r: { ok: boolean; mensagem: string; arquivo?: ArquivoInfo; repetido?: boolean };
      try { r = JSON.parse(xhr.responseText); } catch { r = { ok: false, mensagem: "Não foi possível enviar o arquivo." }; }
      setEnvio(null);
      if (!r.ok || !r.arquivo) toast(r.mensagem, "erro");
      else if (!ehImagemRodizio(r.arquivo)) toast("Para alternar, use imagem JPG ou PNG de até 5 MB.", "erro");
      else adicionar(r.arquivo, r.repetido);
      aoTerminar();
    };
    xhr.onerror = () => { setEnvio(null); toast("A conexão caiu durante o envio do arquivo. Tente de novo.", "erro"); aoTerminar(); };
    xhr.open("POST", "/api/campanhas/arquivo");
    xhr.send(fd);
  }

  const poucas = variar && avisoPoucasMidias(imagens.length, totalLeads);
  return (
    <div className="mt-2 ml-7 rounded-xl p-3" style={{ background: "var(--surface-2, #f6f8f7)", border: "1px solid var(--border)" }} data-testid="painel-midias">
      {!variar ? (
        <p className="text-[12px]" style={{ color: "var(--muted)" }} data-testid="midia-desligada">Camada desligada: todos os leads recebem o mesmo anexo da campanha (se houver).</p>
      ) : (
        <>
          <p className="text-[12px]" style={{ color: "var(--muted)" }}>
            Alterna até {MAX_MIDIAS_EXTRAS + 1} imagens JPG ou PNG (até 5 MB cada): o anexo principal do passo Mensagem, quando é imagem, e até {MAX_MIDIAS_EXTRAS} extras. Nunca manda a mesma imagem
            para 2 leads seguidos. No “Quebrado em 2”, a imagem vai na primeira parte.
          </p>
          {principalNaoImagem && (
            <p className="text-[12px] font-bold mt-1.5" style={{ color: "#8a5a00" }} data-testid="midia-principal-nao-imagem">
              O anexo principal ({principal!.nome}) não é uma imagem JPG/PNG, então não há o que alternar: todos recebem esse arquivo. Para alternar imagens, use uma imagem como anexo no passo Mensagem.
            </p>
          )}
          <ul className="flex flex-wrap gap-2 mt-2" data-testid="lista-midias">
            {imagens.length === 0 && <li className="text-[12px]" style={{ color: "var(--muted)" }} data-testid="midia-vazia">Nenhuma imagem ainda. {principalNaoImagem ? "" : "Anexe uma imagem no passo Mensagem ou adicione abaixo."}</li>}
            {imagens.map((m) => (
              <li key={m.id} className="rounded-lg p-1.5 text-[11px] w-[110px]" style={{ background: "#fff", border: "1px solid var(--border)" }} data-testid="midia-item" data-principal={m.principal ? "sim" : "nao"}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/arquivos/${m.id}`} alt={m.nome} className="w-full h-[70px] object-cover rounded" />
                <div className="truncate mt-1 font-semibold" title={m.nome}>{m.nome}</div>
                {m.principal
                  ? <span className="chip" style={{ background: "#eef2f0", color: "#51615a" }}>Principal</span>
                  : <button type="button" className="underline font-bold" style={{ color: "#b42318" }} onClick={() => setExtras(extras.filter((x) => x.id !== m.id))} data-testid="midia-remover"><X size={10} /> remover</button>}
              </li>
            ))}
          </ul>
          {poucas && (
            <p className="text-[12px] rounded-lg p-2 mt-2 font-semibold" style={{ background: "#fff7e0", color: "#8a5a00" }} data-testid="aviso-poucas-midias">
              Você anexou só 1 imagem para mais de {LEADS_AVISO_MIDIA} leads. O WhatsApp compara a imagem em si (não o nome do arquivo), e a mesma imagem para todos é um sinal de envio em massa. Adicione outras imagens realmente diferentes.
            </p>
          )}
          {!principalNaoImagem && (
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <FolderOpen size={14} style={{ color: "var(--primary)" }} />
              <input type="file" aria-label="Adicionar imagem extra" accept={TIPOS_IMAGEM_RODIZIO.join(",")} className="input !py-1.5 !w-auto" disabled={!!envio || cheio} data-testid="midia-arquivo"
                onChange={(e) => { const f = e.target.files?.[0]; const campo = e.target; if (!f) return; enviarComProgresso(f, () => { campo.value = ""; }); }} />
              {reaproveitaveis.length > 0 && (
                <select className="input !w-auto !py-1.5" aria-label="Usar uma imagem já enviada" value="" disabled={cheio} data-testid="midia-ja-enviada"
                  onChange={(e) => { const a = reaproveitaveis.find((x) => x.id === e.target.value); if (a) adicionar(a); }}>
                  <option value="">Ou usar uma imagem já enviada…</option>
                  {reaproveitaveis.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
                </select>
              )}
              <span className="text-[11px]" style={{ color: "var(--muted)" }} data-testid="midia-contador">{extras.length} de {MAX_MIDIAS_EXTRAS} extras{cheio ? " (limite)" : ""}</span>
              {envio && (
                <div className="w-full" data-testid="progresso-midia">
                  <div className="text-[12px] font-bold">{envio.guardando ? "Guardando a imagem…" : `Enviando ${envio.nome} — ${envio.pct}%`}</div>
                  <div className="h-2 rounded-full overflow-hidden mt-1" style={{ background: "var(--border)" }} role="progressbar" aria-valuenow={envio.pct} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full" style={{ width: `${envio.guardando ? 100 : envio.pct}%`, background: "var(--primary)", transition: "width .2s" }} />
                  </div>
                </div>
              )}
            </div>
          )}
          <p className="text-[11px] mt-2" style={{ color: "var(--muted)" }} data-testid="midia-nota-copia">
            O sistema recusa a mesma imagem repetida (mesmo conteúdo, mesmo com outro nome). Uma cópia redimensionada ou recomprimida da mesma imagem <b>não é detectada</b>: use imagens realmente diferentes.
          </p>
        </>
      )}
    </div>
  );
}
