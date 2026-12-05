// Conversão de áudio com o ffmpeg (instalado na VPS): mensagem de voz do WhatsApp = OGG/Opus;
// para tocar no site em qualquer navegador (inclusive iPhone) guardamos uma cópia M4A/AAC.
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

function rodar(cmd: string, args: string[]): Promise<string> {
  return new Promise((ok, erro) => {
    execFile(cmd, args, { timeout: 60_000, maxBuffer: 4 * 1024 * 1024 }, (e, saida, err) => (e ? erro(new Error(`${cmd}: ${String(err || e.message).slice(-300)}`)) : ok(saida)));
  });
}

export type AudioPronto = { ogg: Buffer; m4a: Buffer; segundos: number };

/** Converte qualquer áudio (webm, ogg, mp3, m4a…) para OGG/Opus (WhatsApp) e M4A/AAC (site). Lança erro se o ffmpeg falhar. */
export async function prepararAudio(dados: Buffer): Promise<AudioPronto> {
  const pasta = await mkdtemp(join(tmpdir(), "filapro-audio-"));
  try {
    const entrada = join(pasta, "entrada"), ogg = join(pasta, "voz.ogg"), m4a = join(pasta, "voz.m4a");
    await writeFile(entrada, dados);
    await rodar("ffmpeg", ["-y", "-v", "error", "-i", entrada, "-vn", "-ac", "1", "-ar", "48000", "-c:a", "libopus", "-b:a", "32k", "-f", "ogg", ogg]);
    await rodar("ffmpeg", ["-y", "-v", "error", "-i", entrada, "-vn", "-ac", "1", "-c:a", "aac", "-b:a", "48k", "-movflags", "+faststart", "-f", "mp4", m4a]);
    const dur = Number((await rodar("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", ogg]).catch(() => "0")).trim());
    return { ogg: await readFile(ogg), m4a: await readFile(m4a), segundos: Number.isFinite(dur) ? Math.max(1, Math.round(dur)) : 0 };
  } finally {
    await rm(pasta, { recursive: true, force: true });
  }
}
