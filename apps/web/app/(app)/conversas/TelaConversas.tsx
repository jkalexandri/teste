"use client";

// Tela Conversas IA (etapa 10 — decisão #92), no estilo WhatsApp Web: lista à esquerda, conversa à direita.
// Atualiza sozinha a cada 5 s para mostrar as mensagens novas e as respostas da IA.
import { Fragment, useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { LISTA_STATUS, STATUS_LEAD, type StatusLeadId } from "@/lib/leads-status";
import type { Chip as ChipWhats } from "@/lib/conversas-chips";
import { FotoLead } from "@/components/app/FotoLead";
import { BalaoAudio } from "@/components/app/BalaoAudio";
import { GravadorAudio } from "@/components/app/GravadorAudio";
import { Marcas } from "@/components/app/MarcasEntrega";
import CartaoLead from "@/components/app/CartaoLead";
import { IcEmoji, IcTeclado, IcClipe, IcCamera, IcEnviar } from "./MovelWhats";
import { useFecharFora } from "@/components/app/useFecharFora";
import { Checks, FolhaAnexos, PainelEmojis, PreviaFoto, EscolhaCamera, VisorImagem, comprimirFoto, rotuloDia } from "./MovelWhats";
import { assumirConversa, compartilharConversa, devolverParaIA, pararCompartilhamento, enviarMensagem, ligarIAConversas, marcarAudioOuvido, marcarLida, mudarStatusConversa, mudarTemperatura, acaoNasConversas, marcarTudoLido, type AcaoLote } from "./actions";

type Autor = "LEAD" | "IA" | "USUARIO" | "CAMPANHA";
type Item = {
  id: string; nome: string; temFoto: boolean; telefone: string; codigo: string; status: StatusLeadId; temperatura: string | null; naoLidas: number;
  iaPausada: boolean; /** fixada no topo (até 5) */ fixada: boolean; favorita: boolean; quando: string; dono: string | null; /** id do chip da conversa (só quando há abas) */ chip: string | null; ultima: { texto: string; tipo: string; autor: Autor; /** estado da mensagem enviada (v1.126.0) */ entrega: number } | null;
};
type Aberto = {
  id: string; nome: string; temFoto: boolean; telefone: string; codigo: string; status: StatusLeadId; temperatura: string | null; motivo: string | null;
  iaPausada: boolean; iaPausaMotivo: string | null; dono: string; podeResponder: boolean; naoLidas: number;
  /** Número da conversa, quando o usuário tem mais de um (etapa 10c) */
  numero: string | null;
  chip: string | null;
  /** Compartilhamento ativo com o Admin da Empresa (decisão #371); expiraEm vazio = o Admin ainda não viu */
  compartilhamento: { minutos: number; expiraEm: string | null } | null;
  podeCompartilhar: boolean;
  /** Recepção e atendimento por produto (decisão #452): produto que está atendendo o lead agora e as trocas registradas */
  produtoAtendimento?: string | null;
  trocas?: Troca[];
};
type Troca = { id: string; deNome: string; paraNome: string; motivo: string; criadoEm: string };
type Msg = { id: string; /** 0/1 = enviada, 2 = entregue, 3 = lida (v1.123.0) */ entrega: number; autor: Autor; texto: string; tipo: string; arquivoId: string | null; arquivoNome: string | null; /** Áudio gravado no microfone (v1.125.0) */ voz: boolean; audioSeg: number | null; ouvido: boolean; criadoEm: string };

const TEMP: Record<string, { rotulo: string; fundo: string; cor: string }> = {
  QUENTE: { rotulo: "Quente", fundo: "#ffeef0", cor: "#b42318" },
  MORNO: { rotulo: "Morno", fundo: "#fff7e0", cor: "#8a5a00" },
  FRIO: { rotulo: "Frio", fundo: "#eef2ff", cor: "#3730a3" },
};
const AUTOR: Record<Autor, string> = { LEAD: "", IA: "IA", USUARIO: "Você", CAMPANHA: "Campanha" };
const TIPO: Record<string, string> = { imagem: "📷 Imagem", audio: "🎤 Áudio", video: "🎬 Vídeo", documento: "📄 Documento", outro: "Mensagem" };

/** Marca da troca de produto no meio da conversa (decisão #452) */
const MOTIVO_TROCA: Record<string, string> = { vinculo: "pela campanha ou anúncio", citado: "o lead citou o produto", ia: "a recepção identificou", unico: "único produto" };
function MarcaTroca({ t }: { t: Troca }) {
  const h = new Date(t.criadoEm).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  return (
    <div className="flex justify-center my-2 px-2" data-testid="marca-troca">
      <span className="text-[11px] font-bold text-center rounded-lg px-2.5 py-1 max-w-full [overflow-wrap:anywhere]" style={{ background: "#eaf1ff", color: "#1d4ed8" }}>
        {t.deNome ? `${t.deNome} → ${t.paraNome}` : `Recepção → ${t.paraNome}`} · {MOTIVO_TROCA[t.motivo] ?? t.motivo} · {h}
      </span>
    </div>
  );
}
/** Trocas que aconteceram entre a mensagem anterior e esta (as depois da última mensagem vão no fim) */
const trocasEntre = (trocas: Troca[] | undefined, de: string | undefined, ate: string | undefined) =>
  (trocas ?? []).filter((t) => (!de || t.criadoEm > de) && (!ate || t.criadoEm <= ate));

const hora = (iso: string) => {
  const d = new Date(iso), hoje = new Date();
  return d.toDateString() === hoje.toDateString()
    ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
};
/** Data na lista, igual ao WhatsApp: hoje = hora; ontem = "Ontem"; antes disso = dia/mês/ano (v1.130.8) */
const dataLista = (iso: string) => {
  const d = new Date(iso), hoje = new Date();
  const dia = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dif = Math.round((dia(hoje) - dia(d)) / 86400000);
  if (dif <= 0) return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  if (dif === 1) return "Ontem";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
};
const previa = (u: Item["ultima"], semVoce = false) => (!u ? "" : `${u.autor !== "LEAD" && !(semVoce && u.autor === "USUARIO") ? `${AUTOR[u.autor]}: ` : ""}${u.texto || TIPO[u.tipo] || ""}`);

// Ícones da barra de seleção e do menu (celular)
const Ic = ({ d, tam = 22, cheio = false }: { d: string; tam?: number; cheio?: boolean }) => (
  <svg viewBox="0 0 24 24" width={tam} height={tam} fill={cheio ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const D_FIXAR = "M9 3h6l-1 6 3 3v2H7v-2l3-3-1-6zM12 14v7";
const D_LIXO = "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3";
const D_ESTRELA = "M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.2 6.5 20.2l1-6.2L3 9.6l6.2-.9z";

/** Tempo que falta do compartilhamento com o Admin ("7:05") */
function RestaCompartilhado({ ate }: { ate: string }) {
  const [, forcar] = useState(0);
  useEffect(() => { const t = setInterval(() => forcar((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.floor((new Date(ate).getTime() - Date.now()) / 1000));
  return <>{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</>;
}

function Chip({ t }: { t: string | null }) {
  if (!t || !TEMP[t]) return null;
  return <span className="chip !text-[11px] !py-0.5" style={{ background: TEMP[t].fundo, color: TEMP[t].cor }} data-testid="temperatura">{TEMP[t].rotulo}</span>;
}

export default function TelaConversas(p: {
  temIA: boolean; iaLigada: boolean; chips: ChipWhats[] | null; chipAtivo: string; filtros: { status: string; temp: string; q: string; /** botão ativo: "" = Todos, "naolidos" ou "semresposta" (v1.128.0) */ ver: string };
  /** Botão "Script de Atendimento" para o painel de filtros do celular (o do título some no celular) */ scriptNo?: React.ReactNode;
  /** Botão "Não lidas" do celular: quantas conversas têm mensagem nova */ totalNaoLidas: number;
  /** Fixar, favoritar, não lida e tirar da lista: só nas conversas do próprio usuário */ podeAgir: boolean;
  lista: Item[]; aberto: Aberto | null; mensagens: Msg[]; arquivos: { id: string; nome: string; tipo: string }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const [texto, setTexto] = useState("");
  // Celular (estilo WhatsApp — decisão #285): filtros num painel que abre pela engrenagem, menu ⋮ da conversa e anexos atrás do clipe
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [menuConversa, setMenuConversa] = useState(false);
  const [anexos, setAnexos] = useState(false);
  // Celular, conversa aberta: painel de emojis, foto tirada (prévia com legenda) e botão "ir ao fim"
  const [emojis, setEmojis] = useState(false);
  // Anexo escolhido (foto, documento, vídeo, áudio ou um dos Arquivos): abre a tela de confirmação com legenda
  const [anexo, setAnexo] = useState<{ arquivo?: File; id?: string; nome: string; tipo: "imagem" | "video" | "audio" | "documento" } | null>(null);
  const [folha, setFolha] = useState(false);
  const [cameraEscolha, setCameraEscolha] = useState(false);
  // Celular: cartão que abre ao tocar na foto do lead (Mensagem, Ligar, Câmera, Informações)
  const [cartao, setCartao] = useState<{ id: string; nome: string; telefone: string; temFoto: boolean; completo: boolean } | null>(null);
  const [erroFoto, setErroFoto] = useState("");
  const [longe, setLonge] = useState(false);
  const [visor, setVisor] = useState<{ src: string; nome: string; tipo: "imagem" | "video" | "documento" } | null>(null);
  const campoTexto = useRef<HTMLTextAreaElement>(null);
  // Celular, estilo WhatsApp: menu ⋮ da lista, seleção por toque longo e confirmação de "tirar da lista"
  const [menuTres, setMenuTres] = useState(false);
  // Computador (prévia aprovada em 15/12/2026, layout do WhatsApp nas cores da plataforma): menu ⋮ ao lado do título da lista e quadro de filtros
  const [menuPC, setMenuPC] = useState(false);
  const [filtrosPC, setFiltrosPC] = useState(false);
  // Clicar fora fecha o menu ⋮ (a janela do Script de Atendimento, aberta pelo menu, não conta como "fora")
  useFecharFora(menuPC, () => setMenuPC(false), (a) => !!a.closest('[data-testid="abrir-menu-pc"], [data-testid="menu-pc"], [role="dialog"]'));
  const [sel, setSel] = useState<string[]>([]);
  const [menuSel, setMenuSel] = useState(false);
  // Tocar fora do menu ⋮ da barra de seleção fecha só o menu (a seleção continua)
  useFecharFora(menuSel, () => setMenuSel(false), (a) => !!a.closest('[data-testid="sel-mais"], [data-testid="menu-sel-lista"]'));
  const [confirmarOcultar, setConfirmarOcultar] = useState(false);
  const toque = useRef<{ timer: ReturnType<typeof setTimeout> | null; x: number; y: number; fez: boolean }>({ timer: null, x: 0, y: 0, fez: false });
  const [celular, setCelular] = useState(false); // tela de celular ou tablet (< 1024 px; pedido do dono 15/12/2026: tablet igual ao celular)
  // Vindo do cartão da foto → "Câmera": abre a conversa já com a folha de anexos
  useEffect(() => {
    if (celular && p.aberto?.podeResponder && sp.get("anexo") === "1") { setFolha(true); const q = new URLSearchParams(sp.toString()); q.delete("anexo"); router.replace(`${pathname}?${q.toString()}`); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [celular, p.aberto?.id]);
  const [alvoBarra, setAlvoBarra] = useState<HTMLElement | null>(null); // lugar da lupa/engrenagem na barra de título
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px)");
    const ler = () => setCelular(mq.matches);
    ler(); mq.addEventListener("change", ler);
    setAlvoBarra(document.getElementById("barra-conversas-acoes"));
    return () => mq.removeEventListener("change", ler);
  }, []);
  // Tocar fora das conversas e da barra de ações desfaz a seleção (como em Leads)
  useEffect(() => {
    if (!sel.length) return;
    const fora = (e: MouseEvent) => {
      const alvo = e.target as HTMLElement | null;
      if (alvo?.closest('[data-testid="conversa-linha"], [data-testid="barra-selecao"], [role="dialog"]')) return;
      setSel([]); setMenuSel(false);
    };
    document.addEventListener("click", fora);
    return () => document.removeEventListener("click", fora);
  }, [sel.length]);
  // Conversa aberta: esconde o menu de baixo do celular (a caixa de escrever ocupa o lugar); na lista ele aparece
  const temConversa = !!p.aberto;
  useEffect(() => {
    if (!temConversa) return;
    document.body.setAttribute("data-conversa-aberta", "1");
    return () => document.body.removeAttribute("data-conversa-aberta");
  }, [temConversa]);
  // Painel de filtros aberto (celular e tablet): o menu de baixo some para não cobrir o botão "Aplicar" (prévia aprovada em 15/12/2026, decisão #436)
  useEffect(() => {
    if (!filtrosAbertos) return;
    document.body.setAttribute("data-filtros-abertos", "1");
    return () => document.body.removeAttribute("data-filtros-abertos");
  }, [filtrosAbertos]);
  // Conversa que saiu da lista (ou abriu uma conversa) deixa de estar selecionada
  useEffect(() => { setSel((s) => s.filter((id) => p.lista.some((c) => c.id === id))); }, [p.lista]);
  useEffect(() => { if (p.aberto) { setSel([]); setMenuSel(false); } }, [p.aberto]);
  const [busca, setBusca] = useState(p.filtros.q);
  const fim = useRef<HTMLDivElement>(null);
  const arquivoRef = useRef<HTMLInputElement>(null);
  const [arquivoId, setArquivoId] = useState("");
  const [temArquivoLocal, setTemArquivoLocal] = useState(false); // arquivo escolhido no computador/celular
  const [erroAudio, setErroAudio] = useState("");
  // Altura da caixa de escrever: o ícone flutuante do suporte fica acima dela no celular (decisão #137)
  const caixa = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const el = caixa.current;
    const raiz = document.documentElement;
    if (!el) { raiz.style.removeProperty("--caixa-conversa"); return; }
    const medir = () => raiz.style.setProperty("--caixa-conversa", `${el.getBoundingClientRect().height + 8}px`);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => { ro.disconnect(); raiz.style.removeProperty("--caixa-conversa"); };
  }, [p.aberto?.id, p.aberto?.podeResponder]);

  // Atualiza a cada 5 s (mensagens novas e respostas da IA)
  useEffect(() => {
    const t = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(t);
  }, [router]);
  // Abrir a conversa zera as não lidas
  useEffect(() => {
    if (p.aberto?.podeResponder && p.aberto.naoLidas > 0) void marcarLida(p.aberto.id);
  }, [p.aberto?.id, p.aberto?.naoLidas, p.aberto?.podeResponder]);
  // Abre (e recebe mensagem nova) mostrando a mais recente. Rola só a área das mensagens — antes o
  // scrollIntoView rolava a página inteira e escondia o cabeçalho da conversa.
  useEffect(() => {
    const area = fim.current?.parentElement;
    if (area) area.scrollTop = area.scrollHeight;
    setLonge(false);
  }, [p.aberto?.id, p.mensagens.length, celular]);
  // Insere um emoji na posição do cursor; apagar tira o último caractere visível antes do cursor
  const inserirEmoji = (e: string) => {
    const el = campoTexto.current;
    const ini = el?.selectionStart ?? texto.length, fimSel = el?.selectionEnd ?? texto.length;
    setTexto(texto.slice(0, ini) + e + texto.slice(fimSel));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(ini + e.length, ini + e.length); });
  };
  const apagarEmoji = () => {
    const el = campoTexto.current;
    const pos = el?.selectionStart ?? texto.length;
    const antes = Array.from(new Intl.Segmenter("pt-BR", { granularity: "grapheme" }).segment(texto.slice(0, pos)), (x) => x.segment);
    antes.pop();
    const novo = antes.join("");
    setTexto(novo + texto.slice(pos));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(novo.length, novo.length); });
  };

  // Envio do formulário (texto + arquivo escolhido)
  const enviarForm = (e: React.FormEvent) => {
    e.preventDefault();
    const a = p.aberto;
    if (!a) return;
                  const fd = new FormData();
                  fd.set("texto", texto);
                  if (arquivoId) fd.set("arquivoId", arquivoId);
                  const f = arquivoRef.current?.files?.[0];
                  if (f) fd.set("arquivo", f);
                  rodar(() => enviarMensagem(a.id, fd), () => { setTexto(""); setArquivoId(""); setTemArquivoLocal(false); if (arquivoRef.current) arquivoRef.current.value = ""; });
                };

  const ir = (mudar: Record<string, string>) => {
    setFiltrosAbertos(false); setMenuConversa(false);
    const q = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(mudar)) if (v) q.set(k, v); else q.delete(k);
    router.push(`${pathname}?${q.toString()}`);
  };
  // Apagou a pesquisa: volta sozinho para a lista completa, sem precisar confirmar (v1.130.1)
  useEffect(() => {
    if (busca.trim() === "" && p.filtros.q) ir({ q: "" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busca]);
  const rodar = (acao: () => Promise<{ ok: boolean; mensagem: string }>, depois?: () => void) =>
    iniciar(async () => {
      const r = await acao();
      toast(r.mensagem, r.ok ? "ok" : "erro");
      if (r.ok) depois?.();
      router.refresh();
    });

  // Seleção por toque longo (celular): depois de selecionar, tocar marca/desmarca
  const alternar = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const executar = (acao: AcaoLote) => rodar(() => acaoNasConversas(sel, acao), () => { setSel([]); setMenuSel(false); });
  const selItens = p.lista.filter((c) => sel.includes(c.id));
  const todasFixadas = selItens.length > 0 && selItens.every((c) => c.fixada);
  const todasFavoritas = selItens.length > 0 && selItens.every((c) => c.favorita);
  const temNaoLida = selItens.some((c) => c.naoLidas > 0);
  const cancelarToque = () => { if (toque.current.timer) { clearTimeout(toque.current.timer); toque.current.timer = null; } };
  const iniciarToque = (e: React.PointerEvent, id: string) => {
    if (!celular || !p.podeAgir || sel.length) return;
    cancelarToque();
    toque.current.x = e.clientX; toque.current.y = e.clientY; toque.current.fez = false;
    toque.current.timer = setTimeout(() => { toque.current.fez = true; toque.current.timer = null; setSel([id]); try { navigator.vibrate?.(15); } catch { /* sem vibração */ } }, 450);
  };
  const moverToque = (e: React.PointerEvent) => { if (Math.abs(e.clientX - toque.current.x) > 10 || Math.abs(e.clientY - toque.current.y) > 10) cancelarToque(); };
  const verFixo = p.filtros.ver === "semresposta" || p.filtros.ver === "ocultas";
  // Botões do celular: Todas, Não lidas, Favoritas e depois os WhatsApps (1, 2, 3, 4); as outras opções ficam no menu ⋮
  const pilulasCelular = (
    <div className="flex gap-2 mt-2 overflow-x-auto no-scrollbar" role="tablist" aria-label="Mostrar conversas" data-testid="botoes-ver">
      {([
        ["todos", "Todas", 0, !p.filtros.ver && !p.chipAtivo, { ver: "", chip: "", lead: "" }, null],
        ["naolidos", "Não lidas", p.totalNaoLidas, p.filtros.ver === "naolidos" && !p.chipAtivo, { ver: "naolidos", chip: "", lead: "" }, null],
        ["favoritas", "Favoritas", 0, p.filtros.ver === "favoritas" && !p.chipAtivo, { ver: "favoritas", chip: "", lead: "" }, null],
        ...(p.chips ?? []).map((c) => [`chip-${c.id}`, c.rotulo.split(" — ")[0].replace("WhatsApp principal", "Principal"), c.naoLidas, p.chipAtivo === c.id, { ver: "", chip: c.id, lead: "" }, { cor: c.cor, fundo: c.fundo }] as const),
        ...(verFixo ? [[p.filtros.ver, p.filtros.ver === "ocultas" ? "Ocultas" : "Sem resposta", 0, true, { ver: "", chip: "", lead: "" }, null] as const] : []),
      ] as const).map(([k, rotulo, n, ativo, destino, cor]) => (
        <button key={k} type="button" role="tab" aria-selected={ativo} data-testid={`botao-${k}`} onClick={() => ir(destino)}
          className="rounded-full px-3 py-1 text-[14px] font-bold whitespace-nowrap shrink-0"
          style={cor
            // Botão de WhatsApp: já vem com a cor do chip (bolinha, borda e, ao escolher, o fundo)
            ? { border: `${ativo ? 2 : 1}px solid ${cor.cor}`, background: ativo ? cor.fundo : "transparent", color: "inherit" }
            : { border: `1px solid ${ativo ? "var(--primary)" : "var(--border)"}`, background: ativo ? "var(--primary-soft)" : "transparent", color: ativo ? "var(--primary)" : "inherit" }}>
          {cor && <span className="inline-block w-2.5 h-2.5 rounded-full mr-1.5 align-middle" style={{ background: cor.cor }} aria-hidden />}
          {rotulo}{n > 0 && <span className="ml-1" style={{ color: cor ? cor.cor : "var(--primary)" }}>{n}</span>}{verFixo && k === p.filtros.ver ? " ✕" : ""}
        </button>
      ))}
    </div>
  );

  const a = p.aberto;
  return (
    // Rolagem da tela (pedido do dono, decisão #136): a página rola só até a barra de busca encostar no topo fixo;
    // daí em diante este bloco ocupa a altura da tela e só a lista de conversas e as mensagens rolam.
    // Ficam fixos: busca e filtros, cabeçalho da conversa e a caixa de escrever.
    // Altura do topo fixo: 52 px; abaixo de 1024 px soma a fileira do menu (44 px). Sobra embaixo = espaço do <main>.
    <div
      className={`cm-raiz lg:!static lg:!h-auto lg:flex-1 lg:!min-h-[200px] sticky max-lg:fixed max-lg:inset-x-0 ${a ? "max-lg:bottom-0" : "max-lg:bottom-[calc(64px+env(safe-area-inset-bottom))]"} max-lg:!h-auto z-10 flex flex-col lg:pt-3 min-h-[360px] top-[calc(var(--safe-area-inset-top)+52px)] h-[calc(100dvh-var(--safe-area-inset-top)-52px)] sm:h-[calc(100dvh-var(--safe-area-inset-top)-52px-16px)] lg:h-[calc(100dvh-var(--safe-area-inset-top)-52px-16px)]`}
      style={{ background: "var(--bg)" }}
      data-testid="area-conversas"
    >
      {/* Celular: só a engrenagem na barra de título (portal); abre o painel de filtros. A busca fica direto na tela (v1.127.0) */}
      {!a && alvoBarra && createPortal(
        <>
          <button type="button" className="p-2 text-[22px] font-bold leading-none relative !bg-transparent !border-0 !shadow-none" aria-label="Mais opções das conversas" aria-expanded={menuTres} data-testid="abrir-menu-conversas" onClick={() => setMenuTres((v) => !v)}
            style={menuTres ? { color: "var(--primary)" } : undefined}>
            ⋮
            {!menuTres && (p.chipAtivo || p.filtros.status || p.filtros.temp) && <span className="absolute top-1 right-1 w-2.5 h-2.5 rounded-full" style={{ background: "var(--primary)" }} />}
          </button>
        </>, alvoBarra)}
      {/* Menu ⋮ da lista (celular): as opções que não cabem na tela, como no WhatsApp */}
      {!a && celular && menuTres && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setMenuTres(false)} aria-hidden />
          <div className="fixed right-2 top-[calc(var(--safe-area-inset-top)+56px)] z-50 w-[270px] rounded-2xl py-1.5 shadow-xl" role="menu" data-testid="menu-conversas" style={{ background: "var(--surface-solid, #fff)", border: "1px solid var(--border)" }}>
            <button type="button" role="menuitem" className="w-full text-left px-4 py-3 text-[15px] !bg-transparent !border-0" data-testid="abrir-filtros" onClick={() => { setMenuTres(false); setFiltrosAbertos(true); }}>Filtros (status e temperatura)</button>
            {p.temIA && (
              <label className="flex items-center justify-between gap-3 px-4 py-3 text-[15px] cursor-pointer">
                IA responde sozinha
                <input type="checkbox" className="w-5 h-5 accent-emerald-600" checked={p.iaLigada} disabled={pendente} onChange={(e) => rodar(() => ligarIAConversas(e.target.checked))} data-testid="ia-geral-menu" />
              </label>
            )}
            {p.scriptNo && <div className="px-4 py-2" data-testid="script-menu">{p.scriptNo}</div>}
            <button type="button" role="menuitem" className="w-full text-left px-4 py-3 text-[15px] !bg-transparent !border-0" data-testid="menu-semresposta" onClick={() => ir({ ver: "semresposta", chip: "", lead: "" })}>Sem resposta</button>
            {p.podeAgir && <button type="button" role="menuitem" className="w-full text-left px-4 py-3 text-[15px] !bg-transparent !border-0" data-testid="menu-ocultas" onClick={() => ir({ ver: "ocultas", chip: "", lead: "" })}>Ocultas</button>}
            {p.podeAgir && <button type="button" role="menuitem" className="w-full text-left px-4 py-3 text-[15px] !bg-transparent !border-0" data-testid="menu-selecionar-todas" onClick={() => { setMenuTres(false); setSel(p.lista.map((c) => c.id)); }}>Selecionar todas</button>}
            {p.podeAgir && <button type="button" role="menuitem" className="w-full text-left px-4 py-3 text-[15px] !bg-transparent !border-0" data-testid="menu-tudo-lido" disabled={pendente} onClick={() => { setMenuTres(false); rodar(() => marcarTudoLido()); }}>Marcar tudo como lido</button>}
            <button type="button" role="menuitem" className="w-full text-left px-4 py-3 text-[15px] !bg-transparent !border-0" data-testid="abrir-menu-sistema"
              onClick={() => { setMenuTres(false); document.querySelector<HTMLElement>("[data-testid=menu-celular]")?.click(); }}>Menu do sistema</button>
          </div>
        </>
      )}
      {/* Barra de seleção (celular): cobre a barra de título enquanto há conversas marcadas */}
      {(!a || !celular) && sel.length > 0 && createPortal(
        <div className="fixed inset-x-0 top-[var(--safe-area-inset-top)] h-[52px] z-[70] flex items-center gap-1 px-2" style={{ background: "var(--surface-solid, #fff)", borderBottom: "1px solid var(--border)" }} data-testid="barra-selecao">
          <button type="button" className="p-2 !bg-transparent !border-0 !shadow-none text-[22px] leading-none" aria-label="Cancelar seleção" onClick={() => { setSel([]); setMenuSel(false); }}>←</button>
          <b className="text-[19px] flex-1" data-testid="qtd-selecionadas">{sel.length}</b>
          <button type="button" className="p-2.5 !bg-transparent !border-0 !shadow-none" aria-label={todasFixadas ? "Soltar do topo" : "Fixar no topo"} data-testid="sel-fixar" disabled={pendente} onClick={() => executar(todasFixadas ? "desafixar" : "fixar")}><Ic d={D_FIXAR} cheio={todasFixadas} /></button>
          <button type="button" className="p-2.5 !bg-transparent !border-0 !shadow-none" aria-label="Tirar da lista" data-testid="sel-excluir" disabled={pendente} onClick={() => setConfirmarOcultar(true)}><Ic d={D_LIXO} /></button>
          <button type="button" className="p-2.5 !bg-transparent !border-0 !shadow-none" aria-label={temNaoLida ? "Marcar como lida" : "Marcar como não lida"} data-testid="sel-lida" disabled={pendente} onClick={() => executar(temNaoLida ? "lida" : "naolida")}><Ic d={temNaoLida ? "M3 7l9 6 9-6M5 5h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2z" : "M3 7l9 6 9-6M5 5h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2z"} /></button>
          <button type="button" className="p-2.5 !bg-transparent !border-0 !shadow-none" aria-label={todasFavoritas ? "Tirar das favoritas" : "Favoritar"} data-testid="sel-favoritar" disabled={pendente} onClick={() => executar(todasFavoritas ? "desfavoritar" : "favoritar")}><Ic d={D_ESTRELA} cheio={todasFavoritas} /></button>
          <button type="button" className="p-2.5 !bg-transparent !border-0 !shadow-none text-[22px] font-bold leading-none" aria-label="Mais opções" data-testid="sel-mais" onClick={() => setMenuSel((v) => !v)}>⋮</button>
          {menuSel && (
            <div className="absolute right-2 top-[52px] w-[220px] rounded-2xl py-1.5 shadow-xl" role="menu" data-testid="menu-sel-lista" style={{ background: "var(--surface-solid, #fff)", border: "1px solid var(--border)" }}>
              <button type="button" role="menuitem" className="w-full text-left px-4 py-3 text-[15px] !bg-transparent !border-0" data-testid="sel-todas" onClick={() => { setSel(p.lista.map((c) => c.id)); setMenuSel(false); }}>Selecionar todas</button>
            </div>
          )}
        </div>, document.body)}
      {/* Cartão da foto do lead (celular): Mensagem, Ligar, Câmera, Informações */}
      {celular && cartao && (
        <CartaoLead leadId={cartao.id} nome={cartao.nome} telefone={cartao.telefone} temFoto={cartao.temFoto} completo={cartao.completo} aoFechar={() => setCartao(null)}
          aoMensagem={() => { if (p.aberto?.id === cartao.id) campoTexto.current?.focus(); else ir({ lead: cartao.id }); }}
          aoCamera={() => { if (p.aberto?.id === cartao.id) setFolha(true); else ir({ lead: cartao.id, anexo: "1" }); }}
          aoInfo={() => router.push(`/leads?q=${encodeURIComponent(cartao.telefone.replace(/\D/g, ""))}&lead=${cartao.id}`)} />
      )}
      {/* Confirmação de "tirar da lista" (celular) */}
      {confirmarOcultar && createPortal(
        <div className="fixed inset-0 z-[90] flex items-end justify-center p-3" style={{ background: "rgba(0,0,0,.4)" }} role="dialog" aria-modal="true" aria-label="Tirar da lista" data-testid="confirmar-ocultar">
          <div className="card w-full max-w-md p-4 !bg-[color:var(--surface-solid,#fff)]">
            <b className="text-[16px] block">Tirar {sel.length > 1 ? `${sel.length} conversas` : "esta conversa"} da lista?</b>
            <p className="text-[13.5px] mt-1.5" style={{ color: "var(--muted)" }}>O lead e todo o histórico continuam guardados. A conversa volta sozinha se o lead escrever, e você a encontra em ⋮ → Ocultas.</p>
            <div className="flex gap-2 mt-4">
              <button type="button" className="btn-ghost flex-1 justify-center" onClick={() => setConfirmarOcultar(false)}>Cancelar</button>
              <button type="button" className="btn-primary flex-1 justify-center" data-testid="confirmar-ocultar-sim" disabled={pendente} onClick={() => { setConfirmarOcultar(false); executar("ocultar"); }}>Tirar da lista</button>
            </div>
          </div>
        </div>, document.body)}
      {/* Abas de chip + busca e filtros: no computador ficam à mostra; no celular abrem num painel de tela cheia */}
      <div className={`${filtrosAbertos ? "max-lg:flex max-lg:flex-col" : "hidden"} lg:hidden max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:top-[calc(var(--safe-area-inset-top)+52px)] max-lg:z-50 max-lg:p-4 max-lg:overflow-y-auto painel-solido`}
        data-testid="painel-filtros">
      {p.chips && (
        <>
        <b className="hidden text-[14px] mb-2">Chip de WhatsApp</b>
        <div className="flex flex-wrap gap-2 mb-3 shrink-0 max-lg:hidden" role="tablist" aria-label="Chips de WhatsApp" data-testid="abas-chips">
          <button type="button" role="tab" aria-selected={!p.chipAtivo} data-testid="aba-chip-todos" onClick={() => ir({ chip: "", lead: "" })}
            className="rounded-xl max-lg:rounded-full px-3 py-1.5 max-lg:py-1 text-left text-[13px] font-bold flex items-center gap-2 shrink-0 whitespace-nowrap"
            style={{ border: `2px solid ${!p.chipAtivo ? "var(--primary)" : "var(--border)"}`, boxShadow: !p.chipAtivo ? "0 0 0 2px var(--primary-soft)" : undefined, background: !p.chipAtivo ? "var(--primary-soft)" : "var(--card, transparent)" }}>
            <span><span className="max-lg:hidden">Todos os chips</span><span className="lg:hidden">Todos</span><small className="max-lg:hidden block font-normal text-[11.5px]" style={{ color: "var(--muted)" }}>{p.chips.reduce((t, c) => t + c.conversas, 0)} conversas</small></span>
            {p.chips.some((c) => c.naoLidas > 0) && <span className="chip !text-[11px] !py-0 !px-1.5 max-lg:!bg-transparent max-lg:!px-0" style={{ background: "var(--primary)", color: "#fff" }}><span className="max-lg:text-[var(--primary)]">{p.chips.reduce((t, c) => t + c.naoLidas, 0)}</span></span>}
          </button>
          {p.chips.map((c) => (
            <button key={c.id} type="button" role="tab" aria-selected={p.chipAtivo === c.id} data-testid="aba-chip" data-chip={c.id} onClick={() => ir({ chip: c.id, lead: "" })}
              className="rounded-xl max-lg:rounded-full px-3 py-1.5 max-lg:py-1 text-left text-[13px] font-bold flex items-center gap-2 shrink-0 whitespace-nowrap"
              style={{ border: `2px solid ${p.chipAtivo === c.id ? c.cor : "var(--border)"}`, boxShadow: p.chipAtivo === c.id ? `0 0 0 2px ${c.fundo}` : undefined, background: p.chipAtivo === c.id ? c.fundo : "var(--card, transparent)" }}>
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: c.cor }} />
              <span><span className="max-lg:hidden">{c.rotulo}</span><span className="lg:hidden">{c.rotulo.split(" — ")[0].replace("WhatsApp principal", "Principal")}</span><small className="max-lg:hidden block font-normal text-[11.5px]" style={{ color: "var(--muted)" }}>{c.numero ? `${c.numero} · ` : ""}{c.conversas} conversas</small></span>
              {c.naoLidas > 0 && <span className="chip !text-[11px] !py-0 !px-1.5 max-lg:!bg-transparent max-lg:!px-0" style={{ background: "var(--primary)", color: "#fff" }}><span className="max-lg:text-[var(--primary)]">{c.naoLidas}</span></span>}
            </button>
          ))}
        </div>
        </>
      )}
      <div className="card p-3 flex flex-wrap items-center gap-2 shrink-0 max-lg:!flex-col max-lg:!items-stretch max-lg:!bg-transparent max-lg:!border-0 max-lg:!shadow-none max-lg:!p-0 max-lg:!gap-1">
        <form className="flex gap-2 flex-1 min-w-[220px] max-lg:hidden" onSubmit={(e) => { e.preventDefault(); ir({ q: busca.trim() }); }}>
          <input className="input !py-1.5" placeholder={celular ? "Nome, telefone ou código" : "Buscar por nome, telefone ou código"} value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar conversa" />
          <button className="btn-ghost !py-1.5 max-lg:hidden">Buscar</button>
        </form>
        <b className="lg:hidden text-[14px] mt-3">Status</b>
        <select className="input !py-1.5 !w-auto max-lg:!w-full" value={p.filtros.status} onChange={(e) => ir({ status: e.target.value })} aria-label="Filtrar por status">
          <option value="">Todos os status</option>
          {LISTA_STATUS.map((s) => <option key={s} value={s}>{STATUS_LEAD[s].rotulo}</option>)}
        </select>
        <b className="lg:hidden text-[14px] mt-3">Temperatura</b>
        <select className="input !py-1.5 !w-auto max-lg:!w-full" value={p.filtros.temp} onChange={(e) => ir({ temp: e.target.value })} aria-label="Filtrar por temperatura">
          <option value="">Quente, Morno e Frio</option>
          {Object.entries(TEMP).map(([k, v]) => <option key={k} value={k}>{v.rotulo}</option>)}
        </select>
        {p.temIA && (
          <>
          <b className="lg:hidden text-[14px] mt-3">IA</b>
          <label className="flex items-center gap-2 text-[13px] font-bold cursor-pointer ml-auto max-lg:ml-0">
            <input type="checkbox" className="w-4 h-4 accent-emerald-600" checked={p.iaLigada} disabled={pendente}
              onChange={(e) => rodar(() => ligarIAConversas(e.target.checked))} data-testid="ia-geral" />
            IA responde sozinha
          </label>
          </>
        )}
      </div>

      <button type="button" className="btn-primary lg:hidden w-full mt-auto !py-3 sticky bottom-0" data-testid="aplicar-filtros" onClick={() => ir({ q: busca.trim() })}>Aplicar</button>
      </div>

      {/* Celular, lista de conversas (v1.127.0): barra de pesquisa direto na tela e os botões Todos / Não lidos */}
      {!a && (
        <div className="lg:hidden shrink-0 px-3 pt-2 pb-2 cm-pesquisa" data-testid="barra-pesquisa-celular">
          <form onSubmit={(e) => { e.preventDefault(); ir({ q: busca.trim() }); }}>
            <label className="flex items-center gap-2 rounded-full px-3 py-1.5" style={{ background: "var(--surface-3, #eef2ef)", border: "1px solid var(--border)" }}>
              <span aria-hidden className="text-[15px]" style={{ color: "var(--muted)" }}>🔍</span>
              <input className="flex-1 min-w-0 bg-transparent outline-none text-[15px]" style={{ border: 0, boxShadow: "none", padding: 0 }} type="search" enterKeyHint="search"
                placeholder="Pesquisar..." value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Pesquisar conversa" data-testid="pesquisa-celular" />
            </label>
          </form>
          {pilulasCelular}
        </div>
      )}

      <div className={`card mt-3 max-lg:!mt-0 flex-1 min-h-0 grid grid-rows-[minmax(0,1fr)] max-lg:grid-cols-[minmax(0,1fr)] lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[420px_minmax(0,1fr)] overflow-hidden max-lg:!rounded-none max-lg:!border-0 max-lg:!shadow-none max-lg:!bg-transparent`}>
        {/* Lista de conversas */}
        <aside className={`${a ? "hidden lg:flex" : "flex"} flex-col min-h-0 cm-lista`} style={{ borderRight: "1px solid var(--border)" }}>
          {/* Computador: título com o menu ⋮, pesquisa e botões (como no WhatsApp). No celular nada disso aparece aqui */}
          <div className="max-lg:hidden shrink-0 relative px-3 pt-3 pb-2" data-testid="topo-lista">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="font-display text-[22px] font-extrabold flex-1 min-w-0 truncate">Conversas IA</h1>
              <button type="button" className="shrink-0 w-[38px] h-[38px] rounded-full flex items-center justify-center text-[20px] font-bold leading-none" style={{ border: "1px solid var(--border)" }}
                aria-label="Mais opções das conversas" aria-haspopup="menu" aria-expanded={menuPC} data-testid="abrir-menu-pc" onClick={() => setMenuPC((v) => !v)}>
                ⋮
                {!menuPC && (p.filtros.status || p.filtros.temp) && <span className="absolute top-3 right-3 w-2.5 h-2.5 rounded-full" style={{ background: "var(--primary)" }} />}
              </button>
            </div>
            {/* Menu ⋮: as opções da lista (as mesmas do celular) */}
            {menuPC && (
              <div className="absolute right-3 top-[56px] z-30 w-[280px] max-w-[calc(100%-24px)] rounded-xl py-1.5 shadow-xl painel-solido" role="menu" data-testid="menu-pc" style={{ background: "var(--surface-solid, #fff)", border: "1px solid var(--border)" }}>
                <button type="button" role="menuitem" className="w-full text-left px-4 py-2.5 text-[14px] !bg-transparent !border-0" data-testid="abrir-filtros-pc" onClick={() => { setMenuPC(false); setFiltrosPC((v) => !v); }}>Filtros (status e temperatura)</button>
                <button type="button" role="menuitem" className="w-full text-left px-4 py-2.5 text-[14px] !bg-transparent !border-0" data-testid="menu-pc-semresposta" onClick={() => { setMenuPC(false); ir({ ver: "semresposta", chip: "", lead: "" }); }}>Sem resposta</button>
                {p.podeAgir && <button type="button" role="menuitem" className="w-full text-left px-4 py-2.5 text-[14px] !bg-transparent !border-0" data-testid="menu-pc-ocultas" onClick={() => { setMenuPC(false); ir({ ver: "ocultas", chip: "", lead: "" }); }}>Ocultas</button>}
                {p.podeAgir && <button type="button" role="menuitem" className="w-full text-left px-4 py-2.5 text-[14px] !bg-transparent !border-0" data-testid="menu-pc-selecionar" onClick={() => { setMenuPC(false); setSel(p.lista.map((c) => c.id)); }}>Selecionar todas</button>}
                {p.podeAgir && <button type="button" role="menuitem" className="w-full text-left px-4 py-2.5 text-[14px] !bg-transparent !border-0" data-testid="menu-pc-tudo-lido" disabled={pendente} onClick={() => { setMenuPC(false); rodar(() => marcarTudoLido()); }}>Marcar tudo como lido</button>}
                {(p.scriptNo || p.temIA) && <hr className="my-1" style={{ borderColor: "var(--border)" }} />}
                {p.scriptNo && <div className="px-4 py-2" data-testid="script-menu-pc">{p.scriptNo}</div>}
                {p.temIA && (
                  <label className="flex items-center justify-between gap-3 px-4 py-2.5 text-[14px] cursor-pointer">
                    IA responde sozinha
                    <input type="checkbox" className="w-5 h-5 accent-emerald-600" checked={p.iaLigada} disabled={pendente} onChange={(e) => rodar(() => ligarIAConversas(e.target.checked))} data-testid="ia-geral-pc" />
                  </label>
                )}
              </div>
            )}
            <form className="mt-2" onSubmit={(e) => { e.preventDefault(); ir({ q: busca.trim() }); }}>
              <label className="flex items-center gap-2 rounded-full px-4 py-2" style={{ border: "1px solid var(--border)" }}>
                <span aria-hidden className="text-[14px]" style={{ color: "var(--muted)" }}>🔍</span>
                <input className="flex-1 min-w-0 bg-transparent outline-none text-[14px] text-ellipsis" style={{ border: 0, boxShadow: "none", padding: 0 }} type="search" enterKeyHint="search"
                  title="Pesquisar por nome, telefone ou código" placeholder="Pesquisar por nome, telefone ou código" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar conversa" data-testid="pesquisa-pc" />
              </label>
            </form>
            {/* Filtros de status e temperatura (abre pelo menu ⋮) */}
            {filtrosPC && (
              <div className="mt-2 flex flex-wrap items-center gap-2" data-testid="filtros-pc">
                <select className="input !py-1.5 !w-auto flex-1 min-w-[130px] !text-[13px]" value={p.filtros.status} onChange={(e) => ir({ status: e.target.value })} aria-label="Filtrar por status">
                  <option value="">Todos os status</option>
                  {LISTA_STATUS.map((st) => <option key={st} value={st}>{STATUS_LEAD[st].rotulo}</option>)}
                </select>
                <select className="input !py-1.5 !w-auto flex-1 min-w-[130px] !text-[13px]" value={p.filtros.temp} onChange={(e) => ir({ temp: e.target.value })} aria-label="Filtrar por temperatura">
                  <option value="">Quente, Morno e Frio</option>
                  {Object.entries(TEMP).map(([k, v]) => <option key={k} value={k}>{v.rotulo}</option>)}
                </select>
                <button type="button" className="btn-ghost !py-1.5 !text-[13px]" onClick={() => setFiltrosPC(false)}>Fechar</button>
              </div>
            )}
            {pilulasCelular}
          </div>
          {p.lista.length === 0 ? (
            <p className="text-[13px] p-4" style={{ color: "var(--muted)" }}>Nenhuma conversa ainda. Elas aparecem quando um lead responde ou recebe uma campanha.</p>
          ) : (
            <ul className="overflow-y-auto flex-1" data-testid="lista-conversas">
              {p.lista.map((c) => {
                const chip = p.chips?.find((x) => x.id === c.chip) ?? null;
                return (
                <li key={c.id}>
                  <button type="button" data-testid="conversa-linha" data-lead={c.id}
                    onClick={() => { if (toque.current.fez) { toque.current.fez = false; return; } if (sel.length) { alternar(c.id); return; } ir({ lead: c.id }); }}
                    onPointerDown={(e) => iniciarToque(e, c.id)} onPointerMove={moverToque} onPointerUp={cancelarToque} onPointerLeave={cancelarToque} onPointerCancel={cancelarToque}
                    onContextMenu={(e) => { if (celular && p.podeAgir) e.preventDefault(); }}
                    className="w-full text-left px-3 py-2.5 max-lg:py-3 flex gap-2 max-lg:gap-3 relative max-lg:!border-b-0 max-lg:select-none max-lg:[-webkit-touch-callout:none]" data-chip-conversa={c.chip ?? undefined}
                    style={{ borderBottom: "1px solid var(--border)", background: sel.includes(c.id) ? "var(--primary-soft)" : a?.id === c.id ? "var(--primary-soft)" : undefined }}>
                    {chip && <span className="max-lg:hidden absolute left-0 top-0 bottom-0 w-1" style={{ background: chip.cor }} aria-hidden />}
                    <span className="relative shrink-0 inline-flex max-lg:[&>:first-child]:!w-[52px] max-lg:[&>:first-child]:!h-[52px] max-lg:[&>:first-child]:!min-w-[52px]"
                      onPointerDown={(e) => { if (celular) e.stopPropagation(); }} onPointerUp={(e) => { if (celular) e.stopPropagation(); }}
                      onClick={(e) => { if (celular && !sel.length) { e.stopPropagation(); setCartao({ id: c.id, nome: c.nome, telefone: c.telefone, temFoto: c.temFoto, completo: p.podeAgir }); } }} data-testid="foto-conversa-linha">
                      <FotoLead leadId={c.id} temFoto={c.temFoto} nome={c.nome} tamanho={38} cor={chip?.cor} />
                      {chip && !sel.includes(c.id) && <i className="lg:hidden absolute -right-0.5 -bottom-0.5 w-3 h-3 rounded-full border-2 border-white" style={{ background: chip.cor }} aria-hidden />}
                      {sel.includes(c.id) && <span className="absolute -right-0.5 -bottom-0.5 w-[22px] h-[22px] rounded-full flex items-center justify-center text-white text-[13px] font-extrabold" style={{ background: "var(--primary)", border: "2px solid var(--surface-solid, #fff)" }} data-testid="marca-selecionada" aria-hidden>✓</span>}
                    </span>
                    <div className="min-w-0 flex-1">
                      {/* Nome corta com "…" e nunca passa por cima da temperatura nem da hora */}
                      <div className="flex items-center gap-1.5 min-w-0">
                        <b className="text-[14px] max-lg:text-[16px] truncate min-w-0">{c.nome || c.telefone}</b>
                        {c.favorita && <span className="shrink-0 text-[13px] leading-none" style={{ color: "#f5a524" }} aria-label="Favorita" data-testid="marca-favorita">★</span>}
                        <span className="shrink-0 inline-flex"><Chip t={c.temperatura} /></span>
                        {c.iaPausada && <span className="text-[11px] font-bold shrink-0 whitespace-nowrap" style={{ color: "#b54708" }}>IA pausada</span>}
                      </div>
                      <p className="text-[13px] max-lg:text-[14px] flex items-center min-w-0" style={{ color: "var(--muted)" }} data-testid="previa-lista">
                        {/* Se a última mensagem é nossa (você, IA ou campanha), mostra a marca de entrega como no WhatsApp */}
                        {c.ultima && c.ultima.autor !== "LEAD" && <span className="shrink-0 mr-1 -ml-1" data-testid="previa-marcas"><Marcas n={c.ultima.entrega} /></span>}
                        <span className="truncate">{previa(c.ultima, celular)}</span>
                      </p>
                      {c.dono && <p className="text-[11px]" style={{ color: "var(--muted)" }}>Usuário: {c.dono}</p>}
                      {chip && !p.chipAtivo && <span className="max-lg:hidden inline-block mt-0.5 rounded-full px-2 text-[10.5px] font-bold" style={{ background: chip.fundo, color: chip.cor }} data-testid="etiqueta-chip">● {chip.rotulo.split(" — ")[0]}</span>}
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0 max-lg:justify-between">
                      <span className="text-[11px] max-lg:text-[12px] whitespace-nowrap" style={{ color: "var(--muted)" }} data-testid="data-lista">{dataLista(c.quando)}</span>
                      {/* Celular: bola na cor do chip, na linha da mensagem, com a quantidade de não lidas */}
                      {c.fixada && <span className="inline-flex" style={{ color: "var(--muted)" }} aria-label="Fixada" data-testid="marca-fixada"><Ic d={D_FIXAR} tam={14} cheio /></span>}
                      {c.naoLidas > 0 && <span className="chip !text-[11px] !py-0 !px-1.5 max-lg:!rounded-full max-lg:!min-w-[20px] max-lg:!h-5 max-lg:!px-1 max-lg:inline-flex max-lg:items-center max-lg:justify-center max-lg:!text-[12px] max-lg:!bg-[color:var(--bola,var(--primary))]"
                        style={{ background: "var(--primary)", color: "#fff", ...(chip ? ({ "--bola": chip.cor } as React.CSSProperties) : {}) }} data-testid="nao-lidas">{c.naoLidas}</span>}
                    </div>
                  </button>
                </li>
                );
              })}
            </ul>
          )}
        </aside>

        {/* Conversa aberta */}
        {a ? (
          <div className="flex flex-col min-h-0 cm-conversa" data-testid="conversa">
            <div className="px-3 py-2 flex flex-wrap items-center gap-2 cm-cab" style={{ borderBottom: "1px solid var(--border)" }}>
              <button type="button" className="btn-ghost !py-1 !px-2 lg:hidden !border-0 !bg-transparent text-[21px]" onClick={() => ir({ lead: "" })} aria-label="Voltar"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7" /></svg></button>
              <button type="button" className="shrink-0 !p-0 !border-0 !bg-transparent !shadow-none max-lg:cursor-pointer lg:pointer-events-none lg:cursor-default" aria-label="Ações do contato" data-testid="foto-cabecalho"
                onClick={() => setCartao({ id: a.id, nome: a.nome, telefone: a.telefone, temFoto: a.temFoto, completo: a.podeResponder })}>
                <FotoLead leadId={a.id} temFoto={a.temFoto} nome={a.nome} tamanho={celular ? 46 : 40} cor={p.chips?.find((x) => x.id === a.chip)?.cor} />
              </button>
              <div className="min-w-0 flex-1 lg:min-w-[150px] max-lg:cursor-pointer" data-testid="nome-cabecalho"
                onClick={() => { if (celular) setCartao({ id: a.id, nome: a.nome, telefone: a.telefone, temFoto: a.temFoto, completo: a.podeResponder }); }}>
                <b className="text-[15px] max-lg:text-[16px] lg:block lg:truncate">{a.nome || a.telefone}</b>
                {/* Celular: linha colorida "● pelo WhatsApp 2 · número" (ou só o telefone, com um WhatsApp só) */}
                {(() => {
                  const chip = p.chips?.find((x) => x.id === a.chip);
                  return <p className="lg:hidden text-[12.5px] font-semibold truncate" style={{ color: chip?.cor ?? "var(--muted)" }} data-testid="sub-celular">{chip ? `● pelo ${chip.rotulo.split(" — ")[0]}${chip.numero ? ` · ${chip.numero}` : ""}` : a.telefone}</p>;
                })()}
                {/* Computador: só o telefone (o número da conversa fica só para leitor de tela; o motivo e o código saem daqui) */}
                <p className="max-lg:hidden text-[11px] leading-tight whitespace-nowrap truncate" style={{ color: "var(--muted)" }}>
                  {a.telefone}{!a.podeResponder && ` • Usuário: ${a.dono}`}
                  {a.numero && <span className="sr-only" data-testid="numero-conversa"> • pelo {a.numero}</span>}
                </p>
              </div>
              {/* Celular: abre o discador do aparelho para ligar normalmente ao lead (não é chamada pelo WhatsApp) */}
              <a href={`tel:+${a.telefone.replace(/\D/g, "")}`} className="lg:hidden p-2 leading-none" style={{ color: "var(--text)" }} aria-label="Ligar para o contato" data-testid="ligar-contato">
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" /></svg>
              </a>
              <button type="button" className="lg:hidden !px-2.5 text-[21px] font-bold leading-none" onClick={() => setMenuConversa((v) => !v)} aria-label="Mais opções da conversa" data-testid="menu-conversa">⋮</button>
              {/* Temperatura, status e "Assumir conversa": no celular ficam no menu ⋮ */}
              <div className={`${menuConversa ? "flex" : "hidden"} lg:flex lg:flex-nowrap lg:basis-auto lg:ml-auto flex-wrap items-center gap-2 basis-full`} data-testid="opcoes-conversa">
              {a.podeResponder ? (
                <>
                  <select className="input !py-1 !w-auto lg:!w-[112px] !text-[13px]" value={a.temperatura ?? ""} disabled={pendente} aria-label="Temperatura"
                    onChange={(e) => rodar(() => mudarTemperatura(a.id, e.target.value))}>
                    <option value="">Sem temperatura</option>
                    {Object.entries(TEMP).map(([k, v]) => <option key={k} value={k}>{v.rotulo}</option>)}
                  </select>
                  <select className="input !py-1 !w-auto lg:!w-[128px] !text-[13px]" value={a.status} disabled={pendente} aria-label="Status do lead"
                    onChange={(e) => rodar(() => mudarStatusConversa(a.id, e.target.value))}>
                    {LISTA_STATUS.map((s) => <option key={s} value={s}>{STATUS_LEAD[s].rotulo}</option>)}
                  </select>
                  {a.iaPausada ? (
                    <button type="button" className="btn-primary !py-1 !text-[13px]" disabled={pendente} onClick={() => rodar(() => devolverParaIA(a.id))}>Devolver para a IA</button>
                  ) : (
                    <button type="button" className="btn-ghost !py-1 !text-[13px] whitespace-nowrap" disabled={pendente} onClick={() => rodar(() => assumirConversa(a.id))}>Assumir conversa</button>
                  )}
                  {/* Compartilhar com o Admin da Empresa por 5, 10 ou 30 min (decisão #371); o tempo começa quando ele vê */}
                  {a.podeCompartilhar && (a.compartilhamento ? (
                    <span className="inline-flex items-center gap-1.5 text-[12px] font-bold whitespace-nowrap" data-testid="compartilhado-status" style={{ color: "#8a5a00" }}>
                      {a.compartilhamento.expiraEm ? <>Admin vê • restam <RestaCompartilhado ate={a.compartilhamento.expiraEm} /></> : <>Aguardando o Admin ({a.compartilhamento.minutos} min)</>}
                      <button type="button" className="btn-ghost !py-0.5 !px-2 !text-[12px]" disabled={pendente} onClick={() => rodar(() => pararCompartilhamento(a.id))}>Parar</button>
                    </span>
                  ) : (
                    <select className="input !py-1 !w-auto lg:!w-[210px] !text-[13px]" value="" disabled={pendente} aria-label="Compartilhar com o Admin" data-testid="compartilhar"
                      onChange={(e) => { const m = Number(e.target.value); if (m) rodar(() => compartilharConversa(a.id, m)); }}>
                      <option value="">Compartilhar com o Admin</option>
                      {[5, 10, 30].map((m) => <option key={m} value={m}>{m} minutos</option>)}
                    </select>
                  ))}
                </>
              ) : (
                <>
                  <Chip t={a.temperatura} />
                  <span className="chip !text-[11px]" style={{ background: STATUS_LEAD[a.status].fundo, color: STATUS_LEAD[a.status].cor }}>{STATUS_LEAD[a.status].rotulo}</span>
                </>
              )}
              </div>
            </div>
            {(() => {
              const chip = p.chips?.find((x) => x.id === a.chip);
              return chip ? <p className="hidden lg:block px-3 py-1.5 text-[12px] font-bold" style={{ background: chip.fundo, color: chip.cor }} data-testid="faixa-chip">● Conversando pelo {chip.rotulo.split(" — ")[0]}{chip.numero ? ` (${chip.numero})` : ""}</p> : null;
            })()}
            {a.produtoAtendimento && (
              <p className="px-3 py-1.5 text-[12px] font-bold truncate" style={{ background: "#eaf1ff", color: "#1d4ed8" }} data-testid="produto-atendimento" title={`Produto em atendimento: ${a.produtoAtendimento}`}>
                Produto em atendimento: {a.produtoAtendimento}
              </p>
            )}
            {a.iaPausada && (
              <p className="px-3 py-1.5 text-[13px] font-bold" style={{ background: "#fff7e0", color: "#8a5a00" }} data-testid="aviso-pausa">
                IA pausada nesta conversa{a.iaPausaMotivo ? `: ${a.iaPausaMotivo}` : "."}
              </p>
            )}
            {p.temIA && !p.iaLigada && a.podeResponder && (
              <p className="px-3 py-1.5 text-[13px]" style={{ background: "var(--surface-3)" }}>A IA está desligada para todos os seus leads (opção “IA responde sozinha”).</p>
            )}

            {celular ? (
              <div className="relative flex-1 min-h-0 flex flex-col">
                <div className="flex-1 overflow-y-auto px-2.5 py-2 cm-msgs" data-testid="area-mensagens"
                  onScroll={(e) => { const el = e.currentTarget; setLonge(el.scrollHeight - el.scrollTop - el.clientHeight > 120); }}>
                  {p.mensagens.map((m, i) => {
                    const ant = p.mensagens[i - 1];
                    const doLead = m.autor === "LEAD";
                    const novoDia = !ant || new Date(ant.criadoEm).toDateString() !== new Date(m.criadoEm).toDateString();
                    // Só o primeiro balão de uma sequência do mesmo lado leva a pontinha (como no WhatsApp)
                    const primeiro = novoDia || (ant.autor === "LEAD") !== doLead;
                    const h = new Date(m.criadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
                    const marca = <span className="cm-hora">{h}{!doLead && <> <Checks n={m.entrega} /></>}</span>;
                    return (
                      <div key={m.id}>
                        {novoDia && <div className="flex justify-center my-2"><span className="cm-selo" data-testid="selo-dia">{rotuloDia(m.criadoEm)}</span></div>}
                        {trocasEntre(a.trocas, ant?.criadoEm, m.criadoEm).map((t) => <MarcaTroca key={t.id} t={t} />)}
                        <div className={`flex ${doLead ? "justify-start" : "justify-end"} ${primeiro ? "mt-2" : m.tipo === "audio" && m.voz ? "mt-[5px]" : "mt-0.5"}`}>
                          <div className={`cm-bal ${doLead ? "cm-lead cm-bal-l" : "cm-eu cm-bal-e"} ${primeiro ? "cm-ponta" : ""} ${m.tipo === "imagem" && m.arquivoId ? "cm-bal-img" : ""} ${m.tipo === "audio" && m.voz && m.arquivoId ? "cm-bal-aud" : ""}`} data-autor={m.autor} data-testid="balao">
                            {(m.autor === "IA" || m.autor === "CAMPANHA") && <p className="text-[11px] font-bold mb-0.5" style={{ color: "var(--primary-dark)" }}>{AUTOR[m.autor]}</p>}
                            {m.tipo === "audio" && (
                              <BalaoAudio id={m.id} arquivoId={m.arquivoId} voz={m.voz} seg={m.audioSeg} ouvido={m.ouvido} minha={!doLead}
                                rotuloFoto={m.autor === "IA" ? "IA" : "V"} foto={doLead ? <FotoLead leadId={a.id} temFoto={a.temFoto} nome={a.nome} tamanho={44} /> : undefined}
                                rodape={<span className="cm-hora" style={{ float: "none", margin: 0 }}>{h}{!doLead && <> <Checks n={m.entrega} /></>}</span>}
                                aoOuvir={() => { void marcarAudioOuvido(m.id); }} />
                            )}
                            {m.tipo === "imagem" && m.arquivoId && (
                              <a href={`/api/arquivos/${m.arquivoId}`} className="block relative" data-testid="abrir-imagem"
                                onClick={(e) => { e.preventDefault(); setVisor({ src: `/api/arquivos/${m.arquivoId}`, nome: m.arquivoNome || "Imagem", tipo: "imagem" }); }}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={`/api/arquivos/${m.arquivoId}`} alt={m.arquivoNome || "Imagem"} loading="lazy" className="rounded-md w-full max-h-[320px] object-cover" data-testid="imagem-inline" />
                                {!m.texto && <span className="cm-hora-foto">{h}{!doLead && <> <Checks n={m.entrega} /></>}</span>}
                              </a>
                            )}
                            {m.tipo !== "texto" && m.tipo !== "audio" && !(m.tipo === "imagem" && m.arquivoId) && (
                              <p className="text-[13px] font-bold">
                                {m.arquivoId ? <a href={`/api/arquivos/${m.arquivoId}`} className="underline" data-testid="abrir-anexo"
                                  onClick={(e) => { e.preventDefault(); setVisor({ src: `/api/arquivos/${m.arquivoId}`, nome: m.arquivoNome || "Arquivo", tipo: m.tipo === "video" ? "video" : "documento" }); }}>{TIPO[m.tipo] ?? "Arquivo"}: {m.arquivoNome}</a> : TIPO[m.tipo] ?? "Mensagem"}
                              </p>
                            )}
                            {m.texto ? <p className="whitespace-pre-wrap [overflow-wrap:anywhere] text-[15px] leading-snug">{m.texto}{marca}</p>
                              : !(m.tipo === "imagem" && m.arquivoId) && m.tipo !== "audio" && <p className="text-right leading-none">{marca}</p>}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {trocasEntre(a.trocas, p.mensagens.at(-1)?.criadoEm, undefined).map((t) => <MarcaTroca key={t.id} t={t} />)}
                  <div ref={fim} />
                </div>
                {visor && <VisorImagem src={visor.src} nome={visor.nome} tipo={visor.tipo} aoFechar={() => setVisor(null)} />}
                {longe && (
                  <button type="button" className="absolute right-3 bottom-2 !rounded-full !w-10 !h-10 !p-0 flex items-center justify-center shadow-md" style={{ background: "#fff", color: "#54656f", border: "1px solid rgba(0,0,0,.08)" }}
                    aria-label="Ir para a última mensagem" data-testid="ir-ao-fim"
                    onClick={() => { const el = fim.current?.parentElement; if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" }); }}>
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 6l6 6 6-6M6 12l6 6 6-6" /></svg>
                  </button>
                )}
              </div>
            ) : (
            <div className="flex-1 overflow-y-auto p-3 space-y-2 cm-papel max-lg:cm-msgs" style={{ background: "var(--surface-2, rgba(0,0,0,.03))" }}>
              {p.mensagens.map((m, i) => {
                const doLead = m.autor === "LEAD";
                const ant = p.mensagens[i - 1];
                const novoDia = !ant || new Date(ant.criadoEm).toDateString() !== new Date(m.criadoEm).toDateString();
                return (
                  <Fragment key={m.id}>
                  {novoDia && <div className="flex justify-center"><span className="rounded-lg px-3 py-1 text-[12px] font-bold" style={{ border: "1px solid var(--border)" }} data-testid="selo-dia-pc">{rotuloDia(m.criadoEm)}</span></div>}
                  {trocasEntre(a.trocas, ant?.criadoEm, m.criadoEm).map((t) => <MarcaTroca key={t.id} t={t} />)}
                  <div className={`flex ${doLead ? "justify-start" : "justify-end"}`}>
                    <div className={`max-w-[78%] rounded-xl max-lg:rounded-lg px-3 max-lg:px-2.5 py-2 max-lg:py-1.5 text-[14px] shadow-sm ${doLead ? "bolha-recebida cm-lead" : "cm-eu"}`} data-autor={m.autor}
                      style={doLead ? undefined : { background: m.autor === "IA" ? "#e7f8ef" : "#dcf8c6", color: "#13221a" }}>
                      {!doLead && <p className="text-[11px] font-bold mb-0.5" style={{ color: "var(--primary-dark)" }}>{AUTOR[m.autor]}</p>}
                      {m.tipo === "audio" && (
                        <BalaoAudio id={m.id} arquivoId={m.arquivoId} voz={m.voz} seg={m.audioSeg} ouvido={m.ouvido} minha={!doLead}
                          rotuloFoto={m.autor === "IA" ? "IA" : "V"} foto={doLead ? <FotoLead leadId={a.id} temFoto={a.temFoto} nome={a.nome} tamanho={44} /> : undefined}
                          aoOuvir={() => { void marcarAudioOuvido(m.id); }} />
                      )}
                      {m.tipo !== "texto" && m.tipo !== "audio" && (
                        <p className="text-[13px] font-bold">
                          {m.arquivoId ? <a href={`/api/arquivos/${m.arquivoId}`} target="_blank" rel="noreferrer" className="underline">{TIPO[m.tipo] ?? "Arquivo"}: {m.arquivoNome}</a> : TIPO[m.tipo] ?? "Mensagem"}
                        </p>
                      )}
                      {m.texto && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.texto}</p>}
                      <p className="text-[11px] text-right mt-0.5" style={{ color: "#5b6b62" }}>
                        <span className="max-lg:hidden">{new Date(m.criadoEm).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
                        <span className="lg:hidden">{hora(m.criadoEm)}</span>
                        {!doLead && <Marcas n={m.entrega} />}
                      </p>
                    </div>
                  </div>
                  </Fragment>
                );
              })}
              {trocasEntre(a.trocas, p.mensagens.at(-1)?.criadoEm, undefined).map((t) => <MarcaTroca key={t.id} t={t} />)}
              <div ref={fim} />
            </div>
            )}

            {a.podeResponder && celular ? (
              <>
                <form ref={caixa} className="relative px-2 pt-1 pb-2 flex flex-wrap items-end gap-2 min-w-0 cm-entrada" onSubmit={enviarForm}>
                  <div className="flex-1 min-w-0 flex items-center min-h-[48px] rounded-full px-1 cm-campo cm-pilula" style={{ boxShadow: "0 1px 1px rgba(11,20,26,.12)" }}>
                    <button type="button" className="!bg-transparent !border-0 !shadow-none !p-2.5 leading-none" style={{ color: "#54656f" }} aria-label={emojis ? "Abrir o teclado" : "Emojis"} data-testid="abrir-emojis"
                      onClick={() => { setEmojis((v) => !v); if (emojis) requestAnimationFrame(() => campoTexto.current?.focus()); }}>{emojis ? <IcTeclado /> : <IcEmoji />}</button>
                    <textarea ref={campoTexto} className="flex-1 min-w-0 !bg-transparent !border-0 !shadow-none outline-none !py-2.5 !px-1 !text-[16px] max-h-[120px] resize-none" rows={1} placeholder="Mensagem" inputMode={emojis ? "none" : undefined}
                      value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={4000} aria-label="Mensagem" id="conv-texto" />
                    <button type="button" className="!bg-transparent !border-0 !shadow-none !p-2 leading-none" style={{ color: "#54656f" }} aria-label="Anexar arquivo" data-testid="abrir-anexos" onClick={() => { setEmojis(false); setFolha(true); }}><IcClipe /></button>
                    {!texto.trim() && (
                      <button type="button" className="!bg-transparent !border-0 !shadow-none p-2 leading-none" style={{ color: "#54656f" }} aria-label="Câmera" data-testid="abrir-camera" onClick={() => { setEmojis(false); setCameraEscolha(true); }}><IcCamera /></button>
                    )}
                    {cameraEscolha && <EscolhaCamera aoFechar={() => setCameraEscolha(false)}
                      aoEscolher={async (f) => { setCameraEscolha(false); if (f.type.startsWith("video/")) setAnexo({ arquivo: f, nome: f.name, tipo: "video" }); else { const c = await comprimirFoto(f); setAnexo({ arquivo: c, nome: c.name, tipo: "imagem" }); } }} />}
                  </div>
                  {/* Sem texto nem arquivo escolhido, o botão verde é o microfone (igual ao WhatsApp) */}
                  {!texto.trim() && !arquivoId && !temArquivoLocal && (
                    <GravadorAudio desativado={pendente} aoErro={(mensagem) => setErroAudio(mensagem)}
                      aoEnviar={(blob, segundos) => {
                        setErroAudio("");
                        const fd = new FormData();
                        fd.set("texto", "");
                        fd.set("gravacao", new File([blob], "voz", { type: blob.type }));
                        fd.set("gravacaoSeg", String(segundos));
                        fd.set("gravacaoInfo", `${blob.size}|${blob.type}|${segundos}`);
                        rodar(() => enviarMensagem(a.id, fd), () => undefined);
                      }} />
                  )}
                  {(texto.trim() || arquivoId || temArquivoLocal) && (
                    <button className="btn-primary !rounded-full !w-12 !h-12 !p-0 !min-w-0 flex items-center justify-center" style={{ background: "#00a884" }} disabled={pendente} aria-label="Enviar" data-testid="enviar-movel"><IcEnviar /></button>
                  )}
                  {erroAudio && <p className="basis-full text-[13px]" style={{ color: "#b42318" }} data-testid="erro-audio">{erroAudio}</p>}
                </form>
                {emojis && <PainelEmojis aoEscolher={inserirEmoji} aoApagar={apagarEmoji} />}
                {folha && <FolhaAnexos arquivos={p.arquivos}
                  aoEscolher={async (f, tipoEscolhido) => { const tipo = f.type.startsWith("video/") ? "video" : tipoEscolhido; const arq = tipo === "imagem" ? await comprimirFoto(f) : f; setAnexo({ arquivo: arq, nome: f.name, tipo }); }}
                  aoEscolherDosArquivos={(f) => setAnexo({ id: f.id, nome: f.nome, tipo: "documento" })}
                  aoFechar={() => setFolha(false)} />}
                {anexo && <PreviaFoto arquivo={anexo.arquivo ?? null} nome={anexo.nome} tipo={anexo.tipo} enviando={pendente} erro={erroFoto} aoCancelar={() => { setAnexo(null); setErroFoto(""); }}
                  aoEnviar={(legenda) => {
                    setErroFoto("");
                    const fd = new FormData(); fd.set("texto", legenda);
                    if (anexo.arquivo) fd.set("arquivo", anexo.arquivo); else if (anexo.id) fd.set("arquivoId", anexo.id);
                    // Se falhar, o motivo aparece dentro da tela do anexo (e ela continua aberta para tentar de novo)
                    iniciar(async () => {
                      try {
                        const r = await enviarMensagem(a.id, fd);
                        if (r.ok) { setAnexo(null); toast(r.mensagem, "ok"); } else setErroFoto(r.mensagem || "Não foi possível enviar.");
                      } catch { setErroFoto("Não foi possível enviar agora. Confira a internet e tente de novo."); }
                      router.refresh();
                    });
                  }} />}
              </>
            ) : a.podeResponder ? (
              <>
              {emojis && <div className="mx-3 lg:mr-[76px]" data-testid="emojis-pc"><PainelEmojis aoEscolher={inserirEmoji} aoApagar={apagarEmoji} /></div>}
              <form
                ref={caixa}
                className="relative mx-3 mb-3 mt-2 lg:mr-[76px] rounded-[22px] px-4 pt-2.5 pb-1.5 flex flex-col min-w-0 cm-entrada"
                style={{ border: "1px solid var(--border)" }}
                onSubmit={enviarForm}
                data-testid="caixa-pc"
              >
                <textarea ref={campoTexto} className="w-full min-w-0 !bg-transparent !border-0 !shadow-none outline-none !p-1 !text-[15px] min-h-[28px] max-h-[140px] resize-none" rows={1}
                  placeholder="Digite uma mensagem (ao enviar, a conversa fica assumida por você)"
                  value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={4000} aria-label="Mensagem" id="conv-texto"
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
                {/* Arquivo dos Arquivos ou do computador: aparece ao clicar no clipe */}
                <div className={`${anexos ? "flex" : "hidden"} flex-wrap items-center gap-2 py-1.5`} data-testid="anexos-pc">
                  <select className="input !py-1.5 !w-auto !text-[13px] max-w-[220px] min-w-0" value={arquivoId} onChange={(e) => setArquivoId(e.target.value)} aria-label="Arquivo dos Arquivos">
                    <option value="">Sem arquivo</option>
                    {p.arquivos.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
                  </select>
                  <input ref={arquivoRef} type="file" className="input !py-1 !w-[210px] max-w-full !text-[12px]" aria-label="Arquivo do computador" id="conv-arquivo" onChange={(e) => setTemArquivoLocal(!!e.target.files?.length)}
                    accept="image/jpeg,image/png,application/pdf,video/mp4,audio/mpeg,audio/ogg,audio/mp4,audio/x-m4a" />
                </div>
                <div className="flex items-center gap-1 min-w-0">
                  <button type="button" className="!bg-transparent !border-0 !shadow-none !p-2 leading-none rounded-full" aria-label="Anexar arquivo" aria-expanded={anexos} data-testid="abrir-anexos-pc" onClick={() => setAnexos((v) => !v)}><IcClipe /></button>
                  <button type="button" className="!bg-transparent !border-0 !shadow-none !p-2 leading-none rounded-full" aria-label="Emojis" aria-expanded={emojis} data-testid="abrir-emojis-pc" onClick={() => { setEmojis((v) => !v); requestAnimationFrame(() => campoTexto.current?.focus()); }}><IcEmoji /></button>
                  <div className="ml-auto flex items-center">
                    {/* Sem texto nem arquivo escolhido, o botão é o microfone (igual ao WhatsApp) */}
                    {!texto.trim() && !arquivoId && !temArquivoLocal ? (
                      <GravadorAudio desativado={pendente} aoErro={(mensagem) => setErroAudio(mensagem)}
                        aoEnviar={(blob, segundos) => {
                          setErroAudio("");
                          const fd = new FormData();
                          fd.set("texto", "");
                          fd.set("gravacao", new File([blob], "voz", { type: blob.type }));
                          fd.set("gravacaoSeg", String(segundos));
                          fd.set("gravacaoInfo", `${blob.size}|${blob.type}|${segundos}`); // diagnóstico: o que o navegador gravou (v1.130.4)
                          rodar(() => enviarMensagem(a.id, fd), () => undefined);
                        }} />
                    ) : (
                      <button className="!rounded-full !w-11 !h-11 !p-0 !min-w-0 flex items-center justify-center" style={{ background: "#fff", color: "#0b1b3a", border: "1px solid var(--border)" }} disabled={pendente} aria-label="Enviar" title={pendente ? "Enviando…" : "Enviar"} data-testid="enviar-pc"><IcEnviar /></button>
                    )}
                  </div>
                </div>
                {erroAudio && <p className="text-[13px] pb-1" style={{ color: "#b42318" }} data-testid="erro-audio">{erroAudio}</p>}
              </form>
              </>
            ) : (
              <p className="p-3 text-[13px]" style={{ borderTop: "1px solid var(--border)", color: "var(--muted)" }}>Somente leitura: só o usuário dono do lead responde.</p>
            )}
          </div>
        ) : (
          <div className="hidden lg:flex items-center justify-center p-6 text-[14px]" style={{ color: "var(--muted)" }}>Escolha uma conversa.</div>
        )}
      </div>
    </div>
  );
}
