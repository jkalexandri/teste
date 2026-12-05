"use client";
// Áudio do cliente no histórico do SDR (v1.125.1): o mesmo balão das Conversas IA; tocar marca como ouvido.
import { BalaoAudio } from "@/components/app/BalaoAudio";
import { marcarAudioSdrOuvido } from "../actions";

export default function AudioSdr({ id, arquivoId, voz, seg, ouvido, inicial }: { id: string; arquivoId: string | null; voz: boolean; seg: number | null; ouvido: boolean; inicial: string }) {
  return <BalaoAudio id={id} arquivoId={arquivoId} voz={voz} seg={seg} ouvido={ouvido} minha={false} rotuloFoto={inicial} aoOuvir={() => { void marcarAudioSdrOuvido(id); }} />;
}
