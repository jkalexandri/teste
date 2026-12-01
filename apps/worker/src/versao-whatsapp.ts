// Versão do WhatsApp Web que o serviço informa ao conectar (decisão #215).
// O Baileys só lê um número fixo no GitHub dele, que os mantenedores atualizam de vez em quando. Se o WhatsApp subir a versão
// mínima, as conexões passam a ser recusadas (código 405). Por isso lemos a versão REAL direto do site do WhatsApp
// (`client_revision` do sw.js) e usamos a do Baileys só como reserva.
export type Versao = [number, number, number];

const URL_SW = "https://web.whatsapp.com/sw.js";
/** O WhatsApp recusa (HTTP 400) navegadores velhos: a identificação precisa parecer um Chrome atual. */
const NAVEGADOR = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36";

type Busca = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<{ ok: boolean; text(): Promise<string> }>;

/** Extrai o número da revisão do texto do sw.js (aceita aspas normais ou com barra). null se não achar ou se for estranho. */
export function lerRevisao(texto: string): number | null {
  const m = /client_revision\\?"\s*:\s*(\d{9,12})/.exec(texto);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isSafeInteger(n) && n > 1_000_000_000 ? n : null;
}

/** Versão real do WhatsApp Web, ou null se não deu para ler (sem rede, página mudou). */
export async function versaoDoWhatsapp(busca: Busca = fetch as unknown as Busca): Promise<Versao | null> {
  try {
    const r = await busca(URL_SW, {
      headers: { "user-agent": NAVEGADOR, "sec-fetch-dest": "script", "sec-fetch-mode": "no-cors", "sec-fetch-site": "same-origin" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) return null;
    const rev = lerRevisao(await r.text());
    return rev ? [2, 3000, rev] : null;
  } catch {
    return null;
  }
}

/** Escolhe a versão: a real do WhatsApp; se não der, a do Baileys. Nunca usa uma menor do que a reserva. */
export async function escolherVersao(reserva: () => Promise<Versao | undefined>, busca?: Busca): Promise<{ versao: Versao | undefined; origem: "whatsapp" | "baileys" | "padrão" }> {
  const [real, extra] = await Promise.all([versaoDoWhatsapp(busca), reserva().catch(() => undefined)]);
  if (real && (!extra || real[2] >= extra[2])) return { versao: real, origem: "whatsapp" };
  if (extra) return { versao: extra, origem: "baileys" };
  return { versao: undefined, origem: "padrão" };
}

// ===== Manutenção da versão enquanto o serviço está no ar (decisão #216) =====
export const RENOVAR_VERSAO_MS = 6 * 60 * 60_000; // relê a versão do WhatsApp a cada 6 horas
const INTERVALO_MINIMO_MS = 2 * 60_000; // nunca relê mais de uma vez a cada 2 minutos (vários números caindo juntos)

export type OrigemVersao = "whatsapp" | "baileys" | "padrão";

/**
 * Guarda a versão que as conexões usam e a mantém atual: relê de tempos em tempos e quando o WhatsApp recusa (405).
 * Uma leitura por vez e com intervalo mínimo; se a leitura falhar, a versão que já funciona continua valendo.
 */
export class GestorVersao {
  private atualV: Versao | undefined;
  private origem: OrigemVersao = "padrão";
  private ultimaLeitura: number | null = null;
  private lendo: Promise<boolean> | null = null;
  private laco: ReturnType<typeof setInterval> | null = null;

  constructor(
    private ler: () => Promise<{ versao: Versao | undefined; origem: OrigemVersao }>,
    private aoMudar: (nova: Versao | undefined, antiga: Versao | undefined, origem: OrigemVersao, motivo: string) => void = () => undefined,
    private agora: () => number = Date.now,
    inicial?: Versao,
    private intervaloMinimoMs = INTERVALO_MINIMO_MS,
  ) { this.atualV = inicial; }

  /** Versão em uso; na primeira vez lê antes de responder. */
  async atual(): Promise<Versao | undefined> {
    if (this.ultimaLeitura === null && !this.atualV) await this.renovar("início", true);
    return this.atualV;
  }

  /** Lê de novo. Devolve true se a versão MUDOU. `forcar` ignora o intervalo mínimo. */
  renovar(motivo: string, forcar = false): Promise<boolean> {
    if (this.lendo) return this.lendo;
    if (!forcar && this.ultimaLeitura !== null && this.agora() - this.ultimaLeitura < this.intervaloMinimoMs) return Promise.resolve(false);
    this.lendo = (async () => {
      try {
        const r = await this.ler();
        this.ultimaLeitura = this.agora();
        const antiga = this.atualV;
        // Só troca por uma versão que a gente conseguiu ler e que não é menor do que a que já usa
        const maior = r.versao && (!antiga || r.versao[2] >= antiga[2]);
        const mudou = !!maior && (!antiga || r.versao![2] !== antiga[2]);
        if (maior || !antiga) { this.atualV = maior ? r.versao : antiga ?? r.versao; this.origem = r.origem; }
        if (mudou || motivo === "início") this.aoMudar(this.atualV, antiga, this.origem, motivo);
        return mudou;
      } catch {
        return false;
      } finally {
        this.lendo = null;
      }
    })();
    return this.lendo;
  }

  /** Relê a cada `cadaMs` (as conexões abertas depois já usam a versão nova). */
  iniciar(cadaMs = RENOVAR_VERSAO_MS) {
    this.parar();
    this.laco = setInterval(() => void this.renovar("a cada 6 horas"), cadaMs);
    this.laco.unref?.();
  }
  parar() { if (this.laco) clearInterval(this.laco); this.laco = null; }
}
