"use client";
// Gravador de mensagem de voz das Conversas IA (v1.125.0), no padrão do WhatsApp.
// Celular: segurar o microfone grava e soltar envia; deslizar para a esquerda cancela; para cima trava (mãos livres).
// Computador (e toque rápido): um clique começa e trava; 🗑 cancela, ⏸ pausa, ➤ envia.
import { useCallback, useEffect, useRef, useState } from "react";

const MAX_SEG = 15 * 60; // 15 minutos
const MIN_SEG = 1;
const mm = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Formato que o navegador sabe gravar (Chrome/Firefox: webm; Safari: mp4) */
function formatoGravavel() {
  for (const t of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"]) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t)) return t;
  }
  return "";
}

export function GravadorAudio({ desativado, aoEnviar, aoErro }: {
  desativado?: boolean;
  /** Recebe a gravação pronta e a duração em segundos */
  aoEnviar: (blob: Blob, segundos: number) => void;
  aoErro: (mensagem: string) => void;
}) {
  const [estado, setEstado] = useState<"parado" | "segurando" | "travado">("parado");
  const [seg, setSeg] = useState(0);
  const [pausado, setPausado] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [niveis, setNiveis] = useState<number[]>(() => Array(28).fill(3));
  const rec = useRef<MediaRecorder | null>(null);
  const fluxo = useRef<MediaStream | null>(null);
  const pedacos = useRef<Blob[]>([]);
  const relogio = useRef<ReturnType<typeof setInterval> | null>(null);
  const analise = useRef<{ ctx: AudioContext; no: AnalyserNode; dados: Uint8Array<ArrayBuffer>; quadro: number } | null>(null);
  const inicio = useRef({ x: 0, y: 0, t: 0, toque: false });
  const segRef = useRef(0);
  const dedoEmbaixo = useRef(false);
  const travouEm = useRef(0);
  const decisao = useRef<"enviar" | "cancelar">("cancelar");

  const limpar = useCallback(() => {
    if (relogio.current) clearInterval(relogio.current);
    relogio.current = null;
    if (analise.current) { cancelAnimationFrame(analise.current.quadro); void analise.current.ctx.close().catch(() => undefined); analise.current = null; }
    fluxo.current?.getTracks().forEach((t) => t.stop());
    fluxo.current = null;
  }, []);
  useEffect(() => () => { limpar(); if (rec.current && rec.current.state !== "inactive") { decisao.current = "cancelar"; rec.current.stop(); } }, [limpar]);

  const parar = useCallback((como: "enviar" | "cancelar") => {
    decisao.current = como;
    const r = rec.current;
    if (r && r.state !== "inactive") r.stop(); else limpar();
    setEstado("parado"); setPausado(false); setCancelando(false);
  }, [limpar]);

  const comecar = async (travar: boolean) => {
    if (desativado || rec.current && rec.current.state !== "inactive") return;
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) { aoErro("Este navegador não permite gravar áudio."); return; }
    try {
      const f = await navigator.mediaDevices.getUserMedia({ audio: true });
      fluxo.current = f;
      const formato = formatoGravavel();
      const r = new MediaRecorder(f, formato ? { mimeType: formato } : undefined);
      pedacos.current = [];
      r.ondataavailable = (e) => { if (e.data.size) pedacos.current.push(e.data); };
      r.onstop = () => {
        const dur = segRef.current;
        const blob = new Blob(pedacos.current, { type: r.mimeType || formato || "audio/webm" });
        limpar();
        if (decisao.current === "enviar") {
          if (dur < MIN_SEG || blob.size === 0) aoErro("Gravação muito curta.");
          else aoEnviar(blob, dur);
        }
      };
      rec.current = r;
      segRef.current = 0; setSeg(0); setPausado(false);
      r.start(250);
      relogio.current = setInterval(() => {
        if (rec.current?.state === "recording") { segRef.current += 1; setSeg(segRef.current); if (segRef.current >= MAX_SEG) parar("enviar"); }
      }, 1000);
      // Ondas ao vivo (só visual)
      try {
        const ctx = new AudioContext(); const no = ctx.createAnalyser(); no.fftSize = 64;
        ctx.createMediaStreamSource(f).connect(no);
        const dados = new Uint8Array(new ArrayBuffer(no.frequencyBinCount));
        const ciclo = () => {
          no.getByteFrequencyData(dados);
          const media = dados.reduce((a, b) => a + b, 0) / dados.length / 255;
          setNiveis((v) => [...v.slice(1), 3 + Math.round(media * 70)]);
          if (analise.current) analise.current.quadro = requestAnimationFrame(ciclo);
        };
        analise.current = { ctx, no, dados, quadro: 0 };
        analise.current.quadro = requestAnimationFrame(ciclo);
      } catch { /* sem ondas ao vivo: só o relógio */ }
      // Se o dedo já saiu enquanto o navegador pedia o microfone, fica travado (mãos livres)
      if (travar || !dedoEmbaixo.current) { travouEm.current = Date.now(); setEstado("travado"); } else setEstado("segurando");
    } catch {
      limpar();
      aoErro("Não foi possível usar o microfone. Permita o acesso ao microfone no navegador.");
    }
  };

  const abaixou = (e: React.PointerEvent) => {
    if (e.button !== 0 || estado !== "parado") return;
    inicio.current = { x: e.clientX, y: e.clientY, t: Date.now(), toque: e.pointerType === "touch" };
    dedoEmbaixo.current = true;
    try { (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); } catch { /* sem captura: segue normal */ }
    void comecar(!inicio.current.toque); // mouse: começa já travado
  };
  const moveu = (e: React.PointerEvent) => {
    if (estado !== "segurando") return;
    const dx = e.clientX - inicio.current.x, dy = e.clientY - inicio.current.y;
    if (dy < -60) { travouEm.current = Date.now(); setEstado("travado"); setCancelando(false); return; }
    setCancelando(dx < -80);
  };
  const soltou = () => {
    dedoEmbaixo.current = false;
    if (estado !== "segurando") return;
    const durou = Date.now() - inicio.current.t;
    if (cancelando) parar("cancelar");
    else if (durou < 500) { travouEm.current = Date.now(); setEstado("travado"); } // toque rápido: fica gravando, mãos livres
    else parar("enviar");
  };
  // Travado, o mesmo botão vira ➤ (o clique que vem logo depois do toque rápido não conta)
  const clicou = () => { if (estado === "travado" && Date.now() - travouEm.current > 600) parar("enviar"); };

  return (
    <>
      {estado !== "parado" && (
        <div className="barra-gravacao absolute inset-0 z-10 flex items-center gap-2 pl-2 pr-16 md:pr-40" data-testid="barra-gravacao" data-estado={estado}>
          {estado === "travado" ? (
            <>
              <button type="button" onClick={() => parar("cancelar")} aria-label="Cancelar gravação" data-testid="cancelar-gravacao" className="text-[22px] w-9 h-9">🗑</button>
              <span className="w-2.5 h-2.5 rounded-full shrink-0 animate-pulse" style={{ background: pausado ? "#8696a0" : "#f15c6d" }} />
              <span className="text-[14px] tabular-nums w-10" data-testid="tempo-gravacao">{mm(seg)}</span>
              <div className="flex items-center gap-[2px] h-8 flex-1 overflow-hidden" aria-hidden>{niveis.map((h, i) => <i key={i} className="block w-[3px] rounded-sm" style={{ height: h, background: "#8696a0" }} />)}</div>
              <button type="button" aria-label={pausado ? "Continuar" : "Pausar"} data-testid="pausar-gravacao" className="text-[18px] w-9 h-9"
                onClick={() => { const r = rec.current; if (!r) return; if (r.state === "recording") { r.pause(); setPausado(true); } else if (r.state === "paused") { r.resume(); setPausado(false); } }}>{pausado ? "●" : "⏸"}</button>
            </>
          ) : (
            <>
              <span className="w-2.5 h-2.5 rounded-full shrink-0 animate-pulse" style={{ background: "#f15c6d" }} />
              <span className="text-[15px] tabular-nums" data-testid="tempo-gravacao">{mm(seg)}</span>
              <span className="ml-auto text-[13px]" style={{ color: cancelando ? "#d92d20" : "var(--muted)" }}>{cancelando ? "Solte para cancelar" : "‹ Deslize para cancelar"}</span>
            </>
          )}
        </div>
      )}
      <button type="button" disabled={desativado} onPointerDown={abaixou} onPointerMove={moveu} onPointerUp={soltou} onPointerCancel={() => { dedoEmbaixo.current = false; if (estado === "segurando") parar("cancelar"); }}
        onClick={clicou} onContextMenu={(e) => e.preventDefault()}
        data-testid={estado === "travado" ? "enviar-gravacao" : "gravar-audio"} aria-label={estado === "travado" ? "Enviar gravação" : "Gravar mensagem de voz"}
        className="relative z-20 shrink-0 rounded-full flex items-center justify-center text-white text-[20px] touch-none select-none" style={{ width: estado === "segurando" ? 56 : 44, height: estado === "segurando" ? 56 : 44, background: "#00a884" }}>{estado === "travado" ? "➤" : "🎙"}</button>
    </>
  );
}
