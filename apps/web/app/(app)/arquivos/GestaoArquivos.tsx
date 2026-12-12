"use client";

import { Fragment, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { ANEXOS } from "@filapro/db/src/envio";
import { enviarArquivo, excluirArquivo } from "../campanhas/actions";
import { VisorImagem, useVoltarFecha } from "../conversas/MovelWhats";

type A = { id: string; nome: string; tipo: string; tamanho: number; criadoEm: string; campanhas: string[] };
const mb = (b: number) => `${(b / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
const tipoTexto = (t: string) => (t.startsWith("image/") ? "Imagem" : t === "application/pdf" ? "PDF" : t.startsWith("video/") ? "Vídeo" : t.startsWith("audio/") ? "Áudio" : t);

const FILTROS = [["todos", "Todos"], ["image/", "Imagens"], ["application/pdf", "PDF"], ["video/", "Vídeos"], ["audio/", "Áudios"]] as const;
// Ícone do tipo quando não há miniatura (só imagem mostra a foto real)
const icone = (t: string) => (t === "application/pdf" ? "📄" : t.startsWith("video/") ? "🎬" : t.startsWith("audio/") ? "🎧" : "📎");
const diaTexto = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");

// Miniatura: ícone por baixo; a foto real só aparece por cima quando carrega
function Miniatura({ a, cls }: { a: A; cls: string }) {
  return (
    <span className={`relative grid place-items-center overflow-hidden rounded-[10px] text-[20px] ${cls}`} style={{ background: "#eef3f0" }}>
      <span aria-hidden>{icone(a.tipo)}</span>
      {a.tipo.startsWith("image/") && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/arquivos/${a.id}`} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" style={{ opacity: 0 }}
          ref={(el) => { if (el && el.complete && el.naturalWidth > 0) el.style.opacity = "1"; }}
          onLoad={(e) => { e.currentTarget.style.opacity = "1"; }} />
      )}
    </span>
  );
}

// Folha de filtro no celular (abre por baixo; o "voltar" do aparelho fecha só ela)
function FolhaFiltro({ atual, contar, escolher, aoFechar }: { atual: string; contar: (f: string) => number; escolher: (f: string) => void; aoFechar: () => void }) {
  const fechar = useVoltarFecha(aoFechar);
  return (
    <div className="fixed inset-0 z-[60]" data-testid="folha-filtro">
      <button type="button" aria-label="Fechar" className="absolute inset-0" style={{ background: "rgba(0,0,0,.5)" }} onClick={fechar} />
      <div className="absolute inset-x-0 bottom-0 rounded-t-[24px] bg-white px-4 pt-2.5" style={{ paddingBottom: "calc(24px + env(safe-area-inset-bottom))", color: "#13221a" }} role="dialog" aria-label="Mostrar">
        <div className="mx-auto mb-3.5 h-[5px] w-11 rounded-full" style={{ background: "#d5ddd8" }} />
        <h3 className="mb-1.5 text-[18px] font-extrabold">Mostrar</h3>
        {FILTROS.map(([f, rot]) => (
          <button key={f} type="button" data-testid={`opcao-${f === "todos" ? "todos" : rot.toLowerCase()}`} className="flex h-[54px] w-full items-center border-b text-left text-[17px] last:border-0"
            style={{ borderColor: "#e6ece8", color: atual === f ? "var(--primary)" : undefined, fontWeight: atual === f ? 800 : 400 }}
            onClick={() => { escolher(f); fechar(); }}>
            {atual === f ? "✓ " : ""}{rot}<span className="ml-auto text-[15px] font-normal" style={{ color: "#66766d" }}>{contar(f)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export default function GestaoArquivos({ arquivos }: { arquivos: A[] }) {
  const router = useRouter();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  // Abrir o arquivo dentro do app (o "voltar" do celular fecha só o visor, não sai do aplicativo)
  const [visor, setVisor] = useState<{ src: string; nome: string; tipo: "imagem" | "video" | "documento" } | null>(null);
  const [filtro, setFiltro] = useState<string>("todos");
  const [busca, setBusca] = useState("");
  const [marcados, setMarcados] = useState<string[]>([]);
  // Celular: modo "Selecionar" (círculos de marcação) e folha de filtro por tipo
  const [selecionando, setSelecionando] = useState(false);
  const [folha, setFolha] = useState(false);
  const rotuloFiltro = FILTROS.find(([f]) => f === filtro)?.[1] ?? "Todos";

  const contar = (f: string) => (f === "todos" ? arquivos.length : arquivos.filter((a) => a.tipo.startsWith(f)).length);
  // Lista filtrada e agrupada por dia (mais recente primeiro, já vem ordenada do servidor)
  const grupos = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const lista = arquivos.filter((a) => (filtro === "todos" || a.tipo.startsWith(filtro)) && (!q || a.nome.toLowerCase().includes(q)));
    const mapa = new Map<string, A[]>();
    for (const a of lista) { const d = diaTexto(a.criadoEm); mapa.set(d, [...(mapa.get(d) ?? []), a]); }
    return [...mapa.entries()];
  }, [arquivos, filtro, busca]);
  const visiveis = grupos.flatMap(([, l]) => l);
  const todosMarcados = visiveis.length > 0 && visiveis.every((a) => marcados.includes(a.id));

  const abrir = (a: A) => setVisor({ src: `/api/arquivos/${a.id}`, nome: a.nome, tipo: a.tipo.startsWith("image/") ? "imagem" : a.tipo.startsWith("video/") ? "video" : "documento" });
  const alternar = (id: string) => setMarcados((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  const excluirUm = (a: A) => window.confirm(`Excluir ${a.nome}?`) && iniciar(async () => { const r = await excluirArquivo(a.id); toast(r.mensagem, r.ok ? "ok" : "erro"); router.refresh(); });
  // Exclusão em lote: um arquivo por vez; os que estiverem em uso são recusados pelo servidor e avisados
  const excluirLote = () => {
    if (!window.confirm(`Excluir ${marcados.length} arquivo(s)?`)) return;
    iniciar(async () => {
      let feitos = 0; let recusados = 0;
      for (const id of marcados) { const r = await excluirArquivo(id); if (r.ok) feitos++; else recusados++; }
      toast(recusados ? `${feitos} excluído(s); ${recusados} não puderam ser excluídos (em uso).` : `${feitos} arquivo(s) excluído(s).`, recusados ? "erro" : "ok");
      setMarcados([]); router.refresh();
    });
  };

  return (
    <>
      {visor && <VisorImagem src={visor.src} nome={visor.nome} tipo={visor.tipo} aoFechar={() => setVisor(null)} />}
      <input
          id="novo-arquivo"
          type="file"
          className="sr-only"
          accept={ANEXOS.flatMap((a) => a.tipos).join(",")}
          disabled={pendente}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            const fd = new FormData();
            fd.set("arquivo", f);
            iniciar(async () => {
              const r = await enviarArquivo(fd);
              toast(r.mensagem, r.ok ? "ok" : "erro");
              e.target.value = "";
              router.refresh();
            });
          }}
        />
      {/* ===== CELULAR (e tablet): lista simples, "Selecionar", filtro em folha e botão fixo embaixo ===== */}
      <div className="lg:hidden" data-testid="arquivos-celular">
        <div className="flex items-center justify-between">
          <span className="text-[14px]" style={{ color: "var(--muted)" }}>{selecionando ? (marcados.length ? `${marcados.length} selecionado(s)` : "Toque para marcar") : ""}</span>
          {arquivos.length > 0 && (
            <button type="button" data-testid="alternar-selecao" className="px-1 py-2.5 text-[16px] font-extrabold" style={{ color: "var(--primary)" }}
              onClick={() => { setSelecionando((v) => !v); setMarcados([]); }}>{selecionando ? "Cancelar" : "Selecionar"}</button>
          )}
        </div>
        <div className="mb-1.5 mt-1 flex gap-2">
          <input type="search" className="input !h-12 !rounded-[14px] flex-1" placeholder="Buscar arquivo" aria-label="Buscar arquivo" data-testid="busca-arquivo-cel" value={busca} onChange={(e) => setBusca(e.target.value)} />
          {!selecionando && (
            <button type="button" data-testid="abrir-filtro" onClick={() => setFolha(true)} className="h-12 whitespace-nowrap rounded-[14px] border bg-white px-3.5 text-[16px] font-extrabold" style={{ color: "var(--primary)", borderColor: "#e6ece8" }}>
              {rotuloFiltro} ▾
            </button>
          )}
        </div>
        {arquivos.length === 0 ? (
          <div className="px-6 py-16 text-center" style={{ color: "var(--muted)" }}>
            <div className="text-[54px]" aria-hidden>📁</div>
            <h2 className="mb-1.5 mt-2 text-[18px] font-extrabold" style={{ color: "var(--text, inherit)" }}>Nenhum arquivo ainda</h2>
            <p>Envie uma imagem, PDF, vídeo ou áudio para usar nas suas campanhas.</p>
          </div>
        ) : visiveis.length === 0 ? (
          <p className="py-8 text-center text-[14px]" style={{ color: "var(--muted)" }}>Nenhum arquivo encontrado com esse filtro.</p>
        ) : (
          grupos.map(([dia, lista]) => (
            <div key={dia}>
              <div className="px-1 pb-1.5 pt-3.5 text-[13px] font-extrabold" style={{ color: "var(--muted)" }}>{dia === diaTexto(new Date().toISOString()) ? "HOJE" : dia}</div>
              <div className="overflow-hidden rounded-2xl border bg-white" style={{ borderColor: "#e6ece8", color: "#13221a" }}>
                {lista.map((a) => {
                  const sel = marcados.includes(a.id);
                  return (
                    <button key={a.id} type="button" data-testid="linha-arquivo-cel" aria-label={`${selecionando ? "Marcar" : "Abrir"} ${a.nome}`}
                      onClick={() => (selecionando ? alternar(a.id) : abrir(a))}
                      className="flex min-h-[72px] w-full items-center gap-3 border-b px-3.5 py-2.5 text-left last:border-0"
                      style={{ borderColor: "#e6ece8", background: sel ? "var(--primary-soft)" : undefined }}>
                      {selecionando && (
                        <span className="grid h-[26px] w-[26px] flex-none place-items-center rounded-full border-2 text-[15px] font-extrabold text-white"
                          style={sel ? { background: "var(--primary)", borderColor: "var(--primary)" } : { borderColor: "#b9c9c0" }}>{sel ? "✓" : ""}</span>
                      )}
                      <Miniatura a={a} cls="h-[52px] w-[52px] flex-none !rounded-xl" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[16px] font-extrabold">{a.nome}</span>
                        <span className="mt-0.5 block text-[13.5px]" style={{ color: "#66766d" }}>
                          {tipoTexto(a.tipo)} · {mb(a.tamanho)} · {a.campanhas.length ? <b style={{ color: "var(--primary)" }}>{a.campanhas.length === 1 ? "Em 1 campanha" : `Em ${a.campanhas.length} campanhas`}</b> : "Sem uso"}
                        </span>
                      </span>
                      {!selecionando && <span className="text-[22px]" style={{ color: "#b0bcb5" }} aria-hidden>›</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        )}
        {/* Botão principal fixo, acima do menu de baixo (não cobre o botão "Criar") */}
        <div className="fixed inset-x-4 z-[45]" style={{ bottom: "calc(100px + env(safe-area-inset-bottom))" }}>
          {selecionando && marcados.length > 0 ? (
            <button type="button" data-testid="excluir-lote-cel" disabled={pendente} onClick={excluirLote}
              className="grid h-[52px] w-full place-items-center rounded-2xl text-[17px] font-extrabold text-white" style={{ background: "#d92d20", boxShadow: "0 6px 18px rgba(217,45,32,.3)" }}>
              Excluir {marcados.length} {marcados.length === 1 ? "arquivo" : "arquivos"}
            </button>
          ) : !selecionando ? (
            <label htmlFor="novo-arquivo" data-testid="enviar-arquivo-cel" className="grid h-[52px] w-full cursor-pointer place-items-center rounded-2xl text-[17px] font-extrabold text-white" style={{ background: "var(--primary)", boxShadow: "0 6px 18px rgba(14,159,90,.35)" }}>
              {pendente ? "Enviando…" : "＋ Enviar arquivo"}
            </label>
          ) : null}
        </div>
        {folha && <FolhaFiltro atual={filtro} contar={contar} escolher={setFiltro} aoFechar={() => setFolha(false)} />}
      </div>

      {/* ===== COMPUTADOR: tabela com seleção em lote (opção D) ===== */}
      <div className="hidden lg:block">
        <p className="mt-2 text-[12px]" style={{ color: "var(--muted)" }}>{`Limites: ${ANEXOS.map((a) => `${a.rotulo} até ${a.maxMB} MB`).join(" • ")}.`}</p>
      {/* Filtros, busca e envio */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {FILTROS.map(([f, rot]) => (
          <button key={f} type="button" data-testid={`filtro-${f === "todos" ? "todos" : rot.toLowerCase()}`} onClick={() => setFiltro(f)}
            className="rounded-full border px-3.5 py-1.5 text-[13px] font-bold"
            style={filtro === f ? { background: "var(--primary)", borderColor: "var(--primary)", color: "#fff" } : { background: "#fff", borderColor: "var(--border, #dfe7e2)", color: "var(--muted)" }}>
            {rot} {contar(f)}
          </button>
        ))}
        <input type="search" className="input !w-full sm:!w-[260px] !py-2" placeholder="Buscar arquivo" aria-label="Buscar arquivo" data-testid="busca-arquivo" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <label htmlFor="novo-arquivo" className="btn-primary sm:ml-auto w-full sm:w-auto text-center cursor-pointer !min-h-[48px] sm:!min-h-0" data-testid="enviar-arquivo">
          {pendente ? "Enviando…" : "＋ Enviar arquivo"}
        </label>
      </div>

      {/* Barra de ações em lote: só aparece com arquivos marcados */}
      {marcados.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl px-4 py-2.5 text-white" style={{ background: "#13221a" }} data-testid="barra-lote">
          <b className="text-[14px]">{marcados.length} selecionado(s)</b>
          <button type="button" className="rounded-lg border border-white/30 px-3 py-1.5 text-[13px] font-bold" onClick={() => setMarcados([])}>Limpar seleção</button>
          <button type="button" className="rounded-lg px-3 py-1.5 text-[13px] font-bold sm:ml-auto" style={{ background: "#d92d20" }} disabled={pendente} onClick={excluirLote} data-testid="excluir-lote">Excluir selecionados</button>
        </div>
      )}

      <div className="card mt-3 !p-0 overflow-hidden">
        {arquivos.length === 0 ? (
          <p className="p-4 text-[13px]" style={{ color: "var(--muted)" }}>Nenhum arquivo ainda. Envie aqui ou na aba Mensagem da campanha.</p>
        ) : visiveis.length === 0 ? (
          <p className="p-4 text-[13px]" style={{ color: "var(--muted)" }}>Nenhum arquivo encontrado com esse filtro.</p>
        ) : (
          <div className="table-wrap">
            <table className="w-full" style={{ fontSize: 13.5 }}>
              <thead className="hidden md:table-header-group">
                <tr>
                  <th className="w-10"><input type="checkbox" aria-label="Marcar todos" className="h-[18px] w-[18px]" checked={todosMarcados} onChange={() => setMarcados(todosMarcados ? [] : visiveis.map((a) => a.id))} /></th>
                  <th className="w-14"></th><th>Arquivo</th><th>Tipo</th><th>Tamanho</th><th>Usado em</th><th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {grupos.map(([dia, lista]) => (
                  <Fragment key={dia}>
                    <tr><td colSpan={7} className="!py-2 text-[12px] font-extrabold tracking-wide" style={{ background: "#f7f9f8", color: "var(--muted)" }}>{dia}</td></tr>
                    {lista.map((a) => {
                      const sel = marcados.includes(a.id);
                      return (
                        <tr key={a.id} style={sel ? { background: "var(--primary-soft)" } : undefined}>
                          <td className="w-10"><input type="checkbox" aria-label={`Marcar ${a.nome}`} className="h-[22px] w-[22px] md:h-[18px] md:w-[18px]" checked={sel} onChange={() => alternar(a.id)} /></td>
                          <td className="w-14">
                            <button type="button" onClick={() => abrir(a)} aria-label={`Abrir ${a.nome}`} className="relative grid h-12 w-12 place-items-center overflow-hidden rounded-[10px] text-[20px] md:h-11 md:w-11" style={{ background: "#eef3f0" }}>
                              {/* Ícone por baixo; a foto real só aparece por cima quando carrega */}
                              <span aria-hidden>{icone(a.tipo)}</span>
                              {a.tipo.startsWith("image/") && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={`/api/arquivos/${a.id}`} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" style={{ opacity: 0 }}
                                  ref={(el) => { if (el && el.complete && el.naturalWidth > 0) el.style.opacity = "1"; }}
                                  onLoad={(e) => { e.currentTarget.style.opacity = "1"; }} />
                              )}
                            </button>
                          </td>
                          <td className="font-bold [overflow-wrap:anywhere]">
                            <a href={`/api/arquivos/${a.id}`} className="md:underline" data-testid="abrir-arquivo" onClick={(e) => { e.preventDefault(); abrir(a); }}>{a.nome}</a>
                            {/* Resumo só no celular: tipo, tamanho e uso numa linha */}
                            <div className="mt-0.5 text-[12.5px] font-normal md:hidden" style={{ color: "var(--muted)" }}>
                              {tipoTexto(a.tipo)} · {mb(a.tamanho)} · {a.campanhas.length ? a.campanhas.join(", ") : "Sem uso"}
                            </div>
                          </td>
                          <td className="hidden md:table-cell">{tipoTexto(a.tipo)}</td>
                          <td className="hidden md:table-cell" style={{ whiteSpace: "nowrap" }}>{mb(a.tamanho)}</td>
                          <td className="hidden md:table-cell">
                            {a.campanhas.length
                              ? <span className="rounded-full px-2.5 py-0.5 text-[12.5px] font-bold" style={{ background: "var(--primary-soft)", color: "var(--primary-dark)" }}>{a.campanhas.join(", ")}</span>
                              : <span style={{ color: "var(--muted)" }}>Sem uso</span>}
                          </td>
                          <td className="hidden md:table-cell">
                            <button type="button" className="btn-ghost !py-1 !px-2 !text-[12px]" onClick={() => abrir(a)}>Abrir</button>{" "}
                            <button className="btn-ghost !py-1 !px-2 !text-[12px]" style={{ color: "#b42318" }} disabled={pendente} onClick={() => excluirUm(a)}>Excluir</button>
                          </td>
                        </tr>
                      );
                    })}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      </div>
    </>
  );
}
