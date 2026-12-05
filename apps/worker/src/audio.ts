// Conversão de áudio com o ffmpeg (instalado na VPS): mensagem de voz do WhatsApp = OGG/Opus;
// para tocar no site em qualquer navegador (inclusive iPhone) guardamos uma cópia M4A/AAC.
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdir } from "node:fs/promises";
import type { Logger } from "pino";
import { prisma } from "@filapro/db";
import type { AudioRecebido } from "./sessoes.js";

function rodar(cmd: string, args: string[]): Promise<string> {
  return new Promise((ok, erro) => {
    execFile(cmd, args, { timeout: 60_000, maxBuffer: 4 * 1024 * 1024 }, (e, saida, err) => (e ? erro(new Error(`${cmd}: ${String(err || e.message).slice(-300)}`)) : ok(saida)));
  });
}

export type AudioPronto = { ogg: Buffer; m4a: Buffer; segundos: number };

/** Diagnóstico: formato, duração e tamanho do áudio como chegou (para entender gravações mudas ou cortadas). */
export async function descreverAudio(dados: Buffer): Promise<string> {
  const pasta = await mkdtemp(join(tmpdir(), "filapro-audio-"));
  try {
    const f = join(pasta, "entrada");
    await writeFile(f, dados);
    const info = await rodar("ffprobe", ["-v", "error", "-show_entries", "format=format_name,duration,size:stream=codec_name,sample_rate,channels", "-of", "compact=p=0", f]).catch((e) => `ffprobe falhou: ${String(e).slice(0, 120)}`);
    return `${dados.length} bytes | ${info.trim().replace(/\n/g, " ; ")}`;
  } finally {
    await rm(pasta, { recursive: true, force: true });
  }
}

/** Converte qualquer áudio (webm, ogg, mp3, m4a…) para OGG/Opus (WhatsApp) e M4A/AAC (site). Lança erro se o ffmpeg falhar. */
export async function prepararAudio(dados: Buffer): Promise<AudioPronto> {
  const pasta = await mkdtemp(join(tmpdir(), "filapro-audio-"));
  try {
    const entrada = join(pasta, "entrada"), ogg = join(pasta, "voz.ogg"), m4a = join(pasta, "voz.m4a");
    await writeFile(entrada, dados);
    await rodar("ffmpeg", ["-y", "-v", "error", "-i", entrada, "-vn", "-map_metadata", "-1", "-ac", "1", "-ar", "16000", "-c:a", "libopus", "-b:a", "24k", "-vbr", "on", "-application", "voip", "-f", "ogg", ogg]);
    await rodar("ffmpeg", ["-y", "-v", "error", "-i", entrada, "-vn", "-ac", "1", "-c:a", "aac", "-b:a", "48k", "-movflags", "+faststart", "-f", "mp4", m4a]);
    const dur = Number((await rodar("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", ogg]).catch(() => "0")).trim());
    return { ogg: await readFile(ogg), m4a: await readFile(m4a), segundos: Number.isFinite(dur) ? Math.max(1, Math.round(dur)) : 0 };
  } finally {
    await rm(pasta, { recursive: true, force: true });
  }
}

/** Guarda o áudio que o cliente mandou na VPS (cópia M4A, toca em qualquer navegador), como arquivo que expira em 30 dias.
 *  Devolve null se não deu: a mensagem fica registrada sem o arquivo. Usado nas Conversas IA e no SDR. */
export async function guardarAudioRecebido(usuarioId: string, audio: AudioRecebido, pastaArquivos: string, log: Logger): Promise<{ arquivoId: string; nome: string } | null> {
  try {
    const original = await audio.baixar();
    if (!original?.length) return null;
    let dados = original, tipo = audio.voz ? "audio/ogg" : "audio/mpeg", ext = audio.voz ? "ogg" : "mp3";
    try { dados = (await prepararAudio(original)).m4a; tipo = "audio/mp4"; ext = "m4a"; } catch (e) { log.warn({ e }, "áudio recebido guardado sem converter (ffmpeg indisponível)"); }
    const nome = `${audio.voz ? "voz" : "audio"}.${ext}`;
    const a = await prisma.arquivo.create({ data: { usuarioId, nome, tipo, tamanho: dados.length, efemero: true } });
    await mkdir(pastaArquivos, { recursive: true });
    await writeFile(join(pastaArquivos, a.id), dados);
    return { arquivoId: a.id, nome };
  } catch (e) {
    log.warn({ e }, "áudio recebido não guardado");
    return null;
  }
}
