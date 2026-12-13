"use client";

// Painel da Camada 6 — Variação de Mídia (antibloqueio em camadas, decisão #236).
// Mostra as imagens que se alternam (o anexo principal do passo Mensagem, quando é imagem, mais até 4 extras), deixa adicionar e remover
// extras e avisa quando há poucas imagens para a quantidade de leads. O envio sorteia a imagem de cada lead sem repetir a do lead anterior.
import { useEffect, useState } from "react";
import { Check, FolderOpen, X } from "@/components/icons";
import { impressaoDaImagem, selosDasImagens } from "@/lib/imagem-similar";
import { useToast } from "@/components/app/Toast";
import { MAX_LINKS, MARCADOR_LINK, linkValido, MAX_MIDIAS_EXTRAS, TIPOS_IMAGEM_RODIZIO, avisoPoucasMidias, ehImagemRodizio, LEADS_AVISO_MIDIA } from "@filapro/db/src/midia";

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
  /** Links alternados (decisão #237): o marcador {link} da mensagem vira um deles */
  links: string[];
  setLinks: (l: string[]) => void;
  /** A mensagem (ou alguma versão) já usa {link}? */
  usaMarcador: boolean;
  inserirMarcador: () => void;
};

export default function MidiasCampanha({ principal, extras, setExtras, arquivos, variar, totalLeads, links, setLinks, usaMarcador, inserirMarcador }: PainelMidiasProps) {
  const [novoLink, setNovoLink] = useState("");
  const toast = useToast();
  const [envio, setEnvio] = useState<{ nome: string; pct: number; guardando: boolean } | null>(null);
  const principalNaoImagem = !!principal && !ehImagemRodizio(principal);
  const imagens: (ArquivoInfo & { principal?: boolean })[] = [
    ...(principal && ehImagemRodizio(principal) ? [{ ...principal, principal: true }] : []),
    ...extras,
  ];
  // Selo verde/vermelho (decisão #266): a imagem é vista como diferente das anteriores da campanha? Comparação visual feita no navegador
  const [impressoes, setImpressoes] = useState<Record<string, string | null>>({});
  const chaveImagens = imagens.map((i) => i.id).join(",");
  useEffect(() => {
    let vivo = true;
    for (const m of imagens) {
      if (m.id in impressoes) continue;
      void impressaoDaImagem(`/api/arquivos/${m.id}`).then((h) => { if (vivo) setImpressoes((a) => ({ ...a, [m.id]: h })); });
    }
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveImagens]);
  const selos = selosDasImagens(imagens.map((m) => impressoes[m.id] ?? null));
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

  function adicionarLink() {
    const t = novoLink.trim();
    if (!linkValido(t)) { toast("Link inválido. Use um endereço completo começando com https://", "erro"); return; }
    if (links.some((l) => l.toLowerCase() === t.toLowerCase())) { toast("Este link já está na lista.", "erro"); return; }
    setLinks([...links, t]); setNovoLink("");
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
            {imagens.map((m, idx) => {
              const selo = selos[idx];
              return (
              <li key={m.id} className="rounded-lg p-1.5 text-[11px] w-[110px]" style={{ background: "#fff", border: "1px solid var(--border)" }} data-testid="midia-item" data-principal={m.principal ? "sim" : "nao"}>
                <div className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/arquivos/${m.id}`} alt={m.nome} className="w-full h-[70px] object-cover rounded" />
                  {selo && (
                    <span className="absolute top-1 right-1 w-[22px] h-[22px] rounded-full flex items-center justify-center text-white shadow" style={{ background: selo.ok ? "#12a150" : "#d92d20" }}
                      data-testid="selo-imagem" data-selo={selo.ok ? "ok" : "parecida"}
                      title={selo.ok ? "Diferente das outras imagens da campanha: o WhatsApp deve ver como imagem nova." : `Parecida demais com a imagem ${selo.parecidaCom}: o WhatsApp pode ver como a mesma imagem. Troque por outra realmente diferente.`}>
                      {selo.ok ? <Check size={14} /> : <X size={14} />}
                    </span>
                  )}
                </div>
                <div className="truncate mt-1 font-semibold" title={m.nome}>{m.nome}</div>
                {m.principal
                  ? <span className="chip" style={{ background: "#eef2f0", color: "#51615a" }}>Principal</span>
                  : <button type="button" className="underline font-bold" style={{ color: "#b42318" }} onClick={() => setExtras(extras.filter((x) => x.id !== m.id))} data-testid="midia-remover"><X size={10} /> remover</button>}
                {selo && !selo.ok && <div className="mt-1 font-bold" style={{ color: "#b42318" }} data-testid="selo-motivo">Parecida com a imagem {selo.parecidaCom}</div>}
              </li>
              );
            })}
          </ul>
          {selos.some((x) => x && !x.ok) && (
            <p className="text-[12px] rounded-lg p-2 mt-2 font-semibold" style={{ background: "#fef3f2", color: "#b42318" }} data-testid="aviso-imagem-parecida">
              Há imagem com X vermelho: ela é parecida demais com outra da campanha e o WhatsApp pode ver como a mesma imagem. Troque por uma realmente diferente (outra foto ou outro layout, não só um recorte ou outro tamanho). É só um aviso: você pode manter.
            </p>
          )}
          {poucas && (
            <p className="text-[12px] rounded-lg p-2 mt-2 font-semibold" style={{ background: "#fff7e0", color: "#8a5a00" }} data-testid="aviso-poucas-midias">
              Você anexou só 1 imagem para mais de {LEADS_AVISO_MIDIA} leads. O WhatsApp compara a imagem em si (não o nome do arquivo), e a mesma imagem para todos é um sinal de envio em massa. Adicione outras imagens realmente diferentes.
            </p>
          )}
          {!principalNaoImagem && (
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <FolderOpen size={14} style={{ color: "var(--primary)" }} />
              <input type="file" aria-label="Adicionar imagem extra" accept={TIPOS_IMAGEM_RODIZIO.join(",")} className="input !py-1.5 !w-full max-w-full min-w-0" disabled={!!envio || cheio} data-testid="midia-arquivo"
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
            O sistema recusa a mesma imagem repetida (mesmo conteúdo, mesmo com outro nome). O <b>check verde</b> ou o <b>X vermelho</b> sobre cada imagem mostra se ela parece diferente das outras (comparação visual feita pelo sistema; o WhatsApp não publica o critério dele, então é uma estimativa conservadora). Cópia ajustada (outro tamanho ou compressão) ganha X vermelho.
          </p>
        </>
      )}
      {/* Links alternados (decisão #237) */}
      <div className="mt-3 pt-3" style={{ borderTop: "1px dashed var(--border)" }} data-testid="painel-links">
        <b className="text-[12px]">Links alternados (até {MAX_LINKS})</b>
        <p className="text-[12px]" style={{ color: "var(--muted)" }}>
          Escreva <b>{MARCADOR_LINK}</b> na mensagem onde o link deve aparecer: cada lead recebe um dos links abaixo{variar ? ", sem repetir o do lead anterior" : " (com a camada desligada, sempre o primeiro)"}. Só endereços https://.
        </p>
        <ul className="flex flex-col gap-1 mt-1.5" data-testid="lista-links">
          {links.map((l, i) => (
            <li key={l} className="flex items-center gap-2 text-[12px] rounded-lg px-2 py-1" style={{ background: "#fff", border: "1px solid var(--border)" }} data-testid="link-item">
              <span className="flex-1 break-all">{l}</span>
              <button type="button" className="underline font-bold shrink-0" style={{ color: "#b42318" }} onClick={() => setLinks(links.filter((_, k) => k !== i))} data-testid="link-remover">remover</button>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-2 mt-1.5">
          <input className="input !py-1.5 flex-1 min-w-[220px]" placeholder="https://seusite.com.br/oferta" aria-label="Novo link" value={novoLink} disabled={links.length >= MAX_LINKS} data-testid="link-novo"
            onChange={(e) => setNovoLink(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); adicionarLink(); } }} />
          <button type="button" className="btn-ghost !py-1 !px-3 !text-[12px]" onClick={adicionarLink} disabled={links.length >= MAX_LINKS || !novoLink.trim()} data-testid="link-adicionar">Adicionar link</button>
          <button type="button" className="btn-ghost !py-1 !px-3 !text-[12px]" onClick={inserirMarcador} disabled={usaMarcador} data-testid="link-inserir">Inserir {MARCADOR_LINK} na mensagem</button>
          <span className="text-[11px]" style={{ color: "var(--muted)" }}>{links.length} de {MAX_LINKS} links</span>
        </div>
        {links.length > 0 && !usaMarcador && (
          <p className="text-[12px] rounded-lg p-2 mt-2 font-semibold" style={{ background: "#fff7e0", color: "#8a5a00" }} data-testid="aviso-link-sem-marcador">
            Você cadastrou links, mas a mensagem não tem {MARCADOR_LINK}: os links não serão enviados. Use o botão “Inserir {MARCADOR_LINK} na mensagem” ou escreva {MARCADOR_LINK} no texto.
          </p>
        )}
        {usaMarcador && links.length === 0 && (
          <p className="text-[12px] rounded-lg p-2 mt-2 font-semibold" style={{ background: "#ffeef0", color: "#b42318" }} role="alert" data-testid="aviso-marcador-sem-link">
            A mensagem usa {MARCADOR_LINK}, mas não há nenhum link. Adicione pelo menos um: a campanha não inicia assim.
          </p>
        )}
        {usaMarcador && links.length === 1 && totalLeads > LEADS_AVISO_MIDIA && (
          <p className="text-[12px] rounded-lg p-2 mt-2 font-semibold" style={{ background: "#fff7e0", color: "#8a5a00" }} data-testid="aviso-poucos-links">
            Só 1 link para mais de {LEADS_AVISO_MIDIA} leads: o mesmo link para todos é um sinal de envio em massa. Adicione outros links.
          </p>
        )}
      </div>
    </div>
  );
}
