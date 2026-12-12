"use client";

// Peças do celular das Conversas IA, no estilo do WhatsApp: painel de emojis, prévia da foto tirada (com legenda)
// e ajudantes de data/foto. Só o celular usa estas peças; o computador não muda.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** Marca de entrega do balão: um check cinza = enviada; dois cinza = entregue; dois azuis = lida */
export function Checks({ n }: { n: number }) {
  const lida = n >= 3, entregue = n >= 2;
  const cor = lida ? "#53bdeb" : "#8696a0";
  return (
    <svg viewBox="0 0 20 12" width="16" height="10" fill="none" stroke={cor} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
      data-testid="marcas-entrega" data-entrega={lida ? "lida" : entregue ? "entregue" : "enviada"} aria-label={lida ? "Lida" : entregue ? "Entregue" : "Enviada"}>
      {entregue ? <path d="M1 6.5l3.5 3.5L11 2.5M8 9l1.5 1L16 2.5" /> : <path d="M4 6.5l3.5 3.5L15 2.5" />}
    </svg>
  );
}

/** Nome do dia entre as mensagens: Hoje, Ontem ou dia/mês/ano */
export function rotuloDia(iso: string) {
  const d = new Date(iso), hoje = new Date();
  const dia = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dif = Math.round((dia(hoje) - dia(d)) / 86400000);
  if (dif <= 0) return "Hoje";
  if (dif === 1) return "Ontem";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

/** Foto do celular grande demais (3 a 10 MB): reduz para no máximo 1600 px em JPEG, para caber no limite de 5 MB das imagens */
export async function comprimirFoto(arq: File): Promise<File> {
  try {
    const url = URL.createObjectURL(arq);
    const img = await new Promise<HTMLImageElement>((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = erro; i.src = url; });
    const f = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * f); c.height = Math.round(img.naturalHeight * f);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.82));
    if (!blob) return arq;
    return new File([blob], `foto-${Date.now()}.jpg`, { type: "image/jpeg" });
  } catch { return arq; }
}

const CATEGORIAS: { icone: string; nome: string; lista: string }[] = [
  { icone: "😀", nome: "Carinhas", lista: "😀😃😄😁😆😅😂🤣🥲☺️😊😇🙂🙃😉😌😍🥰😘😗😙😚😋😛😜🤪😝🤑🤗🤭🤫🤔🤐🤨😐😑😶😏😒🙄😬🤥😔😪🤤😴😷🤒🤕🤢🤮🤧🥵🥶🥴😵🤯🤠🥳😎🤓🧐😕😟🙁☹️😮😯😲😳🥺😦😧😨😰😥😢😭😱😖😣😞😓😩😫🥱😤😡😠🤬" },
  { icone: "👍", nome: "Gestos", lista: "👍👎👌🤌🤏✌️🤞🤟🤘🤙👈👉👆👇☝️👋🤚🖐️✋🖖👏🙌👐🤲🤝🙏💪✍️🤳" },
  { icone: "❤️", nome: "Corações", lista: "❤️🧡💛💚💙💜🖤🤍🤎💔❣️💕💞💓💗💖💘💝💟😍🥰😘" },
  { icone: "⭐", nome: "Símbolos", lista: "🔥✨⭐🌟💫🎉🎊🎁🏆🥇📞📱💻📷🎥📌📍✅❌⚠️❗❓💯💰💸🏠🚗⏰📅📩📎🔒🔑📢🔔💡📈🤝🛒" },
  { icone: "🍕", nome: "Comida", lista: "🍎🍌🍇🍓🍉🍕🍔🍟🌭🍿☕🍺🍷🥂🎂🍰🍫🍩🍪🥗🍝🍣" },
  { icone: "🐶", nome: "Natureza", lista: "🐶🐱🐭🐹🐰🦊🐻🐼🐨🐯🦁🐮🐷🐸🐵🐔🦋🌹🌻🌴🌈☀️🌙⛅🌧️" },
];

/** Painel de emojis (no lugar do teclado), com abas por assunto e a tecla de apagar */
export function PainelEmojis({ aoEscolher, aoApagar }: { aoEscolher: (e: string) => void; aoApagar: () => void }) {
  const [aba, setAba] = useState(0);
  const itens = Array.from(new Intl.Segmenter("pt-BR", { granularity: "grapheme" }).segment(CATEGORIAS[aba].lista), (x) => x.segment);
  return (
    <div className="shrink-0 flex flex-col" style={{ height: 270, background: "var(--surface-solid, #fff)", borderTop: "1px solid var(--border)" }} data-testid="painel-emojis">
      <div className="flex items-center px-1" style={{ borderBottom: "1px solid var(--border)" }}>
        <div className="flex flex-1 overflow-x-auto no-scrollbar" role="tablist" aria-label="Emojis">
          {CATEGORIAS.map((c, i) => (
            <button key={c.nome} type="button" role="tab" aria-selected={aba === i} aria-label={c.nome} onClick={() => setAba(i)}
              className="!bg-transparent !border-0 !shadow-none px-3 py-2 text-[22px] leading-none shrink-0" style={{ borderBottom: `3px solid ${aba === i ? "var(--primary)" : "transparent"}`, opacity: aba === i ? 1 : 0.6 }}>{c.icone}</button>
          ))}
        </div>
        <button type="button" aria-label="Apagar" data-testid="emoji-apagar" onClick={aoApagar} className="!bg-transparent !border-0 !shadow-none px-3 py-2 text-[20px]">⌫</button>
      </div>
      <div className="grid grid-cols-8 gap-y-1 px-2 py-2 overflow-y-auto flex-1 content-start">
        {itens.map((e, i) => (
          <button key={`${e}-${i}`} type="button" onClick={() => aoEscolher(e)} className="!bg-transparent !border-0 !shadow-none text-[27px] leading-none py-1.5" data-testid="emoji">{e}</button>
        ))}
      </div>
    </div>
  );
}

/** Foto recém-tirada: tela cheia escura com a imagem, campo de legenda e botão verde de enviar (como no WhatsApp) */
export function PreviaFoto({ arquivo, nome, tipo = "imagem", enviando, erro, aoEnviar, aoCancelar }: { arquivo: File | null; nome?: string; tipo?: "imagem" | "video" | "audio" | "documento"; enviando: boolean; erro?: string; aoEnviar: (legenda: string) => void; aoCancelar: () => void }) {
  const [url, setUrl] = useState("");
  const [legenda, setLegenda] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!arquivo || tipo !== "imagem") return; const u = URL.createObjectURL(arquivo); setUrl(u); return () => URL.revokeObjectURL(u); }, [arquivo, tipo]);
  return createPortal(
    <div className="fixed inset-0 z-[95] flex flex-col" style={{ background: "#000" }} role="dialog" aria-modal="true" aria-label={tipo === "imagem" ? "Enviar foto" : "Enviar arquivo"} data-testid="previa-foto">
      <div className="h-[56px] flex items-center px-3 shrink-0 pt-[var(--safe-area-inset-top)]">
        <button type="button" onClick={aoCancelar} aria-label="Cancelar" className="!bg-transparent !border-0 !shadow-none text-white text-[26px] leading-none p-2">✕</button>
      </div>
      <div className="flex-1 min-h-0 flex items-center justify-center p-2">
        {tipo === "imagem" ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          url && <img src={url} alt="Foto para enviar" className="max-w-full max-h-full object-contain" data-testid="previa-foto-img" />
        ) : (
          <div className="flex flex-col items-center gap-3 p-6 text-center text-white" data-testid="previa-arquivo">
            <span className="text-[56px] leading-none" aria-hidden="true">{tipo === "video" ? "🎬" : tipo === "audio" ? "🎧" : "📄"}</span>
            <b className="text-[16px] [overflow-wrap:anywhere]">{nome}</b>
          </div>
        )}
      </div>
      {/* O aviso de erro fica aqui dentro: o aviso comum ficava escondido atrás desta tela */}
      {erro && <p className="shrink-0 mx-2 mb-1 rounded-xl px-3 py-2 text-[13.5px]" style={{ background: "#fdecea", color: "#b42318" }} role="alert" data-testid="erro-foto-envio">{erro}</p>}
      <div className="shrink-0 flex items-end gap-2 p-2 pb-[calc(8px+env(safe-area-inset-bottom))]" style={{ background: "rgba(0,0,0,.6)" }}>
        <input ref={ref} className="flex-1 min-w-0 rounded-3xl px-4 py-3 text-[16px] outline-none" style={{ background: "#202c33", color: "#e9edef", border: 0 }} placeholder="Adicionar legenda..." maxLength={1000} value={legenda} onChange={(e) => setLegenda(e.target.value)} aria-label="Legenda" disabled={enviando} data-testid="legenda-foto" />
        <button type="button" disabled={enviando} onClick={() => aoEnviar(legenda.trim())} aria-label="Enviar" data-testid="enviar-foto" className="!rounded-full !w-12 !h-12 !p-0 flex items-center justify-center shrink-0 !border-0" style={{ background: "var(--primary)", color: "#fff" }}>
          {enviando ? <span className="w-5 h-5 rounded-full border-2 border-white/40 border-t-white animate-spin" aria-label="Enviando" /> : <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M3 20l18-8L3 4v6l12 2-12 2z" /></svg>}
        </button>
      </div>
    </div>, document.body);
}

/** Visor de imagem, vídeo ou documento da conversa, dentro do app (tela cheia preta). O botão "voltar" do celular fecha o visor em vez de sair do aplicativo. */
/** Faz o "voltar" do aparelho fechar só esta tela por cima (em vez de sair da conversa/do app). Devolve a função de fechar para usar nos botões. */
export function useVoltarFecha(aoFechar: () => void) {
  useEffect(() => {
    try { if (!window.history.state?.visorImagem) window.history.pushState({ ...(window.history.state ?? {}), visorImagem: true }, ""); } catch { /* sem histórico: o botão ainda fecha */ }
    const voltou = () => aoFechar();
    window.addEventListener("popstate", voltou);
    return () => window.removeEventListener("popstate", voltou);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return () => { try { if (window.history.state?.visorImagem) { window.history.back(); return; } } catch { /* nada */ } aoFechar(); };
}

export function VisorImagem({ src, nome, tipo = "imagem", aoFechar }: { src: string; nome: string; tipo?: "imagem" | "video" | "documento"; aoFechar: () => void }) {
  // ✕ e toque na imagem: voltam um passo no histórico (o mesmo que o "voltar" do aparelho)
  const fechar = useVoltarFecha(aoFechar);
  return createPortal(
    <div className="fixed inset-0 z-[96] flex flex-col" style={{ background: "#000" }} role="dialog" aria-modal="true" aria-label={tipo === "imagem" ? "Imagem" : tipo === "video" ? "Vídeo" : "Documento"} data-testid="visor-imagem">
      <div className="h-[56px] flex items-center px-3 shrink-0 pt-[var(--safe-area-inset-top)]">
        <button type="button" onClick={fechar} aria-label="Fechar imagem" data-testid="fechar-visor" className="!bg-transparent !border-0 !shadow-none text-white text-[26px] leading-none p-2">✕</button>
      </div>
      {tipo === "imagem" && (
        <div className="flex-1 min-h-0 flex items-center justify-center p-1" onClick={fechar}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={nome} className="max-w-full max-h-full object-contain" />
        </div>
      )}
      {tipo === "video" && (
        <div className="flex-1 min-h-0 flex items-center justify-center p-1">
          <video src={src} controls autoPlay playsInline className="max-w-full max-h-full" data-testid="visor-video" />
        </div>
      )}
      {tipo === "documento" && (
        // Documento: o celular nem sempre mostra PDF dentro da tela; então mostra o nome e baixa o arquivo sem sair do app
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-4 p-6 text-center text-white">
          <span className="text-[56px] leading-none" aria-hidden="true">📄</span>
          <b className="text-[16px] [overflow-wrap:anywhere]">{nome}</b>
          <a href={src} download={nome} className="btn-primary !px-6" data-testid="baixar-documento">Baixar arquivo</a>
        </div>
      )}
    </div>, document.body);
}

// Ícones da caixa de escrever (traço fino cinza, como no WhatsApp)
const traco = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;
export const IcEmoji = () => (<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" {...traco}><circle cx="12" cy="12" r="9.2" /><path d="M8.2 14.2c1 1.5 2.3 2.2 3.8 2.2s2.8-.7 3.8-2.2" /><circle cx="9" cy="9.8" r=".9" fill="currentColor" stroke="none" /><circle cx="15" cy="9.8" r=".9" fill="currentColor" stroke="none" /></svg>);
export const IcTeclado = () => (<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" {...traco}><rect x="2.5" y="5.5" width="19" height="13" rx="2.5" /><path d="M6 9.5h.01M9.5 9.5h.01M13 9.5h.01M16.5 9.5h.01M7 14.5h10" /></svg>);
export const IcClipe = () => (<svg viewBox="0 0 24 24" width="25" height="25" aria-hidden="true" {...traco}><path d="M20 11.5l-8.2 8.2a5 5 0 0 1-7.1-7.1l8.9-8.9a3.4 3.4 0 0 1 4.8 4.8l-8.9 8.9a1.8 1.8 0 0 1-2.5-2.5l8.2-8.2" transform="rotate(-8 12 12)" /></svg>);
export const IcCamera = () => (<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" {...traco}><path d="M4 7.5h3l1.6-2.3h6.8L17 7.5h3a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 20 19.5H4A1.5 1.5 0 0 1 2.5 18V9A1.5 1.5 0 0 1 4 7.5z" /><circle cx="12" cy="13.2" r="3.6" /></svg>);
export const IcMic = () => (<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" fill="currentColor"><path d="M12 14.5a3.2 3.2 0 0 0 3.2-3.2V6.2a3.2 3.2 0 1 0-6.4 0v5.1a3.2 3.2 0 0 0 3.2 3.2z" /><path d="M6.2 11.3a.9.9 0 0 1 1.8 0 4 4 0 0 0 8 0 .9.9 0 0 1 1.8 0 5.8 5.8 0 0 1-4.9 5.7V19h2.1a.9.9 0 0 1 0 1.8H9a.9.9 0 0 1 0-1.8h2.1v-2a5.8 5.8 0 0 1-4.9-5.7z" /></svg>);
export const IcEnviar = () => (<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="currentColor"><path d="M3 20l18-8L3 4v6l12 2-12 2z" /></svg>);

const fino = { fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const IcGaleria = () => (<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" {...fino}><rect x="3" y="4" width="18" height="16" rx="2.5" /><circle cx="9" cy="10" r="1.6" /><path d="M21 16l-5-5-8 9" /></svg>);
const IcCam = () => (<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" {...fino}><path d="M4 7.5h3l1.6-2.3h6.8L17 7.5h3a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 20 19.5H4A1.5 1.5 0 0 1 2.5 18V9A1.5 1.5 0 0 1 4 7.5z" /><circle cx="12" cy="13.2" r="3.6" /></svg>);
const IcDoc = () => (<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" {...fino}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></svg>);
const IcVideo = () => (<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" {...fino}><rect x="3" y="6" width="13" height="12" rx="2.5" /><path d="M16 10.5l5-3v9l-5-3z" /></svg>);
const IcAudio = () => (<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" {...fino}><path d="M4 14v-2a8 8 0 0 1 16 0v2" /><rect x="3" y="14" width="4" height="6" rx="1.5" /><rect x="17" y="14" width="4" height="6" rx="1.5" /></svg>);
const IcPasta = () => (<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" {...fino}><path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>);

/** Folha de anexos (clipe), como no WhatsApp: sobe de baixo com botões redondos. Só o que o FilaPro envia de verdade. */
export function FolhaAnexos({ arquivos, aoEscolher, aoEscolherDosArquivos, aoFechar }: {
  arquivos: { id: string; nome: string }[];
  aoEscolher: (f: File, tipo: "imagem" | "video" | "audio" | "documento") => void;
  aoEscolherDosArquivos: (f: { id: string; nome: string }) => void;
  aoFechar: () => void;
}) {
  const fechar = useVoltarFecha(aoFechar);
  const [lista, setLista] = useState(false);
  const [escolhaCamera, setEscolhaCamera] = useState(false);
  const galeria = useRef<HTMLInputElement>(null), camera = useRef<HTMLInputElement>(null), doc = useRef<HTMLInputElement>(null), video = useRef<HTMLInputElement>(null), audio = useRef<HTMLInputElement>(null);
  const entrada = (ref: React.RefObject<HTMLInputElement | null>, tipo: "imagem" | "video" | "audio" | "documento", accept: string, capture?: boolean, testid?: string) => (
    <input ref={ref} type="file" accept={accept} {...(capture ? { capture: "environment" as const } : {})} className="sr-only" tabIndex={-1} data-testid={testid}
      onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { aoEscolher(f, tipo); fechar(); } }} />
  );
  const botao = (rotulo: string, icone: ReactNode, aoTocar: () => void, testid: string) => (
    <button type="button" onClick={aoTocar} data-testid={testid} className="!bg-transparent !border-0 !shadow-none !p-0 flex flex-col items-center gap-1.5 text-[12.5px] min-w-0" style={{ color: "var(--text)" }}>
      <span className="w-[58px] h-[46px] rounded-full grid place-items-center" style={{ border: "1px solid var(--border)", color: "var(--primary)", background: "var(--surface-solid, #fff)" }}>{icone}</span>
      <span className="truncate max-w-full">{rotulo}</span>
    </button>
  );
  return createPortal(
    <div className="fixed inset-0 z-[90]" data-testid="folha-anexos">
      <button type="button" className="absolute inset-0 w-full h-full !bg-transparent !border-0" style={{ background: "rgba(8,16,12,.45)" }} aria-label="Fechar" onClick={fechar} />
      <div className="absolute inset-x-0 bottom-0 rounded-t-[22px] px-3 pt-2.5 pb-[calc(16px+env(safe-area-inset-bottom))] max-h-[70dvh] overflow-y-auto" style={{ background: "var(--surface-solid, #fff)", boxShadow: "0 -6px 24px rgba(0,0,0,.25)" }} role="dialog" aria-modal="true" aria-label="Anexar">
        <div className="mx-auto w-10 h-1 rounded-full mb-3" style={{ background: "var(--border)" }} />
        {!lista ? (
          <div className="grid grid-cols-3 gap-y-4 gap-x-2 text-center">
            {botao("Galeria", <IcGaleria />, () => galeria.current?.click(), "anexo-galeria")}
            {botao("Câmera", <IcCam />, () => setEscolhaCamera(true), "anexo-camera")}
            {botao("Documento", <IcDoc />, () => doc.current?.click(), "anexo-documento")}
            {botao("Vídeo", <IcVideo />, () => video.current?.click(), "anexo-video")}
            {botao("Áudio", <IcAudio />, () => audio.current?.click(), "anexo-audio")}
            {botao("Meus arquivos", <IcPasta />, () => setLista(true), "anexo-meus-arquivos")}
          </div>
        ) : (
          <div data-testid="lista-meus-arquivos">
            <b className="text-[15px] block mb-2">Meus arquivos</b>
            {arquivos.length === 0 && <p className="text-[13.5px]" style={{ color: "var(--muted)" }}>Nenhum arquivo ainda. Envie na tela Arquivos.</p>}
            <ul className="max-h-[50dvh] overflow-y-auto">
              {arquivos.map((f) => (
                <li key={f.id}><button type="button" className="w-full text-left py-3 px-1 text-[15px] !bg-transparent !border-0 !shadow-none [overflow-wrap:anywhere]" data-testid="meu-arquivo" onClick={() => { aoEscolherDosArquivos(f); fechar(); }}>📄 {f.nome}</button></li>
              ))}
            </ul>
          </div>
        )}
        {entrada(galeria, "imagem", "image/jpeg,image/png", false, "entrada-galeria")}
        {escolhaCamera && <EscolhaCamera aoEscolher={(f) => { aoEscolher(f, f.type.startsWith("video/") ? "video" : "imagem"); fechar(); }} aoFechar={() => setEscolhaCamera(false)} />}
        {entrada(doc, "documento", "application/pdf", false, "entrada-documento")}
        {entrada(video, "video", "video/mp4", false, "entrada-video")}
        {entrada(audio, "audio", "audio/mpeg,audio/ogg,audio/mp4,audio/x-m4a", false, "entrada-audio")}
      </div>
    </div>, document.body);
}

/** Câmera: pergunta se é foto ou vídeo (o navegador não deixa tocar = foto / segurar = vídeo como o WhatsApp) */
export function EscolhaCamera({ aoEscolher, aoFechar }: { aoEscolher: (f: File) => void; aoFechar: () => void }) {
  const foto = useRef<HTMLInputElement>(null), video = useRef<HTMLInputElement>(null);
  const pegar = (e: React.ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) aoEscolher(f); else aoFechar(); };
  const item = (rotulo: string, icone: string, ref: React.RefObject<HTMLInputElement | null>, testid: string) => (
    <button type="button" onClick={() => ref.current?.click()} data-testid={testid} className="!bg-transparent !border-0 !shadow-none !p-0 flex flex-col items-center gap-1.5 text-[13px]" style={{ color: "var(--text)" }}>
      <span className="w-[64px] h-[64px] rounded-full grid place-items-center text-[28px]" style={{ background: "var(--primary-soft, #e3f7ec)" }} aria-hidden="true">{icone}</span>{rotulo}
    </button>
  );
  return createPortal(
    <div className="fixed inset-0 z-[92]" data-testid="escolha-camera">
      <button type="button" className="absolute inset-0 w-full h-full !border-0" style={{ background: "rgba(8,16,12,.45)" }} aria-label="Fechar" onClick={aoFechar} />
      <div className="absolute inset-x-0 bottom-0 rounded-t-[22px] px-6 pt-4 pb-[calc(20px+env(safe-area-inset-bottom))] flex justify-center gap-10" style={{ background: "var(--surface-solid, #fff)", boxShadow: "0 -6px 24px rgba(0,0,0,.25)" }}>
        {item("Tirar foto", "📷", foto, "camera-foto")}
        {item("Gravar vídeo", "🎥", video, "camera-video")}
        <input ref={foto} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} data-testid="entrada-camera-foto" onChange={pegar} />
        <input ref={video} type="file" accept="video/*" capture="environment" className="sr-only" tabIndex={-1} data-testid="entrada-camera-video" onChange={pegar} />
      </div>
    </div>, document.body);
}
