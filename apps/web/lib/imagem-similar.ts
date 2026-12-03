// Comparação visual de imagens da Camada 6 (antibloqueio): impressão digital "dHash" (diferença entre pixels vizinhos
// da imagem em tons de cinza reduzida). Imagem igual, redimensionada ou recomprimida dá uma impressão quase idêntica.
// O WhatsApp não publica o critério dele; esta é uma checagem conservadora do sistema (decisão #266).

export const LARGURA_DHASH = 17;
export const ALTURA_DHASH = 16;
/** Bits da impressão (16 × 16) */
export const BITS_DHASH = 256;
/** Até esta quantidade de bits diferentes (≈ 10%) a imagem é considerada parecida demais */
export const LIMITE_PARECIDA = 25;
/** Cor média: soma das diferenças de R, G e B acima disso = imagem de cor diferente (resolve imagens lisas, que têm o mesmo dHash) */
export const LIMITE_COR = 60;

/** Impressão a partir de 17 × 16 tons de cinza (linha a linha): 1 quando o pixel é mais claro que o vizinho da direita. */
export function dhashDeCinza(cinza: ArrayLike<number>, cor?: [number, number, number]): string {
  let bits = "";
  for (let y = 0; y < ALTURA_DHASH; y++) {
    for (let x = 0; x < LARGURA_DHASH - 1; x++) {
      bits += cinza[y * LARGURA_DHASH + x]! > cinza[y * LARGURA_DHASH + x + 1]! ? "1" : "0";
    }
  }
  // A cor média vai junto: "bits|r|g|b"
  return cor ? `${bits}|${Math.round(cor[0])}|${Math.round(cor[1])}|${Math.round(cor[2])}` : bits;
}

/** Quantos bits diferem entre duas impressões (só a parte dos bits). */
export function distancia(a: string, b: string): number {
  const x = a.split("|")[0]!, y = b.split("|")[0]!;
  let d = 0;
  const n = Math.min(x.length, y.length);
  for (let i = 0; i < n; i++) if (x[i] !== y[i]) d++;
  return d + Math.abs(x.length - y.length);
}

/** Diferença entre as cores médias das duas impressões (0 se alguma não tiver cor). */
export function distanciaCor(a: string, b: string): number {
  const x = a.split("|").slice(1).map(Number), y = b.split("|").slice(1).map(Number);
  if (x.length !== 3 || y.length !== 3) return 0;
  return Math.abs(x[0]! - y[0]!) + Math.abs(x[1]! - y[1]!) + Math.abs(x[2]! - y[2]!);
}

export type SeloImagem = { ok: true } | { ok: false; parecidaCom: number; distancia: number };

/**
 * Selo de cada imagem, na ordem da lista: a primeira de cada grupo parecido fica verde; as que se parecem com uma imagem ANTERIOR
 * ficam vermelhas (a principal, que vem primeiro, nunca é a marcada). Impressão `null` = ainda não calculada (sem selo).
 */
export function selosDasImagens(impressoes: (string | null)[]): (SeloImagem | null)[] {
  return impressoes.map((h, i) => {
    if (h === null) return null;
    for (let j = 0; j < i; j++) {
      const outro = impressoes[j];
      if (!outro) continue;
      const d = distancia(h, outro);
      if (d <= LIMITE_PARECIDA && distanciaCor(h, outro) <= LIMITE_COR) return { ok: false, parecidaCom: j + 1, distancia: d };
    }
    return { ok: true };
  });
}

/** Lê a imagem no navegador e devolve a impressão (ou null se não conseguir abrir). */
export async function impressaoDaImagem(url: string): Promise<string | null> {
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = LARGURA_DHASH; c.height = ALTURA_DHASH;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); // PNG transparente: fundo branco
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const px = ctx.getImageData(0, 0, c.width, c.height).data;
    const cinza: number[] = [];
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < px.length; i += 4) { r += px[i]!; g += px[i + 1]!; b += px[i + 2]!; cinza.push(0.299 * px[i]! + 0.587 * px[i + 1]! + 0.114 * px[i + 2]!); }
    const n = px.length / 4;
    return dhashDeCinza(cinza, [r / n, g / n, b / n]);
  } catch {
    return null;
  }
}
