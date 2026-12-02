// Anexo da campanha (decisão #226): validação, gravação no banco e envio ao serviço 24/7.
// Usado pela ação do servidor (`enviarArquivo`) e pela rota com barra de progresso (`/api/campanhas/arquivo`).
import "server-only";
import { createHash } from "node:crypto";
import { prisma, regraAnexo } from "@filapro/db";
import { guardarArquivoNoWorker } from "@/lib/worker";

export type ResultadoAnexo = { ok: boolean; mensagem: string; arquivo?: { id: string; nome: string; tipo: string; tamanho: number }; /** O mesmo conteúdo já estava guardado: devolve o arquivo que já existia (decisão #236) */ repetido?: boolean };

export async function salvarAnexo(usuarioId: string, f: File | null): Promise<ResultadoAnexo> {
  if (!f || f.size === 0) return { ok: false, mensagem: "Escolha um arquivo." };
  const regra = regraAnexo(f.type);
  if (!regra) return { ok: false, mensagem: "Tipo não aceito. Use imagem JPG/PNG, PDF, vídeo MP4 ou áudio MP3/OGG/M4A." };
  if (f.size > regra.maxMB * 1024 * 1024) return { ok: false, mensagem: `${regra.rotulo}: máximo de ${regra.maxMB} MB.` };
  const bytes = await f.arrayBuffer();
  // Impressão digital do conteúdo (SHA-256): o mesmo arquivo enviado de novo, mesmo com outro nome, reaproveita o que já está guardado.
  // Cópia redimensionada ou recomprimida muda o conteúdo e NÃO é detectada (a comparação é só de conteúdo idêntico).
  const hash = createHash("sha256").update(Buffer.from(bytes)).digest("hex");
  const igual = await prisma.arquivo.findFirst({ where: { usuarioId, hash }, orderBy: { criadoEm: "asc" } });
  if (igual) return { ok: true, mensagem: "Este arquivo já estava na sua lista.", repetido: true, arquivo: { id: igual.id, nome: igual.nome, tipo: igual.tipo, tamanho: igual.tamanho } };
  const a = await prisma.arquivo.create({ data: { usuarioId, nome: f.name.slice(0, 120), tipo: f.type, tamanho: f.size, hash } });
  const r = await guardarArquivoNoWorker(a.id, bytes);
  if (!r.ok) {
    await prisma.arquivo.delete({ where: { id: a.id } });
    return { ok: false, mensagem: r.mensagem };
  }
  return { ok: true, mensagem: "Arquivo enviado.", arquivo: { id: a.id, nome: a.nome, tipo: a.tipo, tamanho: a.tamanho } };
}
