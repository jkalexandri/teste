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
