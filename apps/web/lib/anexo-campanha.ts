// Anexo da campanha (decisão #226): validação, gravação no banco e envio ao serviço 24/7.
// Usado pela ação do servidor (`enviarArquivo`) e pela rota com barra de progresso (`/api/campanhas/arquivo`).
import "server-only";
import { prisma, regraAnexo } from "@filapro/db";
import { guardarArquivoNoWorker } from "@/lib/worker";

export type ResultadoAnexo = { ok: boolean; mensagem: string; arquivo?: { id: string; nome: string; tipo: string; tamanho: number } };

export async function salvarAnexo(usuarioId: string, f: File | null): Promise<ResultadoAnexo> {
  if (!f || f.size === 0) return { ok: false, mensagem: "Escolha um arquivo." };
  const regra = regraAnexo(f.type);
  if (!regra) return { ok: false, mensagem: "Tipo não aceito. Use imagem JPG/PNG, PDF, vídeo MP4 ou áudio MP3/OGG/M4A." };
  if (f.size > regra.maxMB * 1024 * 1024) return { ok: false, mensagem: `${regra.rotulo}: máximo de ${regra.maxMB} MB.` };
  const a = await prisma.arquivo.create({ data: { usuarioId, nome: f.name.slice(0, 120), tipo: f.type, tamanho: f.size } });
  const r = await guardarArquivoNoWorker(a.id, await f.arrayBuffer());
  if (!r.ok) {
    await prisma.arquivo.delete({ where: { id: a.id } });
    return { ok: false, mensagem: r.mensagem };
  }
  return { ok: true, mensagem: "Arquivo enviado.", arquivo: { id: a.id, nome: a.nome, tipo: a.tipo, tamanho: a.tamanho } };
}
