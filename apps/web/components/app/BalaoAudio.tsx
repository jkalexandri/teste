"use client";
// Balão de áudio das Conversas IA (v1.125.0), no estilo do WhatsApp.
// - Mensagem de voz (gravada no microfone): foto/inicial com microfone, ondas e bolinha verde (não ouvido) → azul (ouvido).
// - Áudio anexado (arquivo): "Encaminhada", ícone laranja de microfone e a mesma bolinha.
import { useEffect, useMemo, useRef, useState } from "react";


const mm = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Alturas fixas das ondas, calculadas a partir do código da mensagem (o áudio em si não é analisado) */
function ondas(semente: string, n: number) {
  let h = 0;
  for (const c of semente) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return Array.from({ length: n }, (_, i) => { h = (h * 1664525 + 1013904223) >>> 0; const v = ((h >>> 8) % 100) / 100; return v < 0.22 || i < 3 ? 2 : 4 + Math.round(v * 13); });
}

export function BalaoAudio({ id, arquivoId, voz, seg, ouvido, minha, rotuloFoto, foto, aoOuvir, rodape }: {
  id: string; arquivoId: string | null; voz: boolean; seg: number | null; ouvido: boolean;
  /** Mensagem enviada por nós: a foto fica à esquerda; nas recebidas, à direita (como no WhatsApp) */
  minha: boolean; rotuloFoto: string; foto?: React.ReactNode; aoOuvir?: () => void;
  /** Hora e checks, na mesma linha da duração (como no WhatsApp) */
  rodape?: React.ReactNode;
}) {
  const el = useRef<HTMLAudioElement>(null);
  const [tocando, setTocando] = useState(false);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(seg ?? 0);
  const [velocidade, setVelocidade] = useState(1);
  const [ouvidoAgora, setOuvidoAgora] = useState(ouvido);
  const [semFoto, setSemFoto] = useState(false);
  const NB = minha ? 40 : 38; // barras: pitch de 4,3 px como no WhatsApp
  const barras = useMemo(() => ondas(id, NB), [id, NB]);
  useEffect(() => setOuvidoAgora((v) => v || ouvido), [ouvido]);

  if (!arquivoId) {
    return <p className="text-[13px] italic" style={{ color: "#667781" }} data-testid="audio-expirado">🎤 Áudio expirado (os áudios ficam guardados por 30 dias)</p>;
  }
  const tocar = () => {
    const a = el.current;
    if (!a) return;
    if (a.paused) { void a.play(); if (!ouvidoAgora && !minha) { setOuvidoAgora(true); aoOuvir?.(); } } else a.pause();
  };
  const proporcao = dur > 0 ? Math.min(1, pos / dur) : 0;
  // Cores medidas no WhatsApp: azul = ouvido; verde = recebido não ouvido; cinza = enviado ainda não ouvido
  const corEstado = ouvidoAgora ? "#027cfe" : minha ? "#6b7679" : "#1dad63";
  const corFalta = minha ? "#afd0ae" : "#cfd1d0", corTocado = minha ? "#6aa86b" : "#8696a0";
  const knob = (
    <i className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[11px] h-[11px] rounded-full pointer-events-none z-[1]" style={{ left: `calc(${proporcao * 100}% * 0.94 + 5.5px)`, background: corEstado }}
      data-testid="bolinha-audio" data-ouvido={ouvidoAgora ? "sim" : "nao"} aria-label={ouvidoAgora ? "Ouvido" : "Não ouvido"} />
  );
  const aoClicarOnda = (e: React.MouseEvent<HTMLDivElement>) => { const a = el.current; if (!a || !dur) return; const r = e.currentTarget.getBoundingClientRect(); a.currentTime = ((e.clientX - r.left) / r.width) * dur; setPos(a.currentTime); };
  const barrasEl = barras.map((h, i) => <i key={i} className="block shrink-0 rounded-full" style={{ width: 2, height: h, background: i / NB < proporcao ? corTocado : corFalta }} />);
  const audioEl = (
    <audio ref={el} src={`/api/arquivos/${arquivoId}`} preload="metadata" className="hidden"
      onLoadedMetadata={(e) => { const d = e.currentTarget.duration; if (Number.isFinite(d) && d > 0) setDur(d); }}
      onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)} onPlay={() => setTocando(true)} onPause={() => setTocando(false)} onEnded={() => { setTocando(false); setPos(0); }} />
  );
  const velEl = tocando && (
    <button type="button" className="font-bold rounded-full px-1.5" style={{ background: "#0001" }} data-testid="velocidade-audio"
      onClick={() => { const n = velocidade === 1 ? 1.5 : velocidade === 1.5 ? 2 : 1; setVelocidade(n); if (el.current) el.current.playbackRate = n; }}>{String(velocidade).replace(".", ",")}x</button>
  );
  const durEl = <span data-testid="duracao-audio">{mm(tocando || pos > 0 ? pos : dur)}</span>;
  const play = (
    <button type="button" onClick={tocar} aria-label={tocando ? "Pausar áudio" : "Tocar áudio"} data-testid="tocar-audio" className="grid place-items-center !p-0 !bg-transparent !border-0 !shadow-none" style={{ color: "#6b7679", width: 36, height: 36 }}>
      {tocando ? <svg width="16" height="18" viewBox="0 0 16 18" fill="currentColor" aria-hidden="true"><rect x="1" y="1" width="5" height="16" rx="1.5"/><rect x="10" y="1" width="5" height="16" rx="1.5"/></svg>
        : <svg width="18" height="16" viewBox="0 0 18 16" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M2.5 2 L15.5 8 L2.5 14 Z"/></svg>}
    </button>
  );
  if (voz) {
    // Medidas tiradas do WhatsApp (celular 360 px): balão de 290 × 57, foto de 44 px a 7 px da borda, onda de 40 barras de 2 px
    const T = { position: "absolute" as const };
    return (
      <div className="relative w-full" style={{ height: 57, minWidth: 290 }} data-testid="balao-audio" data-modo="voz">
        <span style={{ ...T, [minha ? "left" : "right"]: 7, top: 6, width: 44, height: 44 }}>
          {foto ?? (minha && rotuloFoto === "V" && !semFoto
            /* eslint-disable-next-line @next/next/no-img-element */
            ? <img src="/api/eu/foto" alt="" className="rounded-full object-cover" style={{ width: 44, height: 44 }} onError={() => setSemFoto(true)} />
            : <span className="inline-flex items-center justify-center rounded-full font-bold text-white" style={{ width: 44, height: 44, background: "#7a8b99" }}>{rotuloFoto}</span>)}
          <span className="absolute flex" style={{ [minha ? "right" : "left"]: minha ? -8 : -9, bottom: -3, color: corEstado }} data-testid="microfone-voz">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ filter: "drop-shadow(0 0 1px rgba(255,255,255,.9))" }}><path d="M12 15a3.5 3.5 0 0 0 3.5-3.5V6a3.5 3.5 0 0 0-7 0v5.5A3.5 3.5 0 0 0 12 15Zm6-3.5a6 6 0 0 1-12 0H4.5a7.5 7.5 0 0 0 6.75 7.46V22h1.5v-3.04A7.5 7.5 0 0 0 19.5 11.5H18Z"/></svg>
          </span>
        </span>
        <span style={{ ...T, left: minha ? 63 : 18, top: 8 }}>{play}</span>
        <div className="flex items-center justify-between cursor-pointer" style={{ ...T, left: minha ? 101 : 54, right: minha ? 16 : 71, top: 11, height: 30 }} aria-hidden onClick={aoClicarOnda}>
          {knob}{barrasEl}
        </div>
        <span className="flex items-center gap-2 text-[12px] leading-none" style={{ ...T, left: (minha ? 101 : 54) + 5, top: 38, color: "#667781" }}>{durEl}{velEl}</span>
        {rodape && <span className="text-[12px] leading-none" style={{ ...T, right: minha ? 7 : 71, top: 38 }} data-testid="rodape-audio">{rodape}</span>}
        {audioEl}
      </div>
    );
  }
  return (
    <div className="min-w-[250px]" data-testid="balao-audio" data-modo="anexo">
      <p className="text-[13px] italic flex items-center gap-1 mb-0.5" style={{ color: "#667781" }} data-testid="audio-encaminhada">↪ Encaminhada</p>
      <div className="flex items-center gap-1.5">
        {play}
        <div className="relative flex items-center justify-between h-[30px] flex-1 min-w-0 cursor-pointer" aria-hidden onClick={aoClicarOnda}>{knob}{barrasEl}</div>
        <span className="shrink-0 inline-flex items-center justify-center rounded-full text-white text-[20px]" style={{ width: 44, height: 44, background: "#f4693a" }} data-testid="icone-anexo" aria-hidden>🎙</span>
        {audioEl}
      </div>
      <div className="flex items-center gap-2 text-[12px] -mt-1.5" style={{ color: "#667781", paddingLeft: 42 }}>{durEl}{velEl}{rodape && <span className="ml-auto">{rodape}</span>}</div>
    </div>
  );
}
