"use client";

// Chat do suporte em tempo real (decisão #102). Usado pelo cliente (botão Suporte) e pelo Super Admin (Atendimento).
// Busca as mensagens novas a cada 3 s enquanto está aberto.
import { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "@/components/app/Toast";

type Msg = { id: string; autor: "CLIENTE" | "SUPORTE" | "VISITANTE" | "IA" | "SISTEMA"; texto: string; tipo: string; arquivoNome: string | null; criadoEm: string };
// cliente/suporte: suporte dos clientes (decisão #102). visitante/interessado: chat de quem ainda não é cliente (decisão #104).
type Modo = "cliente" | "suporte" | "visitante" | "interessado";

/**
 * `preencher` (tela Atendimento do Super Admin — pedido do dono): o chat ocupa toda a altura que o painel dá a ele;
 * só a lista de mensagens rola e a caixa de escrever (com arquivo e Enviar) fica fixa embaixo.
 * `avatar`: imagem do medalhão que aparece no topo de cada fala do suporte (só na janela do cliente).
 * Sem `preencher`, a lista tem altura fixa em px (popup do cliente e chat dos planos).
 */
export default function ChatSuporte({ modo, usuarioId, altura = 360, preencher = false, avatar }: { modo: Modo; usuarioId?: string; altura?: number; preencher?: boolean; avatar?: string }) {
  const toast = useToast();
  const base = modo === "cliente" ? "/api/suporte" : modo === "suporte" ? `/api/suporte/${usuarioId}` : modo === "visitante" ? "/api/interessados" : `/api/interessados/${usuarioId}`;
  const urlEnvio = modo === "visitante" ? "/api/interessados/mensagens" : base;
  const comAnexo = modo !== "visitante";
  const [msgs, setMsgs] = useState<Msg[]>([]);
  // Rascunho guardado no navegador: não se perde se a página recarregar (ex.: fim da atualização — decisão #103)
  const chaveRascunho = `filapro-rascunho-${modo}-${usuarioId ?? "eu"}`;
  const [texto, setTextoEstado] = useState("");
  const setTexto = (v: string) => { setTextoEstado(v); try { if (v) sessionStorage.setItem(chaveRascunho, v); else sessionStorage.removeItem(chaveRascunho); } catch { /* sem armazenamento */ } };
  useEffect(() => { try { const r = sessionStorage.getItem(chaveRascunho); if (r) setTextoEstado(r); } catch { /* sem armazenamento */ } }, [chaveRascunho]);
  const [enviando, setEnviando] = useState(false);
  const arquivoRef = useRef<HTMLInputElement>(null);
  // Nome do arquivo escolhido (o campo nativo fica escondido para o texto sair em português)
  const [nomeArquivo, setNomeArquivo] = useState("");
  const lista = useRef<HTMLDivElement>(null);
  const raiz = useRef<HTMLDivElement>(null);
  const ultima = useRef<string | null>(null);

  // Atendimento atual (decisão #177): se mudar (a conversa foi reaberta), a tela recarrega do zero e some o que era do atendimento anterior
  const atendimentoRef = useRef<number | null>(null);
  const [encerrada, setEncerrada] = useState(false);

  const buscar = useCallback(async (tudo = false): Promise<void> => {
    const q = new URLSearchParams({ aberto: "1", ...(!tudo && ultima.current ? { desde: ultima.current } : {}) });
    const r = await fetch(`${base}?${q}`, { cache: "no-store" }).then((x) => x.json()).catch(() => null);
    if (!r?.ok) return;
    const novas = r.mensagens as Msg[];
    if (typeof r.atendimento === "number") {
      if (!tudo && atendimentoRef.current !== null && r.atendimento !== atendimentoRef.current) { atendimentoRef.current = r.atendimento; ultima.current = null; return buscar(true); }
      atendimentoRef.current = r.atendimento;
      setEncerrada(!!r.encerrada);
    }
    if (novas.length) {
      ultima.current = novas[novas.length - 1]!.criadoEm;
      setMsgs((m) => (tudo ? novas : [...m, ...novas.filter((n) => !m.some((x) => x.id === n.id))]));
    } else if (tudo) { ultima.current = null; setMsgs([]); }
  }, [base]);

  useEffect(() => {
    ultima.current = null;
    atendimentoRef.current = null;
    void buscar(true);
    const t = setInterval(() => void buscar(), 3000);
    return () => clearInterval(t);
  }, [buscar]);
  // Atendimento (preencher): ao abrir a conversa, a página se posiciona no painel — caixa de escrever à vista, sem rolar à mão
  useEffect(() => { if (preencher) raiz.current?.closest("[data-testid=painel-chat]")?.scrollIntoView({ block: "start" }); }, [preencher, usuarioId]);
  // Vai para a mensagem mais recente rolando só a lista (scrollIntoView moveria a página inteira junto)
  useEffect(() => { const l = lista.current; if (l) l.scrollTop = l.scrollHeight; }, [msgs.length]);

  async function enviar() {
    const f = arquivoRef.current?.files?.[0];
    if (!texto.trim() && !f) return;
    setEnviando(true);
    const fd = new FormData();
    fd.set("texto", texto);
    if (f) fd.set("arquivo", f);
    const r = await fetch(urlEnvio, { method: "POST", body: fd }).then((x) => x.json()).catch(() => ({ ok: false, mensagem: "Não foi possível enviar." }));
    setEnviando(false);
    if (!r.ok) { toast(r.mensagem, "erro"); return; }
    setTexto("");
    if (arquivoRef.current) arquivoRef.current.value = "";
    setNomeArquivo("");
    await buscar();
  }

  const minha = (m: Msg) =>
    modo === "cliente" ? m.autor === "CLIENTE" : modo === "visitante" ? m.autor === "VISITANTE" : modo === "interessado" || modo === "suporte" ? m.autor === "SUPORTE" || m.autor === "IA" : m.autor === "SUPORTE";
  const nomeAutor = (a: Msg["autor"]) =>
    a === "SUPORTE" ? (modo === "interessado" ? "Você" : "Suporte FilaPro Leads") : a === "IA" ? "Assistente virtual (IA)" : a === "VISITANTE" ? "Visitante" : "Cliente";
  const linkArquivo = (id: string) => (modo === "visitante" || modo === "interessado" ? `/api/interessados/arquivo/${id}` : `/api/suporte/arquivo/${id}`);
  return (
    <div ref={raiz} className={preencher ? "flex flex-col flex-1 min-h-0" : "flex flex-col"} data-testid="chat-suporte">
      <div className={preencher ? "overflow-y-auto p-3 space-y-2 flex-1 min-h-0" : "overflow-y-auto p-3 space-y-2"} style={{ ...(preencher ? {} : { height: altura }), background: "var(--surface-2, rgba(0,0,0,.03))" }} data-testid="chat-mensagens" ref={lista}>
        {msgs.length === 0 && <p className="text-[12px] text-center mt-6" style={{ color: "var(--muted)" }} data-testid="chat-vazio">{modo === "suporte" && encerrada ? "Atendimento encerrado. O histórico está em \"Atendimentos anteriores\". Se você escrever, começa um atendimento novo." : modo === "cliente" ? "Escreva sua dúvida. O suporte responde por aqui." : modo === "visitante" ? "Escreva sua dúvida sobre os planos." : "Nenhuma mensagem ainda."}</p>}
        {msgs.map((m) => m.autor === "SISTEMA" ? (
          // Mensagem do sistema (ex.: atendimento encerrado por inatividade — decisão #156): centralizada, sem balão
          <div key={m.id} className="text-center text-[11px] py-1" style={{ color: "var(--muted)" }} data-testid="msg-sistema">{m.texto}</div>
        ) : (
          <div key={m.id} className={`flex ${minha(m) ? "justify-end" : "justify-start gap-1.5"}`}>
            {/* Medalhão da atendente: no topo da fala, alinhado ao início da mensagem */}
            {avatar && !minha(m) && (
              <span className="shrink-0 self-start block h-[34px] w-[34px] overflow-hidden rounded-full" style={{ background: "#0b2f1f", border: "2px solid #16a35a" }} aria-hidden="true">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={avatar} alt="" className="h-full w-full object-cover" style={{ objectPosition: "50% 12%", transform: "scale(1.35)", transformOrigin: "50% 22%" }} />
              </span>
            )}
            <div className={`max-w-[82%] rounded-xl px-3 py-2 text-[13px] shadow-sm ${minha(m) ? "" : "bolha-recebida"}`} data-autor={m.autor}
              style={minha(m) ? { background: "#dcf8c6", color: "#13221a" } : undefined}>
              {(!minha(m) || m.autor === "IA") && <p className="text-[10px] font-bold" style={{ color: "var(--primary-dark)" }}>{nomeAutor(m.autor)}</p>}
              {m.arquivoNome && <a className="underline text-[12px] font-bold block" href={linkArquivo(m.id)} target="_blank" rel="noreferrer">{m.tipo === "imagem" ? "📷" : "📄"} {m.arquivoNome}</a>}
              {m.texto && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.texto}</p>}
              <p className="text-[10px] text-right" style={{ color: "#5b6b62" }}>{new Date(m.criadoEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</p>
            </div>
          </div>
        ))}
      </div>
      <form className="p-2 flex flex-wrap gap-1.5 items-end shrink-0" data-testid="chat-caixa" style={{ borderTop: "1px solid var(--border)" }} onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
        <textarea className="input flex-1 min-w-[160px] !min-h-[38px] max-h-[110px] !text-[13px]" rows={1} value={texto} maxLength={modo === "visitante" ? 1000 : 4000} aria-label="Mensagem para o suporte"
          placeholder="Escreva a mensagem" onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void enviar(); } }} />
        {comAnexo && (
          <>
            <label htmlFor={`anexo-chat-${modo}`} className="input !py-1 !w-[150px] !text-[11px] flex items-center cursor-pointer truncate" title="Anexar imagem ou PDF">{nomeArquivo || "Selecione o arquivo..."}</label>
            <input id={`anexo-chat-${modo}`} ref={arquivoRef} type="file" accept="image/jpeg,image/png,application/pdf" className="sr-only" aria-label="Anexo (imagem ou PDF)" onChange={(e) => setNomeArquivo(e.target.files?.[0]?.name ?? "")} />
          </>
        )}
        <button className="btn-primary !py-2" disabled={enviando}>{enviando ? "…" : "Enviar"}</button>
      </form>
    </div>
  );
}
