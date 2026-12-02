// Formatação de texto do WhatsApp para as prévias: *negrito*, _itálico_ e ~tachado~ (usado na Prévia|envio e na Prévia real do Antibloqueio).
import type { ReactNode } from "react";

export function formatoWhatsapp(t: string): ReactNode[] {
  return t.split(/(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g).map((parte, i) => {
    if (/^\*[^*]+\*$/.test(parte)) return <b key={i}>{formatoWhatsapp(parte.slice(1, -1))}</b>;
    if (/^_[^_]+_$/.test(parte)) return <i key={i}>{formatoWhatsapp(parte.slice(1, -1))}</i>;
    if (/^~[^~]+~$/.test(parte)) return <s key={i}>{parte.slice(1, -1)}</s>;
    return parte;
  });
}
