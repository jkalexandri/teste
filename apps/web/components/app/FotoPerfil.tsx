"use client";

// Espaço da foto do usuário no topo (decisão #374): quadrado de cantos arredondados.
// Sem foto: tracejado com o texto "Foto" no centro. Tocar abre a galeria/câmera; com foto, abre "Trocar" / "Remover".
import { useRef, useState, useTransition } from "react";
import { useFecharFora } from "./useFecharFora";
import { useRouter } from "next/navigation";
import { salvarFotoPerfil, removerFotoPerfil } from "@/app/(app)/foto-perfil-actions";

/** Reduz para no máximo 256 px (lado maior) e recorta quadrado ao centro, em JPEG */
async function reduzir(arq: File): Promise<Blob | null> {
  const url = URL.createObjectURL(arq);
  try {
    const img = await new Promise<HTMLImageElement>((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = erro; i.src = url; });
    const lado = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement("canvas"); c.width = c.height = Math.min(256, lado);
    c.getContext("2d")!.drawImage(img, (img.naturalWidth - lado) / 2, (img.naturalHeight - lado) / 2, lado, lado, 0, 0, c.width, c.height);
    return await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.85));
  } catch { return null; } finally { URL.revokeObjectURL(url); }
}

export default function FotoPerfil({ fotoEm, pequena = false, testid = "foto-perfil" }: { fotoEm: string | null; pequena?: boolean; testid?: string }) {
  const entrada = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const [erro, setErro] = useState("");
  const [pendente, iniciar] = useTransition();
  const caixa = useRef<HTMLDivElement>(null);
  // Tocar fora do menu "Trocar / Remover" fecha o menu
  useFecharFora(menu, () => setMenu(false), (a) => !!caixa.current?.contains(a));

  const escolher = async (arq: File | undefined) => {
    if (!arq) return;
    setErro("");
    const blob = await reduzir(arq);
    if (!blob) { setErro("Não foi possível ler a foto."); return; }
    const fd = new FormData(); fd.set("foto", new File([blob], "perfil.jpg", { type: "image/jpeg" }));
    iniciar(async () => { const r = await salvarFotoPerfil(fd); if (!r.ok) setErro(r.mensagem); else router.refresh(); });
  };

  return (
    <div className="relative shrink-0" ref={caixa}>
      <button type="button" aria-label={fotoEm ? "Foto do perfil: trocar ou remover" : "Adicionar foto do perfil"} data-testid={testid} disabled={pendente}
        onClick={() => (fotoEm ? setMenu((v) => !v) : entrada.current?.click())}
        className={`${pequena ? "w-[40px] h-[40px] rounded-[11px]" : "w-[48px] h-[48px] rounded-[13px]"} overflow-hidden flex items-center justify-center text-[11px] font-extrabold !p-0`}
        style={fotoEm ? { border: "1px solid var(--border)" } : { border: "1.5px dashed var(--primary)", color: "var(--primary)", background: "var(--primary-soft, rgba(27,154,90,.1))" }}>
        {fotoEm ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={`/api/eu/foto?v=${encodeURIComponent(fotoEm)}`} alt="" className="w-full h-full object-cover" /> : "Foto"}
      </button>
      <input ref={entrada} type="file" accept="image/*" className="sr-only" tabIndex={-1} data-testid={`${testid}-arquivo`} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; setMenu(false); void escolher(f); }} />
      {menu && (
        <div className="absolute left-0 top-[54px] z-50 w-[150px] rounded-xl py-1 shadow-xl text-[13px]" role="menu" style={{ background: "var(--surface-solid, #fff)", border: "1px solid var(--border)" }}>
          <button type="button" role="menuitem" className="block w-full text-left px-3 py-2 !bg-transparent !border-0 !shadow-none" onClick={() => entrada.current?.click()}>Trocar foto</button>
          <button type="button" role="menuitem" className="block w-full text-left px-3 py-2 !bg-transparent !border-0 !shadow-none" data-testid="remover-foto" style={{ color: "#b42318" }}
            onClick={() => { setMenu(false); iniciar(async () => { await removerFotoPerfil(); router.refresh(); }); }}>Remover foto</button>
        </div>
      )}
      {erro && <p className="absolute left-0 top-[54px] z-50 w-[200px] text-[12px] rounded-lg p-2" style={{ background: "#fdecea", color: "#b42318" }} data-testid="erro-foto">{erro}</p>}
    </div>
  );
}
