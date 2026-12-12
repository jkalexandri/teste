"use client";
// Balão de áudio das Conversas IA (v1.125.0), no estilo do WhatsApp.
// - Mensagem de voz (gravada no microfone): foto/inicial com microfone, ondas e bolinha verde (não ouvido) → azul (ouvido).
// - Áudio anexado (arquivo): "Encaminhada", ícone laranja de microfone e a mesma bolinha.
import { useEffect, useMemo, useRef, useState } from "react";

const BARRAS = 30;
const mm = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Alturas fixas das ondas, calculadas a partir do código da mensagem (o áudio em si não é analisado) */
function ondas(semente: string) {
  let h = 0;
  for (const c of semente) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return Array.from({ length: BARRAS }, (_, i) => { h = (h * 1664525 + 1013904223) >>> 0; return 5 + Math.round(((h >>> 8) % 100) / 100 * 17) + (i % 7 === 3 ? 2 : 0); });
}

export function BalaoAudio({ id, arquivoId, voz, seg, ouvido, minha, rotuloFoto, foto, aoOuvir }: {
  id: string; arquivoId: string | null; voz: boolean; seg: number | null; ouvido: boolean;
  /** Mensagem enviada por nós (a "foto" é a inicial de quem enviou) */
  minha: boolean; rotuloFoto: string; foto?: React.ReactNode; aoOuvir?: () => void;
}) {
  const el = useRef<HTMLAudioElement>(null);
  const [tocando, setTocando] = useState(false);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(seg ?? 0);
  const [velocidade, setVelocidade] = useState(1);
  const [ouvidoAgora, setOuvidoAgora] = useState(ouvido);
  const barras = useMemo(() => ondas(id), [id]);
  useEffect(() => setOuvidoAgora((v) => v || ouvido), [ouvido]);

  if (!arquivoId) {
    return <p className="text-[13px] italic" style={{ color: "#667781" }} data-testid="audio-expirado">🎤 Áudio expirado (os áudios ficam guardados por 30 dias)</p>;
  }
  const cor = ouvidoAgora ? "azul" : "verde";
  const tocar = () => {
    const a = el.current;
    if (!a) return;
    if (a.paused) { void a.play(); if (!ouvidoAgora && !minha) { setOuvidoAgora(true); aoOuvir?.(); } } else a.pause();
  };
  const proporcao = dur > 0 ? Math.min(1, pos / dur) : 0;
  // Cores do WhatsApp: barras mais claras no que falta tocar, mais escuras no que já tocou; bolinha verde (não ouvido) ou azul (ouvido) corre pela onda
  const corFalta = minha ? "#9fc79d" : "#c3cbd0", corTocado = minha ? "#5e7f5c" : "#6b7b83";
  const cabeca = (
    <i className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[11px] h-[11px] rounded-full pointer-events-none" style={{ left: `calc(${proporcao * 100}% * 0.96 + 4px)`, background: cor === "azul" ? "#34b7f1" : "#25d366" }} data-testid="bolinha-audio" data-ouvido={ouvidoAgora ? "sim" : "nao"} aria-label={ouvidoAgora ? "Ouvido" : "Não ouvido"} />
  );
  const ondasEl = (
    <div className="relative flex items-center gap-[2px] h-7 flex-1 min-w-[110px] cursor-pointer" aria-hidden
      onClick={(e) => { const a = el.current; if (!a || !dur) return; const r = e.currentTarget.getBoundingClientRect(); a.currentTime = ((e.clientX - r.left) / r.width) * dur; setPos(a.currentTime); }}>
      {barras.map((h, i) => <i key={i} className="block w-[3px] rounded-sm" style={{ height: h, background: i / BARRAS < proporcao ? corTocado : corFalta }} />)}
      {cabeca}
    </div>
  );
  return (
    <div className="min-w-[230px]" data-testid="balao-audio" data-modo={voz ? "voz" : "anexo"}>
      {!voz && <p className="text-[13px] italic flex items-center gap-1 mb-0.5" style={{ color: "#667781" }} data-testid="audio-encaminhada">↪ Encaminhada</p>}
      <div className="flex items-center gap-2">
        {voz && (
          <span className="relative shrink-0" style={{ width: 44, height: 44 }}>
            {foto ?? <span className="inline-flex items-center justify-center rounded-full font-bold text-white" style={{ width: 44, height: 44, background: "#7a8b99" }}>{rotuloFoto}</span>}
            <span className="absolute -right-0.5 -bottom-0.5 rounded-full flex items-center justify-center text-[10px]" style={{ width: 18, height: 18, background: "transparent", color: cor === "azul" ? "#34b7f1" : "#25d366" }} data-testid="microfone-voz"><svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2Z"/></svg></span>
          </span>
        )}
        <button type="button" onClick={tocar} aria-label={tocando ? "Pausar áudio" : "Tocar áudio"} data-testid="tocar-audio" className="shrink-0 w-9 h-9 grid place-items-center !p-0 !bg-transparent !border-0 !shadow-none" style={{ color: "#667781" }}>{tocando ? <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg> : <svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>}</button>
        {ondasEl}
        {!voz && <span className="shrink-0 inline-flex items-center justify-center rounded-full text-white text-[20px]" style={{ width: 44, height: 44, background: "#f4693a" }} data-testid="icone-anexo" aria-hidden>🎙</span>}
        <audio ref={el} src={`/api/arquivos/${arquivoId}`} preload="metadata" className="hidden"
          onLoadedMetadata={(e) => { const d = e.currentTarget.duration; if (Number.isFinite(d) && d > 0) setDur(d); }}
          onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)} onPlay={() => setTocando(true)} onPause={() => setTocando(false)} onEnded={() => { setTocando(false); setPos(0); }} />
      </div>
      <div className="flex items-center gap-2 text-[12px] mt-0.5" style={{ color: "#667781", paddingLeft: voz ? 96 : 44 }}>
        <span data-testid="duracao-audio">{mm(tocando || pos > 0 ? pos : dur)}</span>
        {tocando && (
          <button type="button" className="font-bold rounded-full px-1.5" style={{ background: "#0001" }} data-testid="velocidade-audio"
            onClick={() => { const n = velocidade === 1 ? 1.5 : velocidade === 1.5 ? 2 : 1; setVelocidade(n); if (el.current) el.current.playbackRate = n; }}>{String(velocidade).replace(".", ",")}x</button>
        )}
      </div>
    </div>
  );
}
