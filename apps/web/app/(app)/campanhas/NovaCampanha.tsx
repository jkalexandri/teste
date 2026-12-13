"use client";

// Aba "Nova" de Campanhas (prompt seções 8 e 9; decisões #57, #64–#68).
// Passos: Mensagem → Leads → Antibloqueio → Prévia|envio. Salvar rascunho nas 3 primeiras;
// Agendar e Iniciar (nessa ordem) só na Prévia|envio. Depois de iniciar/agendar, vai para a aba Em andamento (decisão #128).
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useFecharFora } from "@/components/app/useFecharFora";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useToast } from "@/components/app/Toast";
import { Check, FolderOpen, Play, ShieldCheck, Sparkles, TriangleAlert, X } from "@/components/icons";
import { MODOS, TEXTO_DESCADASTRO_PADRAO, ANEXOS, limiteAquecimento, montarMensagem, saudacao, temLink, type Modo } from "@filapro/db/src/envio";
import { LISTA_STATUS, STATUS_LEAD } from "@/lib/leads-status";
import { CamadasProtecao, ResumoProtecao } from "./CamadasProtecao";
import VersoesCampanha from "./VersoesCampanha";
import PreviaReal from "./PreviaReal";
import MidiasCampanha from "./MidiasCampanha";
import RiscoCampanha, { COR_RISCO } from "./RiscoCampanha";
import { calcularRisco } from "@filapro/db/src/risco";
import { candidatosMidia, ehImagemRodizio, usaMarcadorLink } from "@filapro/db/src/midia";
import { paineisDasCamadas } from "./PaineisCamadas";
import { formatoWhatsapp } from "./formato-whatsapp";
import { MAX_GERACOES, MAX_VERSOES, candidatos, podeQuebrar, type Versao } from "@filapro/db/src/versoes";
import FormJanela from "@/components/envio/FormJanela";
import { autoSalvarRascunho, buscarLeads, excluirRascunho, gerarMensagensIA, iniciarCampanha, previaLeads, salvarRascunho } from "./actions";

/** Relatório da lista (Camada 10, decisão #238) */
type RelatorioLista = { selecionados: number; emOutraCampanha: number; incluidosEmOutra: number; duplicados: number; pediramSair: number; pediramSairAntigos: number; semConfirmacaoWhatsapp: number };
type ArquivoInfo = { id: string; nome: string; tipo: string; tamanho: number };
export type Rascunho = {
  id: string; assunto: string; referencia: string; mensagem: string; versoes: Versao[]; variarVersoes: boolean; variarEstrutura: boolean; midiasExtras: ArquivoInfo[]; variarMidia: boolean; links: string[]; pausaAlmoco: boolean; produtoId: string | null; produtoDefinido: boolean; modo: Modo; bloqueio24h: boolean;
  descadastro: boolean; textoDescadastro: string; incluirDataHora: boolean; eliminarDuplicados: boolean; randomizar: boolean;
  selecaoTodos: boolean; selecaoStatus: string[]; leadsEscolhidos: string[]; pacotesEscolhidos: string[]; /** Inclui quem já está em outra campanha ativa (decisão #357) */ incluirEmOutraCampanha: boolean; manterQuemSaiu: string[]; arquivoId: string | null; arquivo: ArquivoInfo | null;
  /** Números que enviam (rodízio — decisão #79). Vazio = todos os números do usuário */
  sessoes: string[];
  /** Salvamento automático (decisão #219): passo em que parou e a hora da última gravação */
  passo?: number; atualizadoEm?: string;
  /** Gerações da IA usadas nesta campanha (só o servidor altera — decisão #232) */
  geracoesIA?: number;
};
/** Número de WhatsApp do usuário (etapa 10c) */
export type NumeroInfo = {
  id: string; rotulo: string; conectado: boolean;
  /** Escolha dos números (decisão #227) */
  numero?: string | null; dias?: number | null; usadosHoje?: number; restanteMs?: number;
};
/** Máximo de números por campanha (antibloqueio — decisão #227) */
/** Sem limite próprio da campanha: ela usa os WhatsApp conectados e livres que o usuário tiver (até o teto de 10 da plataforma) */
export const MAX_NUMEROS_CAMPANHA = 10;

/** `pediramSair` e `emOutra`: quantos leads ativos do pacote pediram para sair e quantos já estão na fila de outra campanha (decisão #357) */
export type PacoteCampanha = { id: string; nome: string; ativos: number; pediramSair: number; emOutra: number };
const VAZIO: Omit<Rascunho, "id" | "arquivo"> = {
  assunto: "", referencia: "", mensagem: "", versoes: [], variarVersoes: true, variarEstrutura: true, midiasExtras: [], variarMidia: true, links: [], pausaAlmoco: false, produtoId: null, produtoDefinido: false, modo: "CONSERVADOR", bloqueio24h: true,
  descadastro: true, textoDescadastro: "", incluirDataHora: false, eliminarDuplicados: true, randomizar: true,
  selecaoTodos: true, selecaoStatus: [], leadsEscolhidos: [], pacotesEscolhidos: [], incluirEmOutraCampanha: false, manterQuemSaiu: [], arquivoId: null, sessoes: [],
};
/** Valor da opção "Sem vínculo" da lista de produtos (decisão #246) */
const NENHUM_PRODUTO = "__sem_vinculo";
const PASSOS = ["Mensagem", "Leads", "Antibloqueio", "Prévia|envio"];
// Celular (decisão #402): cada passo começa com uma pergunta e uma frase curta
const TITULOS_CEL = [
  { t: "O que você vai enviar?", s: "Escreva a mensagem. A IA pode ajudar." },
  { t: "Quem vai receber?", s: "Marque os pacotes de leads." },
  { t: "Como enviar com segurança?", s: "Escolha o número e o ritmo." },
  { t: "Tudo certo?", s: "Confira como a mensagem vai chegar." },
];
const mb = (b: number) => `${(b / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;

export type JanelaInfo = { texto: string; inicio: string; fim: string; faixa: string; podeAlterar: boolean };

export default function NovaCampanha({ rascunho, produtos = [], whatsappConectado, totalLeadsAtivos, arquivos, janela, restantesTeste, numeros = [], meuId, pacotes = [], aoCriar, iaLigada = true, amostraLeads = [] }: {
  rascunho: Rascunho | null; /** Produtos da conta (decisão #246) */ produtos?: { id: string; nome: string }[]; whatsappConectado: boolean; totalLeadsAtivos: number; arquivos: ArquivoInfo[]; janela: JanelaInfo; restantesTeste: number | null;
  numeros?: NumeroInfo[];
  /** Pacotes de leads do usuário (Módulo 5, #355) */
  pacotes?: PacoteCampanha[];
  /** Primeiros nomes de até 2 leads do usuário, para a Prévia real do Antibloqueio (decisão #234) */
  amostraLeads?: string[];
  /** Id do usuário dono da campanha (os leads adicionados pelo painel ficam no espaço dele) */
  meuId: string;
  /** Avisa a tela-mãe do id do rascunho que o salvamento automático acabou de criar (decisão #220) */
  aoCriar?: (id: string) => void;
  /** A IA de campanhas está ligada pela plataforma? (decisão #149) */
  iaLigada?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const [passo, setPasso] = useState(Math.min(3, Math.max(0, rascunho?.passo ?? 0))); // volta ao passo em que parou (decisão #219)
  const [id, setIdEstado] = useState<string | null>(rascunho?.id ?? null);
  const idRef = useRef<string | null>(rascunho?.id ?? null); // espelho imediato do id: o salvamento automático nunca cria 2 rascunhos
  const setId = (v: string | null) => { idRef.current = v; setIdEstado(v); };
  const [d, setD] = useState({ ...VAZIO, ...(rascunho ?? {}) });
  const [arquivo, setArquivo] = useState<ArquivoInfo | null>(rascunho?.arquivo ?? null);
  const [aviso, setAviso] = useState("");
  const set = <K extends keyof typeof d>(k: K, v: (typeof d)[K]) => setD((x) => ({ ...x, [k]: v }));

  // Sem escolha: todos os números do usuário (decisão #79)
  const dados = () => ({ ...d, id, arquivoId: arquivo?.id ?? null, sessoes: d.sessoes.length ? d.sessoes : numeros.map((n) => n.id) });

  // Pausa de 30 min por número (decisão #227): quando termina, o número libera sozinho (sem recarregar)
  const [pausaAte] = useState<Record<string, number>>(() => Object.fromEntries(numeros.map((n) => [n.id, n.restanteMs ? Date.now() + n.restanteMs : 0])));
  const [relogio, setRelogio] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setRelogio(Date.now()), 1000); return () => clearInterval(t); }, []);
  const faltaMs = (id: string) => Math.max(0, (pausaAte[id] ?? 0) - relogio);
  const todosEmPausa = numeros.length > 0 && numeros.every((n) => faltaMs(n.id) > 0);

  // ===== Salvamento automático (decisão #219) =====
  // Salva sozinho, sem clicar: 1,2 s depois de cada alteração, ao trocar de passo, ao esconder a aba e quando a internet volta.
  type EstadoSalvar = "ocioso" | "salvando" | "salvo" | "erro" | "conflito";
  const [salvamento, setSalvamento] = useState<{ estado: EstadoSalvar; em: Date | null; msg: string }>({ estado: rascunho ? "salvo" : "ocioso", em: rascunho?.atualizadoEm ? new Date(rascunho.atualizadoEm) : null, msg: "" });
  const baseEm = useRef<string | null>(rascunho?.atualizadoEm ?? null);
  const salvandoAgora = useRef(false);
  const repetir = useRef(false);
  const routerRef = useRef(router);
  routerRef.current = router;
  const aoCriarRef = useRef(aoCriar);
  aoCriarRef.current = aoCriar;
  const sujo = useRef(false); // há alteração ainda não salva (evita salvar à toa ao recarregar ou esconder a aba)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ultimo = useRef({ d, arquivo, passo, numeros });
  ultimo.current = { d, arquivo, passo, numeros };

  const encerrando = useRef(false); // saindo da campanha (excluir/sair): o salvamento automático para de vez
  const salvarAuto = useCallback(async (forcar = false): Promise<boolean> => {
    if (encerrando.current) return true;
    const u = ultimo.current;
    const semConteudo = !u.d.assunto.trim() && !u.d.referencia.trim() && !u.d.mensagem.trim() && !u.d.versoes.length && !u.d.leadsEscolhidos.length && !u.d.pacotesEscolhidos.length && !u.arquivo;
    if (!idRef.current && semConteudo) return true; // nada para guardar ainda: não cria rascunho vazio
    if (!forcar && !sujo.current) return true; // nada mudou desde a última gravação
    if (salvandoAgora.current) { repetir.current = true; return true; }
    if (typeof navigator !== "undefined" && !navigator.onLine) { setSalvamento((x) => ({ ...x, estado: "erro", msg: "Sem internet. Salvo sozinho quando voltar." })); return false; }
    salvandoAgora.current = true;
    let deuCerto = false;
    sujo.current = false; // se algo mudar durante a gravação, a edição marca de novo
    setSalvamento((x) => ({ ...x, estado: "salvando", msg: "" }));
    try {
      const r = await autoSalvarRascunho({ ...u.d, id: idRef.current, arquivoId: u.arquivo?.id ?? null, sessoes: u.d.sessoes.length ? u.d.sessoes : u.numeros.map((n) => n.id) }, u.passo, baseEm.current, forcar);
      if (r.conflito) { sujo.current = true; setSalvamento((x) => ({ ...x, estado: "conflito", msg: r.mensagem })); }
      else if (!r.ok) { sujo.current = true; setSalvamento((x) => ({ ...x, estado: "erro", msg: r.mensagem })); }
      else {
        baseEm.current = r.atualizadoEm ?? null;
        if (r.id && !idRef.current) { setId(r.id); aoCriarRef.current?.(r.id); routerRef.current.replace(`/campanhas?aba=nova&editar=${r.id}`, { scroll: false }); } // recarregar a página volta para este rascunho
        setSalvamento({ estado: "salvo", em: new Date(), msg: "" });
        deuCerto = true;
      }
    } catch {
      sujo.current = true;
      setSalvamento((x) => ({ ...x, estado: "erro", msg: "Não consegui salvar agora. Tentando de novo…" }));
      setTimeout(() => void salvarAuto(), 5000);
    } finally {
      salvandoAgora.current = false;
      if (repetir.current) { repetir.current = false; void salvarAuto(); }
    }
    return deuCerto;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const primeiraEdicao = useRef(true);
  useEffect(() => {
    if (primeiraEdicao.current) { primeiraEdicao.current = false; return; }
    sujo.current = true;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void salvarAuto(), 1200);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [d, arquivo, salvarAuto]);

  const primeiroPasso = useRef(true);
  useEffect(() => {
    if (primeiroPasso.current) { primeiroPasso.current = false; return; }
    sujo.current = true;
    void salvarAuto(); // trocar de passo salva na hora (e guarda o passo)
  }, [passo, salvarAuto]);

  useEffect(() => {
    const aoEsconder = () => { if (document.visibilityState === "hidden") void salvarAuto(); };
    const aoVoltarNet = () => void salvarAuto();
    const aoCairNet = () => setSalvamento((x) => ({ ...x, estado: "erro", msg: "Sem internet. Salvo sozinho quando voltar." }));
    document.addEventListener("visibilitychange", aoEsconder);
    window.addEventListener("pagehide", aoVoltarNet);
    window.addEventListener("online", aoVoltarNet);
    window.addEventListener("offline", aoCairNet);
    return () => { document.removeEventListener("visibilitychange", aoEsconder); window.removeEventListener("pagehide", aoVoltarNet); window.removeEventListener("online", aoVoltarNet); window.removeEventListener("offline", aoCairNet); };
  }, [salvarAuto]);

  // ===== Cancelar campanha (decisão #128 (c), Passo 4): sair mantendo o rascunho, ou excluir. Cancelar NÃO é Voltar. =====
  const [modalCancelar, setModalCancelar] = useState(false);
  const [saindo, setSaindo] = useState(false);
  const campanhaVazia = () => {
    const u = ultimo.current;
    return !idRef.current && !u.d.assunto.trim() && !u.d.referencia.trim() && !u.d.mensagem.trim() && !u.d.versoes.length && !u.d.leadsEscolhidos.length && !u.d.pacotesEscolhidos.length && !u.arquivo;
  };
  const esperarGravacao = async () => { for (let i = 0; i < 50 && salvandoAgora.current; i++) await new Promise((r) => setTimeout(r, 100)); };
  const [menuMais, setMenuMais] = useState(false); // menu ⋯ do celular (cancelar campanha)
  // Tocar fora do menu ⋯ (ou digitar em outro campo) fecha o menu
  useFecharFora(menuMais, () => setMenuMais(false), (a) => !!a.closest('[data-testid="menu-mais-campanha"], [data-testid="menu-mais-lista"]'));
  function pedirCancelar() {
    if (campanhaVazia()) { toast("Nada foi salvo: a campanha ainda estava vazia.", "ok"); router.push("/campanhas?aba=rascunho"); return; }
    setModalCancelar(true);
  }
  async function sairMantendo() {
    setSaindo(true);
    if (timer.current) clearTimeout(timer.current);
    await esperarGravacao();
    const ok = await salvarAuto(true); // garante que o que está na tela foi guardado antes de sair
    if (!ok) { setSaindo(false); setModalCancelar(false); toast("Não consegui salvar agora. A campanha NÃO foi fechada: veja o aviso no alto e tente de novo.", "erro"); return; }
    encerrando.current = true;
    toast("Rascunho mantido. Você encontra a campanha na aba Rascunho.", "ok");
    router.push("/campanhas?aba=rascunho");
  }
  async function excluirTudo() {
    setSaindo(true);
    if (timer.current) clearTimeout(timer.current);
    encerrando.current = true; // nenhum salvamento automático pode recriar a campanha depois de excluída
    await esperarGravacao();
    if (idRef.current) {
      const r = await excluirRascunho(idRef.current);
      if (!r.ok) { encerrando.current = false; setSaindo(false); setModalCancelar(false); toast(r.mensagem, "erro"); return; }
    }
    toast("Campanha excluída. Os leads e arquivos continuam na sua base.", "ok");
    router.push("/campanhas?aba=rascunho");
  }

  // ===== IA das mensagens (Camada 1 — decisão #232) =====
  // Um só lugar para os dois botões ("Gerar mensagem com IA" na Mensagem e "Gerar 10 versões com IA" na Camada 1): 3 gerações por campanha.
  const [geracoes, setGeracoes] = useState(rascunho?.geracoesIA ?? 0);
  const [gerando, iniciarGeracao] = useTransition();
  const [erroIA, setErroIA] = useState("");
  const [anterior, setAnterior] = useState<{ mensagem: string; versoes: Versao[] } | null>(null); // para o Desfazer (1 nível)
  const gerarIA = (modo: "tudo" | "versoes") => iniciarGeracao(async () => {
    setErroIA("");
    // Se um salvamento automático está em andamento, espera ele terminar (ele pode estar criando o rascunho)
    for (let i = 0; i < 25 && salvandoAgora.current; i++) await new Promise((r) => setTimeout(r, 200));
    const u = ultimo.current;
    // Campanha ainda não salva: a própria ação cria o rascunho (numa chamada só). Enquanto isso o salvamento automático fica parado,
    // para não criar 2 rascunhos.
    const criando = !idRef.current;
    if (criando) { if (timer.current) clearTimeout(timer.current); salvandoAgora.current = true; }
    let r: Awaited<ReturnType<typeof gerarMensagensIA>>;
    try {
      r = await gerarMensagensIA(
        idRef.current, modo, u.d.referencia, u.d.mensagem,
        criando ? { dados: { ...u.d, id: null, arquivoId: u.arquivo?.id ?? null, sessoes: u.d.sessoes.length ? u.d.sessoes : u.numeros.map((n) => n.id) }, passo: u.passo } : null,
      );
    } catch {
      r = { ok: false, mensagem: "Não foi possível gerar agora. Tente de novo." };
    } finally {
      if (criando) { salvandoAgora.current = false; if (repetir.current) { repetir.current = false; sujo.current = true; setTimeout(() => void salvarAuto(), 300); } }
    }
    // O rascunho criado pela ação passa a ser o desta tela (mesmo jeito do salvamento automático)
    if (r.id && !idRef.current) {
      setId(r.id); aoCriarRef.current?.(r.id); baseEm.current = r.atualizadoEm ?? baseEm.current;
      setSalvamento({ estado: "salvo", em: new Date(), msg: "" });
      routerRef.current.replace(`/campanhas?aba=nova&editar=${r.id}`, { scroll: false });
    }
    if (typeof r.geracoes === "number") setGeracoes(r.geracoes);
    if (!r.ok || !r.versoes) { setErroIA(r.mensagem); toast(r.mensagem, "erro"); return; }
    setAnterior({ mensagem: u.d.mensagem, versoes: u.d.versoes }); // guarda o texto anterior para Desfazer
    // Substitui a principal (só no modo "tudo") e as versões da IA; as versões escritas à mão ficam
    setD((x) => {
      const manuais = x.versoes.filter((v) => v.origem === "manual");
      const novas = r.versoes!.slice(0, Math.max(0, MAX_VERSOES - manuais.length));
      return { ...x, ...(modo === "tudo" && r.principal ? { mensagem: r.principal } : {}), versoes: [...novas, ...manuais] };
    });
    toast(modo === "tudo" ? "Mensagem gerada pela IA. Revise e edite se quiser." : "Versões geradas pela IA. Revise e edite se quiser.");
  });
  const ia = {
    gerando, erroIA, geracoes, limite: geracoes >= MAX_GERACOES, gerar: gerarIA,
    desfazer: anterior && !gerando ? () => { setD((x) => ({ ...x, mensagem: anterior.mensagem, versoes: anterior.versoes })); setAnterior(null); toast("Texto anterior restaurado."); } : null,
  };

  // ===== Voltar / Avançar com validação (decisão #128, Passo 5 — decisão #224) =====
  const [erroAvancar, setErroAvancar] = useState<{ passo: number; texto: string } | null>(null);
  // A mensagem vermelha do Avançar some assim que o usuário muda qualquer campo (ele já está corrigindo); o Avançar confere de novo
  useEffect(() => { setErroAvancar(null); }, [d]);
  const [avisosPasso, setAvisosPasso] = useState<string[]>([]);
  const [totalPronto, setTotalPronto] = useState<number | null>(null); // leads prontos (calculado no servidor ao avançar/abrir a Prévia)
  const [relatorio, setRelatorio] = useState<RelatorioLista | null>(null); // Camada 10: relatório do que ficou de fora (decisão #238)
  const calcularTotal = async () => {
    const u = ultimo.current.d;
    const p = await previaLeads({ leadsEscolhidos: u.leadsEscolhidos, pacotesEscolhidos: u.pacotesEscolhidos, incluirEmOutraCampanha: u.incluirEmOutraCampanha, manterQuemSaiu: u.manterQuemSaiu });
    setTotalPronto(p.total);
    setRelatorio(p.relatorio);
    return p.total;
  };
  /** Camada 11 (decisão #240): score de risco com o que a tela já sabe (a mesma regra pura que o servidor confere ao iniciar) */
  const riscoDe = (total: number | null) => {
    const ids = d.sessoes.length ? d.sessoes : numeros.map((n) => n.id);
    return calcularRisco({
      totalLeads: total ?? totalLeadsAtivos,
      textos: candidatos(d.mensagem, d.versoes, d.variarVersoes).length,
      modo: d.modo, descadastro: d.descadastro, usaNome: /\{nome\}/i.test(d.mensagem),
      numeros: numeros.filter((n) => ids.includes(n.id)).map((n) => ({ dias: n.dias ?? null })),
      imagens: candidatosMidia(arquivo, d.midiasExtras, d.variarMidia).filter(ehImagemRodizio).length,
      links: [d.mensagem, ...d.versoes.map((v) => v.texto)].some(usaMarcadorLink) ? d.links.length : 0,
    });
  };
  /** Pendências que BLOQUEIAM o passo `i` (o servidor continua sendo a validação final) */
  const pendenciasDoPasso = (i: number, total: number | null): string[] => {
    const out: string[] = [];
    if (i === 0) {
      if (!d.assunto.trim()) out.push("Informe o assunto da campanha.");
      if (d.mensagem.trim().length < 5) out.push("Escreva a mensagem principal (pelo menos 5 letras).");
      if (!d.produtoDefinido) out.push("Escolha o produto desta campanha (ou “Sem vínculo”).");
    } else if (i === 1) {
      if (d.pacotesEscolhidos.length === 0 && d.leadsEscolhidos.length === 0) out.push("Escolha pelo menos um pacote de leads ou um lead.");
      else if (total === 0) out.push("Nenhum lead pronto para esta campanha. Cadastre leads no menu Leads ou marque “Incluir também os que já estão em outra campanha”.");
    } else if (i === 2) {
      if (numeros.length === 0) out.push("Conecte um número de WhatsApp (menu WhatsApp) para enviar.");
      else if (d.sessoes.length && !d.sessoes.some((sid) => numeros.some((n) => n.id === sid))) out.push("Escolha pelo menos um número para enviar.");
      const r = riscoDe(total);
      if (r.nivel === "ALTO") out.push(`Risco de bloqueio alto (${r.pontos} pontos de 100): reduza os itens da Camada 11 para liberar o envio.`);
      if (!d.links.length && [d.mensagem, ...d.versoes.map((v) => v.texto)].some(usaMarcadorLink)) out.push("A mensagem usa {link}, mas nenhum link foi cadastrado. Adicione na Camada 6.");
    }
    return out;
  };
  /** Avisos que NÃO bloqueiam */
  const avisosDoPasso = (i: number, total: number | null): string[] => {
    const out: string[] = [];
    if (i === 0 && !/\{nome\}/i.test(d.mensagem)) out.push("Sua mensagem não usa {nome}: ela não vai ser personalizada para cada lead.");
    if (i === 1 && restantesTeste != null && total != null && total > restantesTeste) out.push(`O seu plano tem ${restantesTeste} disparos neste período: os leads além disso ficam na fila sem enviar.`);
    if (i === 2 && !whatsappConectado) out.push("Nenhum número conectado: você poderá agendar, mas só poderá iniciar depois de conectar.");
    return out;
  };
  const todasPendencias = () => [0, 1, 2].flatMap((i) => pendenciasDoPasso(i, totalPronto).map((texto) => ({ passo: i, texto })));
  async function avancar() {
    const total = passo === 1 ? await calcularTotal() : totalPronto;
    const pend = pendenciasDoPasso(passo, total);
    if (pend.length) {
      setErroAvancar({ passo, texto: pend[0]! });
      setAvisosPasso([]);
      // leva o foco ao campo que falta
      const alvo = passo === 0 ? (!d.assunto.trim() ? "assunto" : "msg") : null;
      if (alvo) document.getElementById(alvo)?.focus();
      return;
    }
    setErroAvancar(null);
    setAvisosPasso(avisosDoPasso(passo, total));
    setPasso(passo + 1);
  }
  useEffect(() => { if (passo === 3) void calcularTotal(); }, [passo]); // eslint-disable-line react-hooks/exhaustive-deps


  return (
    <div className="nc-cel mt-3 lg:mt-4 flex flex-col gap-3 max-lg:pb-44">
      {!whatsappConectado && (
        <div className="card p-3 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] max-lg:!rounded-full max-lg:!py-2 max-lg:!px-3.5 max-lg:self-start max-lg:min-h-[40px]" style={{ background: "#fff7e0", color: "#8a5a00" }}>
          <TriangleAlert size={15} /> <span className="max-lg:hidden">Seu WhatsApp não está conectado. Você pode montar e agendar, mas para iniciar precisa conectar.</span><span className="lg:hidden">WhatsApp desconectado ·</span>
          <Link href="/whatsapp" className="font-bold underline"><span className="max-lg:hidden">Conectar WhatsApp</span><span className="lg:hidden">Conectar</span></Link>
        </div>
      )}

      {/* Passos — espaço entre os nomes reduzido (prompt seção 8) */}
      {/* Celular: barra de progresso com o nome do passo e o menu ⋯ (cancelar). As abas ficam só no computador. */}
      <div className="lg:hidden grid gap-1.5" data-testid="progresso-passos">
        <div className="flex gap-1.5" aria-hidden>{PASSOS.map((p, i) => <i key={p} className="h-1.5 flex-1 rounded-full" style={{ background: i <= passo ? "var(--primary)" : "rgba(110,130,120,.32)" }} />)}</div>
        <div className="flex items-center justify-between gap-2 relative">
          <b className="text-[13px] whitespace-nowrap shrink-0" style={{ color: "var(--primary-dark)" }}>Passo {passo + 1} de 4</b>
          <span className="flex items-center gap-1">
            <IndicadorSalvamento s={salvamento} tentar={() => void salvarAuto()} />
            <button type="button" className="btn-ghost !px-3 !text-[16px] leading-none" aria-label="Mais opções" aria-expanded={menuMais} data-testid="menu-mais-campanha" onClick={() => setMenuMais((v) => !v)}>⋯</button>
          </span>
          {menuMais && (
            <div className="card absolute right-0 top-full mt-1 z-20 p-1.5 min-w-[190px]" data-testid="menu-mais-lista" style={{ background: "var(--surface-solid, #fff)" }}>
              <button type="button" className="w-full text-left px-3 py-3 rounded-lg text-[13px] font-bold" style={{ color: "#b42318" }} data-testid="cancelar-campanha-menu" onClick={() => { setMenuMais(false); pedirCancelar(); }}>Cancelar campanha</button>
            </div>
          )}
        </div>
      </div>
      <div className="lg:hidden" data-testid="titulo-passo-cel">
        <h1 className="font-display font-extrabold text-[25px] leading-tight">{TITULOS_CEL[passo]!.t}</h1>
        <p className="text-[13px] mt-0.5" style={{ color: "var(--muted)" }}>{TITULOS_CEL[passo]!.s}</p>
      </div>
      <div className="flex items-center justify-between gap-2 flex-wrap max-lg:hidden">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar" role="tablist" aria-label="Passos da nova campanha">
          {PASSOS.map((p, i) => (
            <button
              key={p}
              role="tab"
              aria-selected={passo === i}
              onClick={() => setPasso(i)}
              className="shrink-0 px-2 py-1 rounded-lg text-[12px] font-bold whitespace-nowrap"
              style={passo === i ? { background: "var(--primary-soft)", color: "var(--primary-dark)" } : { color: "var(--muted)" }}
            >
              {p}
            </button>
          ))}
        </div>
        <span className="flex items-center gap-3 max-lg:hidden"><IndicadorSalvamento s={salvamento} tentar={() => void salvarAuto()} /><button type="button" className="btn-ghost !py-1 !px-2.5 !text-[11px]" style={{ color: "#b42318" }} data-testid="cancelar-campanha" onClick={pedirCancelar}>Cancelar campanha</button><span className="text-[11px] font-bold" style={{ color: "var(--muted)" }}>Passo {passo + 1} de 4</span></span>
      </div>

      {salvamento.estado === "conflito" && (
        <div className="card p-3 text-[12px]" style={{ background: "#fff7e0", color: "#8a5a00" }} role="alert" data-testid="conflito-rascunho">
          <b>Esta campanha foi alterada em outra aba ou aparelho.</b> Escolha qual versão vale:
          <div className="flex flex-wrap gap-2 mt-2">
            <button type="button" className="btn-ghost" onClick={() => window.location.reload()}>Carregar a versão salva</button>
            <button type="button" className="btn-ghost" onClick={() => void salvarAuto(true)}>Manter o que estou editando</button>
          </div>
        </div>
      )}

      {passo === 0 && <PassoMensagem produtos={produtos} d={d} set={set} arquivo={arquivo} setArquivo={setArquivo} arquivos={arquivos} iaLigada={iaLigada} ia={ia} erro={erroAvancar && erroAvancar.passo === 0 ? erroAvancar.texto : null} />}
      {passo === 1 && <PassoLeads d={d} set={set} totalLeadsAtivos={totalLeadsAtivos} restantesTeste={restantesTeste} pacotes={pacotes} />}
      {passo === 2 && <PassoAntibloqueio risco={riscoDe(totalPronto)} d={d} set={set} principal={arquivo} arquivos={arquivos} janela={janela} numeros={numeros} faltaMs={faltaMs} ia={ia} iaLigada={iaLigada} totalLeads={totalPronto ?? totalLeadsAtivos} amostraLeads={amostraLeads} />}
      {passo === 3 && (
        <PassoPrevia
          pacotes={pacotes}
          risco={riscoDe(totalPronto)}
          relatorio={relatorio}
          pendencias={todasPendencias()}
          todosEmPausa={todosEmPausa}
          irPara={(i) => { setErroAvancar(null); setPasso(i); }}
          d={d}
          arquivo={arquivo}
          pendente={pendente}
          voltar={() => setPasso(2)}
          numerosTexto={d.sessoes.map((id) => numeros.find((n) => n.id === id)).filter((n): n is NonNullable<typeof n> => !!n).map((n) => n.numero ?? n.rotulo).join(" | ")}
          enviar={(agendar, avisarSempre) =>
            iniciar(async () => {
              // Decisão #128: salva o rascunho antes, para a campanha ter sempre o próprio número
              // (o servidor só inicia/agenda uma campanha que ainda é rascunho — sem disparo duplicado).
              const s = await salvarRascunho(dados());
              if (!s.ok || !s.id) {
                const msg = s.mensagem === "Rascunho não encontrado." ? "Esta campanha já foi iniciada ou agendada. Veja na aba Em andamento." : s.mensagem;
                toast(msg, "erro"); setAviso(msg); return;
              }
              setId(s.id);
              const r = await iniciarCampanha({ ...dados(), id: s.id }, agendar, avisarSempre, true); // a tela só chega aqui com a caixa de autorização marcada (Camada 10)
              toast(r.mensagem, r.ok ? "ok" : "erro");
              setAviso(r.mensagem);
              // Depois de iniciar ou agendar, vai para a aba Em andamento (decisão #128 (a))
              if (r.ok) router.push("/campanhas?aba=em-andamento");
            })
          }
        />
      )}

      {/* Botões juntos, à direita, logo abaixo do cartão do passo */}
      <div className={`flex flex-wrap items-center justify-end gap-2 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-[calc(64px+env(safe-area-inset-bottom))] max-lg:z-[60] max-lg:flex-col-reverse max-lg:items-stretch max-lg:gap-1 max-lg:px-4 max-lg:pt-3 max-lg:pb-[22px] max-lg:bg-[var(--surface-solid)] max-lg:border-t max-lg:border-[var(--border)] ${passo === 3 ? "max-lg:hidden" : ""}`} data-testid="navegacao-passos">
        <button className="btn-ghost max-lg:!border-0 max-lg:!bg-transparent max-lg:!justify-center max-lg:!min-h-[40px] max-lg:!text-[13.5px] max-lg:!text-[var(--muted)]" data-testid="voltar-passo" disabled={passo === 0} onClick={() => { setErroAvancar(null); setPasso((p) => p - 1); }}><span className="max-lg:hidden">← </span>Voltar</button>
        <button type="button" className="btn-ghost max-lg:hidden" data-testid="cancelar-campanha-rodape" onClick={pedirCancelar}>Cancelar campanha</button>
        <button className="btn-primary max-lg:!min-h-[54px] max-lg:!rounded-2xl max-lg:!text-[16px] max-lg:!justify-center" data-testid="avancar-passo" disabled={passo === 3} onClick={() => void avancar()}>Avançar<span className="max-lg:hidden"> →</span></button>
      </div>

      {avisosPasso.length > 0 && passo > 0 && (
        <div className="rounded-xl p-3 text-[12px]" style={{ background: "#fff7e0", color: "#8a5a00" }} role="status" data-testid="avisos-passo">
          {avisosPasso.map((a) => <p key={a}>⚠ {a}</p>)}
        </div>
      )}

      {passo < 3 && (
        <div className="rounded-xl p-3 flex flex-col sm:flex-row sm:items-center gap-3 justify-between max-lg:hidden" style={{ border: "1px solid var(--border)", background: "var(--surface-3)" }}>
          <p className="text-[12px] leading-relaxed" style={{ color: "var(--muted)" }}>
            O rascunho é salvo sozinho enquanto você preenche. Para agendar ou iniciar, avance até a aba Prévia|envio.
          </p>
          <div className="flex flex-wrap gap-2">
          </div>
        </div>
      )}
      {aviso && <p role="status" data-testid="aviso-campanha" className="text-[12px] font-semibold">{aviso}</p>}

      {erroAvancar && erroAvancar.passo === passo && passo > 0 && passo < 3 && (
        <p className="text-[12px] font-bold rounded-lg p-2.5" role="alert" data-testid="erro-avancar" style={{ background: "#fff1f1", color: "#9e1d2f" }}>{erroAvancar.texto}</p>
      )}
      {/* Cancelar campanha (Passo 4): 3 saídas claras; Cancelar não é o mesmo que Voltar */}
      {modalCancelar && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3" style={{ background: "rgba(10,20,15,.55)" }} role="dialog" aria-modal="true" aria-label="Cancelar campanha" data-testid="modal-cancelar">
          <div className="card w-full max-w-[460px] p-4">
            <h3 className="font-display font-bold text-[15px]">Deseja cancelar toda a campanha?</h3>
            <p className="text-[12px] mt-1" style={{ color: "var(--muted)" }}>
              Cancelar encerra a criação desta campanha (não é o mesmo que Voltar, que só volta um passo). Os leads e arquivos que você adicionou continuam na sua base.
            </p>
            <div className="flex flex-col gap-2 mt-3">
              <button type="button" className="btn-primary" disabled={saindo} data-testid="cancelar-manter" onClick={() => void sairMantendo()}>Sair e manter como rascunho</button>
              <button type="button" className="btn-ghost" style={{ color: "#b42318", borderColor: "#f1b8bc" }} disabled={saindo} data-testid="cancelar-excluir" onClick={() => void excluirTudo()}>Excluir campanha</button>
              <button type="button" className="btn-ghost" disabled={saindo} data-testid="cancelar-continuar" onClick={() => setModalCancelar(false)}>Continuar editando</button>
            </div>
            <p className="help mt-2">“Excluir campanha” apaga este rascunho de vez. Não dá para desfazer.</p>
          </div>
        </div>
      )}

    </div>
  );
}

type Dados = typeof VAZIO;
type Setter = <K extends keyof Dados>(k: K, v: Dados[K]) => void;

// ===================== Passo 1: Mensagem =====================
type ControleIA = { gerando: boolean; erroIA: string; geracoes: number; limite: boolean; gerar: (modo: "tudo" | "versoes") => void; desfazer: (() => void) | null };
function PassoMensagem({ produtos, d, set, arquivo, setArquivo, arquivos, iaLigada, ia, erro }: { erro: string | null; produtos: { id: string; nome: string }[]; d: Dados; set: Setter; arquivo: ArquivoInfo | null; setArquivo: (a: ArquivoInfo | null) => void; arquivos: ArquivoInfo[]; iaLigada: boolean; ia: ControleIA }) {
  const toast = useToast();
  const link = temLink([d.mensagem, ...d.versoes.map((v) => v.texto)].join(" "));
  // Confirmação antes de substituir uma mensagem que já existe + Desfazer (Passo 5 — decisão #224)
  // Anexo com barra de progresso (decisão #226) e lista de arquivos que cresce na hora (sem recarregar)
  const [lista, setLista] = useState<ArquivoInfo[]>(arquivos);
  useEffect(() => { setLista((l) => [...l, ...arquivos.filter((a) => !l.some((x) => x.id === a.id))]); }, [arquivos]);
  const [envio, setEnvio] = useState<{ nome: string; pct: number; guardando: boolean } | null>(null);
  function enviarComProgresso(f: File, aoTerminar: () => void) {
    const xhr = new XMLHttpRequest();
    const fd = new FormData(); fd.set("arquivo", f);
    setEnvio({ nome: f.name, pct: 0, guardando: false });
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) setEnvio({ nome: f.name, pct: Math.round((e.loaded / e.total) * 100), guardando: e.loaded >= e.total }); };
    xhr.onload = () => {
      let r: { ok: boolean; mensagem: string; arquivo?: ArquivoInfo };
      try { r = JSON.parse(xhr.responseText); } catch { r = { ok: false, mensagem: "Não foi possível enviar o arquivo." }; }
      setEnvio(null);
      toast(r.mensagem, r.ok ? "ok" : "erro");
      if (r.ok && r.arquivo) { setArquivo(r.arquivo); setLista((l) => [r.arquivo!, ...l.filter((x) => x.id !== r.arquivo!.id)]); }
      aoTerminar();
    };
    xhr.onerror = () => { setEnvio(null); toast("A conexão caiu durante o envio do arquivo. Tente de novo.", "erro"); aoTerminar(); };
    xhr.open("POST", "/api/campanhas/arquivo");
    xhr.send(fd);
  }
  const [confirmando, setConfirmando] = useState(false);
  const referenciaCurta = d.referencia.trim().length < 10;
  const gerarAgora = () => { setConfirmando(false); ia.gerar("tudo"); };
  const qtdVersoes = d.versoes.filter((v) => v.texto.trim()).length;
  // Celular (decisão #402): anexo fica em "Mais opções", fechado por padrão
  const [maisAberto, setMaisAberto] = useState(false);
  return (
    <div className="card p-4 sm:p-6 flex flex-col gap-4 max-lg:!bg-transparent max-lg:!border-0 max-lg:!shadow-none max-lg:!p-0 max-lg:gap-1">
      <div className="pb-3 max-lg:hidden" style={{ borderBottom: "1px solid var(--border)" }}>
        <h2 className="font-display font-bold text-[17px] leading-tight">Mensagem</h2>
        <p className="text-[12px]" style={{ color: "var(--muted)" }}>Texto que cada lead vai receber</p>
      </div>
      <div>
        <label className="label" htmlFor="assunto">Assunto da campanha</label>
        <input id="assunto" className="input" value={d.assunto} onChange={(e) => set("assunto", e.target.value)} placeholder="Ex.: Retomada de conversa — novembro" />
        {erro && <p className="text-[12px] font-bold rounded-lg p-2.5 mt-1.5" role="alert" data-testid="erro-avancar" style={{ background: "#fff1f1", color: "#9e1d2f" }}>{erro}</p>}
      </div>
      {/* Produto da campanha (decisão #246): obrigatório escolher uma opção (um produto ou "Sem vínculo") para seguir */}
      <div data-testid="campo-produto">
        <label className="label" htmlFor="produto-campanha">Produto desta campanha <span style={{ color: "#b42318" }}>*</span></label>
        <select id="produto-campanha" className="input max-sm:!w-full" data-testid="produto-campanha" aria-required="true" style={{ width: "30%", minWidth: 240, maxWidth: "100%", ...(!d.produtoDefinido ? { borderColor: "#e5484d" } : {}) }}
          value={!d.produtoDefinido ? "" : d.produtoId ?? NENHUM_PRODUTO}
          onChange={(e) => {
            const v = e.target.value;
            if (!v) { set("produtoDefinido", false); set("produtoId", null); }
            else { set("produtoDefinido", true); set("produtoId", v === NENHUM_PRODUTO ? null : v); }
          }}>
          <option value="">Escolha uma opção…</option>
          <option value={NENHUM_PRODUTO}>Sem vínculo</option>
          {produtos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
        </select>
        <p className="help mt-0.5 max-lg:hidden">
          A IA usa este produto para atender quem responder a esta campanha. <b>Sem vínculo</b>: a IA descobre o produto pela conversa.
          {produtos.length === 0 && " Você ainda não cadastrou produtos (menu Empresa | IA)."}
        </p>
        {!d.produtoDefinido && <p className="text-[12px] font-bold mt-1" style={{ color: "#b42318" }} data-testid="aviso-produto">Escolha o produto (ou “Sem vínculo”) para avançar.</p>}
      </div>
      <div>
        <label className="label" htmlFor="referencia">Mensagem de Referência</label>
        <textarea id="referencia" className="input min-h-[70px]" value={d.referencia} onChange={(e) => set("referencia", e.target.value)} placeholder="Digite aqui a mensagem de referência que a IA vai usar como base..." />
        <div className="flex flex-wrap items-center gap-2 mt-1">
          <p className="help max-lg:hidden">Texto base para a IA gerar a Mensagem Principal. Use {"{nome}"} para personalizar.</p>
          {/* IA (decisões #77 e #232): a principal + 10 versões numa chamada (conta 1 das 3 gerações da campanha); as versões aparecem na Camada 1 do passo Antibloqueio */}
          <button
            type="button"
            className="btn-ghost !py-1 !px-2 !text-[11px] max-lg:!border-0 max-lg:!bg-transparent max-lg:!px-0 max-lg:!py-2 max-lg:!text-[14px] max-lg:!font-extrabold max-lg:!text-[var(--primary-dark)]"
            data-testid="gerar-ia"
            disabled={ia.gerando || referenciaCurta || !iaLigada || ia.limite}
            onClick={() => (d.mensagem.trim() ? setConfirmando(true) : gerarAgora())}
          >
            <Sparkles size={12} /> {ia.gerando ? "Gerando…" : "Gerar mensagem com IA"}
          </button>
          {ia.desfazer && (
            <button type="button" className="btn-ghost !py-1 !px-2 !text-[11px]" data-testid="desfazer-ia" onClick={ia.desfazer}>↶ Desfazer</button>
          )}
          {!iaLigada && <span className="text-[11px] font-semibold" style={{ color: "#8a5a00" }} data-testid="motivo-ia">A IA de campanhas está desligada pelo administrador. Escreva a mensagem manualmente.</span>}
          {iaLigada && referenciaCurta && <span className="text-[11px] font-semibold" style={{ color: "var(--muted)" }} data-testid="motivo-ia">Escreva a Mensagem de Referência (pelo menos uma frase) para usar a IA.</span>}
          {iaLigada && !referenciaCurta && ia.limite && <span className="text-[11px] font-semibold" style={{ color: "#8a5a00" }} data-testid="motivo-ia">Limite de {MAX_GERACOES} gerações com a IA nesta campanha. Você ainda pode editar as versões à mão na Camada 1 (passo Antibloqueio).</span>}
          {qtdVersoes > 0 && <span className="chip" data-testid="variacoes-geradas" style={{ background: "var(--primary-soft)", color: "var(--primary-dark)" }}>{qtdVersoes} {qtdVersoes === 1 ? "versão pronta" : "versões prontas"} para o envio</span>}
          {ia.erroIA && <span className="text-[11px] font-semibold text-[#b42318]">{ia.erroIA}</span>}
        </div>
        {confirmando && (
          <div className="rounded-lg p-2.5 mt-2 text-[12px]" role="alertdialog" data-testid="confirmar-ia" style={{ background: "#fff7e0", color: "#8a5a00", border: "1px solid #f0d9a0" }}>
            <b>Já existe uma mensagem.</b> Gerar com a IA vai substituí-la e criar novas versões (as versões que você escreveu à mão ficam). Você poderá desfazer.
            <div className="flex gap-2 mt-2">
              <button type="button" className="btn-primary !py-1 !px-3 !text-[12px]" data-testid="confirmar-ia-substituir" onClick={gerarAgora}>Substituir</button>
              <button type="button" className="btn-ghost !py-1 !px-3 !text-[12px]" data-testid="confirmar-ia-manter" onClick={() => setConfirmando(false)}>Manter a minha</button>
            </div>
          </div>
        )}
      </div>
      <div>
        <label className="label" htmlFor="msg">Mensagem principal • use {"{nome}"} e {"{saudacao}"}</label>
        <textarea id="msg" className="input min-h-[90px]" value={d.mensagem} onChange={(e) => set("mensagem", e.target.value)} placeholder="{saudacao} {nome}, tudo bem? ..." />
        <p className="help mt-0.5 max-lg:hidden">{"{nome}"} vira o primeiro nome de cada lead. {"{saudacao}"} alterna entre “Oi”, “Olá” e “Bom dia/Boa tarde/Boa noite”.</p>
      </div>
      {/* As versões da mensagem (Camada 1) ficam no passo Antibloqueio (decisão #232, que substitui a regra de esconder variações da #70) */}
      {link && (
        <p className="text-[12px] rounded-lg p-2.5 flex gap-1.5" style={{ background: "#fff7e0", color: "#8a5a00" }} data-testid="aviso-link">
          <TriangleAlert size={14} className="shrink-0" /> A mensagem tem link. Link na primeira mensagem para quem não conhece você aumenta as denúncias e o risco de bloqueio. Prefira enviar o link depois que o lead responder.
        </p>
      )}

      {/* Celular: "Mais opções" abre o anexo */}
      <button type="button" className="lg:hidden mt-3 flex w-full items-center justify-between border-t pt-4 text-left text-[14px] font-extrabold" style={{ borderColor: "var(--border)", color: "var(--primary-dark)" }} aria-expanded={maisAberto} data-testid="mais-opcoes-cel" onClick={() => setMaisAberto((v) => !v)}>
        <span>Mais opções{arquivo ? " • 1 anexo" : ""}</span><span aria-hidden>{maisAberto ? "˄" : "›"}</span>
      </button>
      {/* Anexo (decisões #67 e #68) */}
      <div className={`rounded-xl p-3 border border-dashed ${maisAberto ? "" : "max-lg:hidden"}`} style={{ borderColor: "var(--border)" }}>
        <div className="flex gap-1.5 font-bold text-[12px]"><FolderOpen size={15} style={{ color: "var(--primary)" }} /> Envio de arquivo</div>
        <p className="text-[12px] mt-1 leading-relaxed" style={{ color: "var(--muted)" }}>
          Um arquivo por campanha, enviado junto com a mensagem (o texto vira a legenda). {ANEXOS.map((a) => `${a.rotulo} até ${a.maxMB} MB`).join(" • ")}.
        </p>
        {arquivo ? (
          <div className="flex flex-wrap items-center gap-2 mt-2 text-[12px]" data-testid="anexo-escolhido">
            <span className="chip" style={{ background: "var(--primary-soft)", color: "var(--primary-dark)" }}><Check size={12} /> {arquivo.nome} • {mb(arquivo.tamanho)}</span>
            <button type="button" className="btn-ghost !py-1 !px-2 !text-[11px]" onClick={() => setArquivo(null)}><X size={11} /> Remover</button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 mt-2">
            {/* Texto em português (o do navegador vinha em inglês e estourava a tela no celular) */}
            <label htmlFor="anexo-campanha" className={`input !py-2 flex-1 min-w-0 text-[13px] truncate ${envio ? "opacity-60" : "cursor-pointer"}`} style={{ color: "var(--muted)" }}>Selecione o arquivo...</label>
            <input
              id="anexo-campanha"
              type="file"
              aria-label="Escolher arquivo para anexar"
              accept={ANEXOS.flatMap((a) => a.tipos).join(",")}
              className="sr-only"
              disabled={!!envio}
              onChange={(e) => {
                const f = e.target.files?.[0];
                const campo = e.target;
                if (!f) return;
                enviarComProgresso(f, () => { campo.value = ""; });
              }}
            />
            {lista.length > 0 && (
              <select className="input !w-auto !py-1.5" aria-label="Usar um arquivo já enviado" value="" onChange={(e) => setArquivo(lista.find((a) => a.id === e.target.value) ?? null)}>
                <option value="">Ou usar um arquivo já enviado…</option>
                {lista.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
              </select>
            )}
            {envio && (
              <div className="w-full" data-testid="progresso-anexo">
                <div className="text-[12px] font-bold">{envio.guardando ? "Guardando o arquivo…" : `Enviando ${envio.nome} — ${envio.pct}%`}</div>
                <div className="h-2 rounded-full overflow-hidden mt-1" style={{ background: "var(--border)" }} role="progressbar" aria-valuenow={envio.pct} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full" style={{ width: `${envio.guardando ? 100 : envio.pct}%`, background: "var(--primary)", transition: "width .2s" }} />
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ===================== Passo 2: Leads =====================
type Previa = Awaited<ReturnType<typeof previaLeads>>;
/**
 * Passo Leads (decisão #357): pacotes de leads e leads avulsos valem JUNTOS (inclusive de um pacote que não foi marcado).
 * A lista é fixada ao Iniciar/Agendar. Quem já está em outra campanha ativa fica de fora, a não ser que a caixa seja marcada.
 */
function PassoLeads({ d, set, totalLeadsAtivos, restantesTeste, pacotes }: { d: Dados; set: Setter; totalLeadsAtivos: number; restantesTeste: number | null; pacotes: PacoteCampanha[] }) {
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [busca, setBusca] = useState("");
  const [encontrados, setEncontrados] = useState<Awaited<ReturnType<typeof buscarLeads>>>([]);
  const chave = JSON.stringify([d.leadsEscolhidos, d.pacotesEscolhidos, d.incluirEmOutraCampanha, d.manterQuemSaiu]);

  useEffect(() => {
    let ativo = true;
    previaLeads({ leadsEscolhidos: d.leadsEscolhidos, pacotesEscolhidos: d.pacotesEscolhidos, incluirEmOutraCampanha: d.incluirEmOutraCampanha, manterQuemSaiu: d.manterQuemSaiu }).then((p) => ativo && setPrevia(p));
    return () => { ativo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);
  // A lista de leads avulsos fica sempre disponível (busca com 250 ms de espera)
  useEffect(() => {
    const t = setTimeout(() => buscarLeads(busca).then(setEncontrados), 250);
    return () => clearTimeout(t);
  }, [busca]);

  const alternar = (lista: string[], v: string) => (lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v]);
  const nomePacote = (id: string) => pacotes.find((p) => p.id === id)?.nome ?? "";
  // Celular (decisão #402): leads avulsos e regras ficam em "Adicionar leads avulsos", fechado por padrão
  const [avulsosAberto, setAvulsosAberto] = useState(false);

  return (
    <div className="card p-4 sm:p-6 flex flex-col gap-4 max-lg:!bg-transparent max-lg:!border-0 max-lg:!shadow-none max-lg:!p-0 max-lg:gap-3">
      <div className="pb-3 max-lg:hidden" style={{ borderBottom: "1px solid var(--border)" }}>
        <h2 className="font-display font-bold text-[17px] leading-tight">Leads</h2>
        <p className="text-[12px]" style={{ color: "var(--muted)" }}>{totalLeadsAtivos} leads ativos no seu espaço. Você pode marcar pacotes e, além deles, escolher leads avulsos (até de outros pacotes).</p>
      </div>

      <div data-testid="lista-pacotes-campanha">
        <span className="label max-lg:hidden">Pacotes de leads (a campanha vai para os leads ativos dos pacotes marcados)</span>
        {pacotes.length === 0 ? (
          <p className="text-[12px]" style={{ color: "var(--muted)" }}>Você ainda não tem pacotes. Cadastre leads no menu Leads (cada cadastro vai para um pacote).</p>
        ) : (
          <div className="grid gap-1.5">
            {pacotes.map((p) => (
              <label key={p.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg px-2.5 py-1.5 text-[13px] cursor-pointer max-lg:!rounded-2xl max-lg:!px-4 max-lg:!py-3.5 max-lg:!text-[15px] max-lg:!bg-[var(--surface)]" style={{ border: d.pacotesEscolhidos.includes(p.id) ? "1px solid var(--primary)" : "1px solid var(--border)" }}>
                <input type="checkbox" checked={d.pacotesEscolhidos.includes(p.id)} onChange={() => set("pacotesEscolhidos", alternar(d.pacotesEscolhidos, p.id))} className="w-4 h-4 max-lg:!w-6 max-lg:!h-6 accent-emerald-600" data-testid={`pacote-camp-${p.nome}`} />
                <b>{p.nome}</b>
                <span style={{ color: "var(--muted)" }}>{p.ativos.toLocaleString("pt-BR")} {p.ativos === 1 ? "lead ativo" : "leads ativos"}</span>
                {p.pediramSair > 0 && <span className="text-[11px] font-bold" style={{ color: "#9e1d2f" }} data-testid={`pacote-sair-${p.nome}`}>{p.pediramSair} {p.pediramSair === 1 ? "pediu" : "pediram"} para sair</span>}
                {p.emOutra > 0 && <span className="text-[11px] font-bold" style={{ color: "#8a5a00" }} data-testid={`pacote-outra-${p.nome}`}>{p.emOutra} em outra campanha</span>}
              </label>
            ))}
            <div className="flex flex-wrap items-center gap-2 max-lg:hidden">
              <button type="button" className="btn-ghost !py-1 !px-2.5 !text-[11px]" onClick={() => set("pacotesEscolhidos", pacotes.map((p) => p.id))}>Marcar todos</button>
              <button type="button" className="btn-ghost !py-1 !px-2.5 !text-[11px]" disabled={!d.pacotesEscolhidos.length} onClick={() => set("pacotesEscolhidos", [])}>Limpar</button>
              {/* Abre o menu Leads em outra aba: o rascunho da campanha fica salvo e nada se perde */}
              <a href="/leads" target="_blank" rel="noopener noreferrer" className="btn-ghost !py-1 !px-2.5 !text-[11px]" data-testid="criar-pacote-leads">＋ Criar pacote no menu Leads</a>
            </div>
          </div>
        )}
      </div>

      <button type="button" className="lg:hidden flex w-full items-center justify-between border-t pt-4 text-left text-[14px] font-extrabold" style={{ borderColor: "var(--border)", color: "var(--primary-dark)" }} aria-expanded={avulsosAberto} data-testid="avulsos-cel" onClick={() => setAvulsosAberto((v) => !v)}>
        <span>Adicionar leads avulsos{d.leadsEscolhidos.length ? ` • ${d.leadsEscolhidos.length}` : ""}</span><span aria-hidden>{avulsosAberto ? "˄" : "›"}</span>
      </button>
      <div data-testid="leads-avulsos" className={avulsosAberto ? "" : "max-lg:hidden"}>
        <span className="label">Leads avulsos (além dos pacotes)</span>
        <input className="input !py-1.5" placeholder="Buscar nome, telefone ou código" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar leads para a campanha" />
        {/* Selecionar todos / Limpar selecionados (decisão #208): "todos" vale para os leads que estão na lista (respeita a busca) */}
        <div className="flex flex-wrap items-center gap-2 mt-2">
          <button type="button" className="btn-ghost !py-1 !px-2.5 !text-[11px]" data-testid="selecionar-todos-leads" disabled={encontrados.length === 0}
            onClick={() => set("leadsEscolhidos", [...new Set([...d.leadsEscolhidos, ...encontrados.map((l) => l.id)])])}>Selecionar todos{busca.trim() ? " da busca" : ""} ({encontrados.length})</button>
          <button type="button" className="btn-ghost !py-1 !px-2.5 !text-[11px]" data-testid="limpar-leads" disabled={d.leadsEscolhidos.length === 0}
            onClick={() => set("leadsEscolhidos", [])}>Limpar selecionados</button>
          <span className="help" data-testid="contagem-leads-escolhidos">{d.leadsEscolhidos.length} escolhido(s)</span>
        </div>
        <div className="mt-2 max-h-[260px] overflow-y-auto rounded-lg" style={{ border: "1px solid var(--border)" }}>
          {encontrados.length === 0 ? (
            <p className="text-[12px] p-2" style={{ color: "var(--muted)" }}>Nenhum lead encontrado.</p>
          ) : (
            encontrados.map((l) => {
              const jaNoPacote = !!l.pacoteId && d.pacotesEscolhidos.includes(l.pacoteId);
              return (
                <label key={l.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-2 py-1.5 text-[12px] cursor-pointer" style={{ borderBottom: "1px solid var(--border)" }}>
                  <input type="checkbox" checked={d.leadsEscolhidos.includes(l.id)} onChange={() => set("leadsEscolhidos", alternar(d.leadsEscolhidos, l.id))} className="w-4 h-4 accent-emerald-600" />
                  <span className="font-mono">{l.codigo}</span> <b>{l.nome || "(sem nome)"}</b> <span style={{ color: "var(--muted)" }}>{l.telefone}</span>
                  {/* Etiqueta do pacote: avisa quando o lead já vem de um pacote marcado (a contagem final conta uma vez só) */}
                  {l.pacoteId && (
                    <span className="text-[11px] font-bold rounded-full px-2 py-0.5" data-testid={jaNoPacote ? "lead-ja-no-pacote" : "lead-pacote"}
                      style={jaNoPacote ? { background: "var(--primary-soft)", color: "var(--primary-dark)" } : { background: "transparent", color: "var(--muted)", border: "1px solid var(--border)" }}>
                      {jaNoPacote ? `já está no pacote ${nomePacote(l.pacoteId) || l.pacoteNome} (marcado)` : `pacote ${l.pacoteNome || nomePacote(l.pacoteId)}`}
                    </span>
                  )}
                </label>
              );
            })
          )}
        </div>
        {encontrados.length >= 200 && <p className="help mt-1">A lista mostra os 200 leads mais recentes. Para usar todos de um grupo, marque o pacote, ou refine a busca.</p>}
      </div>

      {/* Quem já está em outra campanha em andamento, agendada ou pausada fica de fora, a não ser que esta caixa seja marcada (decisão #357) */}
      <label className={`flex items-start gap-2 text-[13px] cursor-pointer rounded-lg p-2.5 ${avulsosAberto ? "" : "max-lg:hidden"}`} style={{ border: "1px solid var(--border)" }}>
        <input type="checkbox" className="w-4 h-4 mt-0.5 accent-emerald-600" checked={d.incluirEmOutraCampanha} onChange={(e) => set("incluirEmOutraCampanha", e.target.checked)} data-testid="incluir-em-outra" />
        <span><b>Incluir também os que já estão em outra campanha</b><br /><span className="text-[12px]" style={{ color: "var(--muted)" }}>Desmarcado (padrão): o lead que já está na fila de outra campanha em andamento, agendada ou pausada não entra nesta, para não receber duas mensagens.</span></span>
      </label>

      {/* Resumo + "pediu para sair" (decisão #57) */}
      <div className="rounded-xl border p-3 max-lg:!border-0 max-lg:!p-0" style={{ borderColor: "var(--border)" }} data-testid="resumo-leads">
        <b className="text-[13px] max-lg:block max-lg:rounded-2xl max-lg:bg-[var(--primary)] max-lg:px-4 max-lg:py-3.5 max-lg:text-[15px] max-lg:text-white">{previa ? `${previa.total} leads prontos para esta campanha` : "Calculando…"}</b>
        {previa && previa.emOutra > 0 && (
          <p className="text-[12px] mt-1" style={{ color: "#8a5a00" }} data-testid="aviso-em-outra">
            {d.incluirEmOutraCampanha
              ? `${previa.emOutra} ${previa.emOutra === 1 ? "já está" : "já estão"} em outra campanha e ${previa.emOutra === 1 ? "foi incluído" : "foram incluídos"}.`
              : `${previa.emOutra} ${previa.emOutra === 1 ? "já está" : "já estão"} em outra campanha e ${previa.emOutra === 1 ? "ficou" : "ficaram"} de fora (marque a caixa acima para incluir).`}
          </p>
        )}
        {previa && previa.bloqueados > 0 && (
          <p className="text-[12px] mt-1" style={{ color: "#9e1d2f" }}>{previa.bloqueados} pediram para sair há menos de 45 dias e estão bloqueados.</p>
        )}
        {previa && restantesTeste != null && (
          <p className="text-[12px] mt-1" style={{ color: "#8a5a00" }}>Disparos do seu plano: restam {restantesTeste} neste período. Os leads além disso ficam na fila sem enviar.</p>
        )}
        {previa && previa.antigosSair.length > 0 && (
          <div className="mt-2 rounded-lg p-2.5" style={{ background: "#fff7e0" }} data-testid="aviso-sair">
            <p className="text-[12px] font-bold" style={{ color: "#8a5a00" }}>Estes leads pediram para sair há mais de 45 dias. Quer manter na campanha?</p>
            <ul className="mt-1 space-y-1">
              {previa.antigosSair.map((l) => (
                <li key={l.id} className="text-[12px] flex flex-wrap items-center gap-2">
                  <span>{l.codigo} • {l.nome || "(sem nome)"} • {l.telefone} • pediu em {l.pediuSairEm ? new Date(l.pediuSairEm).toLocaleDateString("pt-BR") : "—"}</span>
                  <button type="button" className="btn-ghost !py-0.5 !px-2 !text-[11px]" onClick={() => set("manterQuemSaiu", [...d.manterQuemSaiu, l.id])}>Manter</button>
                  <span className="text-[11px] font-bold" style={{ color: "#8a5a00" }}>Retirar (padrão)</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {d.manterQuemSaiu.length > 0 && (
          <p className="text-[12px] mt-1">
            {d.manterQuemSaiu.length} lead(s) que pediram para sair foram mantidos.{" "}
            <button type="button" className="underline font-bold" onClick={() => set("manterQuemSaiu", [])}>Retirar de novo</button>
          </p>
        )}
      </div>

      <p className="text-[12px] max-lg:hidden"><Link href="/leads" className="font-bold" style={{ color: "var(--primary)" }}>Cadastrar ou organizar leads (menu Leads) →</Link></p>
    </div>
  );
}

// ===================== Passo 3: Antibloqueio =====================
function PassoAntibloqueio({ risco, d, set, principal, arquivos, janela, numeros, faltaMs, ia, iaLigada, totalLeads, amostraLeads }: { d: Dados; set: Setter; risco: ReturnType<typeof calcularRisco>; principal: ArquivoInfo | null; arquivos: ArquivoInfo[]; janela: JanelaInfo; numeros: NumeroInfo[]; faltaMs: (id: string) => number; ia: ControleIA; iaLigada: boolean; totalLeads: number; amostraLeads: string[] }) {
  const numerosMarcados = d.sessoes.filter((id) => numeros.some((n) => n.id === id) && faltaMs(id) === 0).length;
  const [editando, setEditando] = useState(false);
  const [editJanela, setEditJanela] = useState(false);
  const [texto, setTexto] = useState(d.textoDescadastro || TEXTO_DESCADASTRO_PADRAO);
  // Honestidade (decisão #236): as camadas de variação só contam quando há variação de verdade
  const textos = candidatos(d.mensagem, d.versoes, d.variarVersoes);
  const imagens = candidatosMidia(principal, d.midiasExtras, d.variarMidia);
  const formatos = new Set<string>(textos.map((c) => c.estrutura));
  if (textos.some((c) => podeQuebrar(c.texto))) formatos.add("QUEBRADO");
  const reais = { 1: textos.length >= 2, 2: formatos.size >= 2, 6: imagens.length >= 2 || (d.links.length >= 2 && [d.mensagem, ...d.versoes.map((v) => v.texto)].some(usaMarcadorLink)) };
  // Celular (decisão #402): o ritmo fica na tela; as 14 camadas ficam em "Proteções avançadas", fechado por padrão
  const [avancadas, setAvancadas] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      {/* Parte 1 — escolha dos números (decisões #79 e #227): status de aquecimento, limite do dia e pausa de 30 min entre campanhas */}
      <EscolhaNumeros d={d} set={set} numeros={numeros} faltaMs={faltaMs} />
      {/* Celular: ritmo de envio em linhas simples (o mesmo campo "modo" das camadas) */}
      <div className="lg:hidden" data-testid="ritmo-cel">
        <span className="label">Ritmo de envio</span>
        <div className="grid gap-2" role="radiogroup" aria-label="Ritmo de envio">
          {(Object.keys(MODOS) as Modo[]).map((k) => {
            const x = MODOS[k]; const on = d.modo === k;
            return (
              <button key={k} type="button" role="radio" aria-checked={on} data-testid={`ritmo-cel-${k}`} onClick={() => set("modo", k)}
                className="flex items-center gap-3 rounded-2xl px-4 py-3.5 text-left" style={{ border: `1px solid ${on ? "var(--primary)" : "var(--border)"}`, background: on ? "var(--primary-soft)" : "var(--surface)" }}>
                <i className="h-[22px] w-[22px] shrink-0 rounded-full" style={{ border: `2px solid ${on ? "var(--primary)" : "#b8c4bd"}`, background: on ? "radial-gradient(var(--primary) 45%, transparent 50%)" : "transparent" }} aria-hidden />
                <span><b className="block text-[15px]">{x.rotulo}</b><span className="text-[12px]" style={{ color: "var(--muted)" }}>{x.porDia} por dia{k === "CONSERVADOR" ? " • o mais seguro" : k === "RAPIDO" ? " • maior risco" : ""}</span></span>
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-[12px]" style={{ color: "var(--muted)" }}>{janela.texto}.</p>
        <button type="button" className="mt-3 flex w-full items-center justify-between border-t pt-4 text-left text-[14px] font-extrabold" style={{ borderColor: "var(--border)", color: "var(--primary-dark)" }} aria-expanded={avancadas} data-testid="avancadas-cel" onClick={() => setAvancadas((v) => !v)}>
          <span>Proteções avançadas</span><span aria-hidden>{avancadas ? "14 camadas ˄" : "14 camadas ›"}</span>
        </button>
      </div>
      {/* Parte 2 — as 14 camadas, cada uma com o seu painel (decisões #228 e #234: layout da prévia aprovada). Modo e resumo das regras ficam
          na Camada 3, janela e Bloqueio 24h na Camada 9 e o texto de cancelamento na Camada 14; os 3 quadros antigos (prompt seção 9) deixaram de existir. */}
      <div className={avancadas ? "flex flex-col gap-3" : "flex flex-col gap-3 max-lg:hidden"}>
      <CamadasProtecao d={d} set={(campo, valor) => set(campo, valor)} numerosMarcados={numerosMarcados} reais={reais}
        paineis={{
          ...paineisDasCamadas({
            d, set: (campo, valor) => set(campo as keyof Dados, valor as never), janela, numeros, faltaMs,
            aoAlterarJanela: () => setEditJanela(true), aoEditarCancelamento: () => setEditando(true),
          }),
          11: <RiscoCampanha risco={risco} />,
          6: <MidiasCampanha principal={principal} extras={d.midiasExtras} setExtras={(e) => set("midiasExtras", e)} arquivos={arquivos} variar={d.variarMidia} totalLeads={totalLeads} links={d.links} setLinks={(l) => set("links", l)} usaMarcador={[d.mensagem, ...d.versoes.map((v) => v.texto)].some(usaMarcadorLink)} inserirMarcador={() => set("mensagem", `${d.mensagem.replace(/\s+$/, "")} {link}`.trim())} />,
          1: (
            <VersoesCampanha
              versoes={d.versoes} setVersoes={(v) => set("versoes", v)}
              geracoes={ia.geracoes} gerando={ia.gerando} erroIA={ia.erroIA} iaLigada={iaLigada}
              referenciaOk={d.referencia.trim().length >= 10} principalOk={d.mensagem.trim().length >= 5}
              gerar={() => ia.gerar("versoes")} desfazer={ia.desfazer}
              totalTextos={candidatos(d.mensagem, d.versoes, true).length} totalLeads={totalLeads}
            />
          ),
        }} />

      {/* Prévia real: como o lead recebe (camadas 13 e 14), montada pela mesma função do envio */}
      <PreviaReal d={d} amostra={amostraLeads} imagens={imagens} links={d.links} />

      {/* Parte 3 — resumo da proteção (decisão #228) */}
      <ResumoProtecao d={d} numerosMarcados={numerosMarcados} maxNumeros={numeros.filter((n) => n.conectado).length || 1} reais={reais} />
      </div>

      {editJanela && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3" style={{ background: "rgba(10,20,15,.55)" }} role="dialog" aria-modal="true" aria-label="Janela de envio">
          <div className="card w-full max-w-[480px] p-4">
            <div className="flex justify-between items-start">
              <h2 className="font-display font-extrabold text-[16px]">Janela de envio</h2>
              <button type="button" className="btn-ghost !p-1.5" onClick={() => setEditJanela(false)} aria-label="Fechar"><X size={14} /></button>
            </div>
            <div className="mt-2"><FormJanela inicio={janela.inicio} fim={janela.fim} faixa={janela.faixa} aoSalvar={() => setEditJanela(false)} /></div>
          </div>
        </div>
      )}

      {/* Popup do texto de descadastro: só o texto, com Restaurar (prompt seção 9) */}
      {editando && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3" style={{ background: "rgba(10,20,15,.55)" }} role="dialog" aria-modal="true" aria-label="Texto de cancelamento">
          <div className="card w-full max-w-[460px] p-4">
            <textarea className="input min-h-[90px]" value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Texto de cancelamento de subscrição" />
            <p className="text-[11px] mt-1.5" style={{ color: "var(--muted)" }}>
              Mantendo o texto padrão, o sistema varia a frase entre 3 modelos. Se você escrever o seu, ele vale sempre. Peça sempre para responder <b>SAIR</b>, que o sistema reconhece.
            </p>
            <div className="flex justify-between gap-2 mt-3">
              <button type="button" className="btn-ghost" onClick={() => setTexto(TEXTO_DESCADASTRO_PADRAO)}>Restaurar</button>
              <div className="flex gap-2">
                <button type="button" className="btn-ghost" onClick={() => setEditando(false)}>Fechar sem salvar</button>
                <button type="button" className="btn-primary" onClick={() => { set("textoDescadastro", texto.trim() === TEXTO_DESCADASTRO_PADRAO ? "" : texto.trim()); setEditando(false); }}>Salvar</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ===================== Passo 4: Prévia|envio =====================
function PassoPrevia({ numerosTexto = "", pacotes = [], risco, relatorio, d, arquivo, pendente, voltar, enviar, pendencias, irPara, todosEmPausa }: { numerosTexto?: string; pacotes?: PacoteCampanha[]; risco: ReturnType<typeof calcularRisco>; relatorio: RelatorioLista | null; todosEmPausa: boolean; pendencias: { passo: number; texto: string }[]; irPara: (i: number) => void; d: Dados; arquivo: ArquivoInfo | null; pendente: boolean; voltar: () => void; enviar: (agendar: string | null, avisarSempre: boolean) => void }) {
  const [versao, setVersao] = useState(0);
  // O rodapé do celular vai para o <body> (o cartão tem desfoque de fundo, que prenderia o "fixed" dentro dele)
  const [montado, setMontado] = useState(false);
  useEffect(() => setMontado(true), []);
  // Pergunta dos avisos ao iniciar/agendar (decisão #71): guarda o que estava sendo feito
  const [perguntar, setPerguntar] = useState<{ agendar: string | null } | null>(null);
  const [agendando, setAgendando] = useState(false);
  const [quando, setQuando] = useState("");
  // Camada 10 (decisão #238): confirmação de autorização, obrigatória em toda campanha (não fica salva: cada campanha confirma de novo)
  const [autorizado, setAutorizado] = useState(false);
  const bloqueado = pendencias.length > 0 || !autorizado;
  // Camada 1 ligada: a prévia mostra a principal e cada versão; desligada: só a principal (decisão #232)
  const textos = [d.mensagem, ...(d.variarVersoes ? d.versoes.map((v) => v.texto) : [])];
  const texto = useMemo(
    () => montarMensagem(textos[versao] || "", { nome: "Maria", origem: "Facebook", saudacao: saudacao(versao, new Date().getHours() * 60), descadastro: d.descadastro, textoDescadastro: d.textoDescadastro, incluirDataHora: d.incluirDataHora,
      // Cada aba da prévia mostra um modelo diferente de carimbo e de frase de cancelamento (como no envio real, que sorteia)
      sorteioCarimbo: ((versao % 3) + 0.5) / 3, sorteioDescadastro: ((versao % 3) + 0.5) / 3 }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [versao, d],
  );
  const m = MODOS[d.modo];
  return (
    <div className="card p-4 sm:p-5 flex flex-col gap-3 max-lg:!bg-transparent max-lg:!border-0 max-lg:!shadow-none max-lg:!p-0">
      <div className="max-lg:hidden">
        <h2 className="font-display font-bold text-[17px]">Prévia|envio</h2>
        <p className="text-[12px]" style={{ color: "var(--muted)" }}>Veja como a mensagem vai chegar no WhatsApp antes de agendar ou iniciar.</p>
      </div>
      <div className="grid lg:grid-cols-[1fr_1fr] gap-3">
        <div>
          {/* Botões das variações só aparecem quando houver variações (geradas pela IA — etapa 9) */}
          {textos.slice(1).some((t) => t.trim()) && (
            <>
              <span className="label">Ver prévia de</span>
              <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Prévia da mensagem">
                {textos.map((_, i) => (i === 0 ? "Principal" : `Var ${i}`)).map((r, i) => textos[i]?.trim() ? (
                  <button key={r} role="tab" aria-selected={versao === i} onClick={() => setVersao(i)} className="px-2.5 py-1 rounded-full text-[11px] font-bold border"
                    style={versao === i ? { background: "var(--primary)", color: "#fff", borderColor: "var(--primary)" } : { borderColor: "var(--border)" }}>
                    {r}
                  </button>
                ) : null)}
              </div>
            </>
          )}
          {/* Simulação do WhatsApp */}
          <div className="rounded-xl overflow-hidden mt-2 max-lg:!rounded-2xl" style={{ border: "1px solid var(--border)" }}>
            <div className="flex items-center gap-2 px-3 py-2.5 max-lg:hidden" style={{ background: "#008069", color: "#fff" }}>
              <span className="w-8 h-8 rounded-full flex items-center justify-center font-bold" style={{ background: "#ffffff33" }}>M</span>
              <div className="leading-tight"><b className="text-[13px]">Maria</b><span className="block text-[11px] opacity-80">online</span></div>
            </div>
            <div className="p-3 min-h-[220px] max-lg:p-4 max-lg:min-h-[372px] max-lg:max-h-[372px] max-lg:overflow-y-auto" style={{ background: "#efeae2" }} data-testid="caixa-previa">
              <div className="text-center"><span className="text-[10px] px-2 py-0.5 rounded" style={{ background: "#fff", color: "#54656f" }}>HOJE</span></div>
              <div className="ml-auto mt-2 max-w-[85%] rounded-lg p-2 text-[13px] shadow-sm max-lg:max-w-[96%] max-lg:p-3.5 max-lg:text-[17px] max-lg:leading-relaxed" style={{ background: "#d9fdd3", color: "#111b21" }} data-testid="bolha-previa">
                {arquivo && <AnexoPrevia a={arquivo} />}
                <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{texto ? formatoWhatsapp(texto) : <i style={{ color: "#667781" }}>Escreva a mensagem na aba Mensagem.</i>}</p>
                <span className="block text-right text-[10px]" style={{ color: "#53bdeb" }}>✓✓</span>
              </div>
            </div>
          </div>
          <p className="help mt-1 max-lg:hidden">Prévia com nome de exemplo “Maria”. No envio real, {"{nome}"} vira o nome de cada lead.</p>
        </div>

        <div className="flex flex-col gap-2">
          <h3 className="font-display font-bold text-[14px] max-lg:hidden">Resumo compacto</h3>
          {/* Celular: 3 linhas simples */}
          <div className="lg:hidden text-[14px]" data-testid="resumo-cel">
            <div className="flex justify-between gap-3 border-b py-2.5" style={{ borderColor: "var(--border)" }}><span style={{ color: "var(--muted)" }}>Leads</span><b className="text-right [overflow-wrap:anywhere]">{relatorio ? relatorio.selecionados.toLocaleString("pt-BR") : "…"}</b></div>
            <div className="flex justify-between gap-3 border-b py-2.5" style={{ borderColor: "var(--border)" }}><span style={{ color: "var(--muted)" }}>Número</span><b className="text-right">{numerosTexto || "—"}</b></div>
            <div className="flex justify-between gap-3 py-2.5"><span style={{ color: "var(--muted)" }}>Ritmo</span><b>{m.rotulo}</b></div>
          </div>
          <ResumoLinha cls="max-lg:hidden" rotulo="Assunto" valor={d.assunto || "—"} />
          <ResumoLinha cls="max-lg:hidden" rotulo="Leads selecionados" valor={[d.pacotesEscolhidos.length ? `${d.pacotesEscolhidos.length} ${d.pacotesEscolhidos.length === 1 ? "pacote" : "pacotes"}: ${d.pacotesEscolhidos.map((id) => pacotes.find((p) => p.id === id)?.nome ?? "—").join(", ")}` : "", d.leadsEscolhidos.length ? `${d.leadsEscolhidos.length} ${d.leadsEscolhidos.length === 1 ? "lead avulso" : "leads avulsos"}` : ""].filter(Boolean).join(" + ") || "Nenhum pacote nem lead escolhido"} />
          <ResumoLinha cls="max-lg:hidden" rotulo="Modo Antibloqueio" valor={`${m.rotulo}: ${m.segMin} a ${m.segMax} seg., blocos de ~${m.bloco} msgs, espera ${m.esperaMin} min`} />
          <ResumoLinha cls="max-lg:hidden" rotulo="Bloqueio de 24h" valor={d.bloqueio24h ? "Ligado — Impede novo envio para o mesmo contato antes de 24h." : "Desligado — Novos envios para o mesmo contato não serão bloqueados por 24h."} />
          <ResumoLinha cls="max-lg:hidden" rotulo="Anexo" valor={arquivo ? arquivo.nome : "Nenhum"} />
          <ResumoLinha cls="max-lg:hidden" rotulo="Risco de bloqueio (Camada 11)" valor={`${risco.pontos} pontos de 100 — ${COR_RISCO[risco.nivel].rotulo}`} />

          {/* Camada 10 — Higienização da Lista e Opt-in (decisão #238) */}
          <div className="rounded-lg p-2.5 text-[12px]" style={{ background: "var(--surface-3)", border: "1px solid var(--border)" }} data-testid="higienizacao">
            <b>Higienização da lista (Camada 10)</b>
            {relatorio ? (
              <ul className="mt-1 space-y-0.5" data-testid="relatorio-lista">
                <li>Leads selecionados: <b>{relatorio.selecionados.toLocaleString("pt-BR")}</b></li>
                <li>Números repetidos removidos: <b>{relatorio.duplicados.toLocaleString("pt-BR")}</b></li>
                {relatorio.emOutraCampanha > 0 && <li data-testid="relatorio-em-outra">{relatorio.incluidosEmOutra > 0 ? "Já estavam em outra campanha (incluídos)" : "Já estavam em outra campanha (ficaram de fora)"}: <b>{relatorio.emOutraCampanha.toLocaleString("pt-BR")}</b></li>}
                <li>Pediram para sair há menos de 45 dias (bloqueados): <b>{relatorio.pediramSair.toLocaleString("pt-BR")}</b></li>
                <li>Pediram para sair há mais de 45 dias e não mantidos: <b>{relatorio.pediramSairAntigos.toLocaleString("pt-BR")}</b></li>
                <li style={{ color: "var(--muted)" }}>{relatorio.semConfirmacaoWhatsapp.toLocaleString("pt-BR")} lead(s) ainda sem confirmação de WhatsApp: o sistema confere no envio e pula quem não tem.</li>
              </ul>
            ) : <p className="mt-1" style={{ color: "var(--muted)" }}>Calculando o relatório da lista…</p>}
            <label className="flex items-start gap-2 mt-2 cursor-pointer">
              <input type="checkbox" className="w-4 h-4 mt-0.5 accent-emerald-600" checked={autorizado} onChange={(e) => setAutorizado(e.target.checked)} data-testid="confirmo-autorizacao" />
              <span><b>Confirmo que tenho autorização para contatar estes leads</b> <span style={{ color: "var(--muted)" }}>(fica registrado no log)</span></span>
            </label>
            {!autorizado && <p className="mt-1 font-bold" style={{ color: "#8a5a00" }} data-testid="aviso-autorizacao">Marque a confirmação para liberar Agendar e Iniciar.</p>}
          </div>

          {agendando && (
            <div className="rounded-lg p-2.5" style={{ background: "var(--surface-3)", border: "1px solid var(--border)" }}>
              <label className="label" htmlFor="agendar-em">Começar em (horário de Brasília)</label>
              <input id="agendar-em" type="datetime-local" className="input" value={quando} onChange={(e) => setQuando(e.target.value)} />
              <p className="help mt-0.5">Se cair fora da janela de envio, começa no próximo horário permitido.</p>
              <div className="flex gap-2 mt-2">
                <button className="btn-primary" disabled={pendente || !quando} onClick={() => setPerguntar({ agendar: new Date(`${quando}:00-03:00`).toISOString() })}>Confirmar agendamento</button>
                <button className="btn-ghost" onClick={() => setAgendando(false)}>Fechar</button>
              </div>
            </div>
          )}

          {pendencias.length > 0 && (
            <div className="rounded-lg p-2.5 text-[12px]" role="alert" data-testid="pendencias" style={{ background: "#fff1f1", color: "#9e1d2f" }}>
              <b>Falta resolver antes de agendar ou iniciar:</b>
              <ul className="mt-1 space-y-1">
                {pendencias.map((p) => (
                  <li key={p.texto} className="flex flex-wrap items-center gap-2">
                    <span>• {p.texto}</span>
                    <button type="button" className="underline font-bold" onClick={() => irPara(p.passo)}>Ir para {["Mensagem", "Leads", "Antibloqueio"][p.passo]}</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap gap-2 mt-auto pt-2 max-lg:hidden">
            {/* Agendar e Iniciar, nessa ordem (prompt seção 8) */}
            <button className="btn-ghost" disabled={pendente || bloqueado} onClick={() => setAgendando(true)}>Agendar envio</button>
            <button className="btn-primary" disabled={pendente || bloqueado || todosEmPausa} title={todosEmPausa ? "Todos os números estão em pausa de 30 min. Você pode agendar para depois." : undefined} onClick={() => setPerguntar({ agendar: null })}><Play size={14} /> Iniciar disparo</button>
          </div>
          {todosEmPausa && <p className="text-[12px] font-bold" style={{ color: "#b42318" }} data-testid="previa-em-pausa">Todos os números estão em pausa de 30 min: você pode agendar, mas só poderá iniciar quando o primeiro ficar disponível.</p>}
          <p className="help max-lg:hidden">Após Iniciar ou Agendar, a campanha aparece na aba Em andamento.</p>
        </div>
      </div>

      {/* Celular: rodapé fixo do passo 4 — 1 ação principal (Iniciar envio), Agendar e Voltar em texto */}
      {montado && createPortal(
      <div className="lg:hidden fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-[60] flex flex-col gap-1 border-t px-4 pt-3 pb-[22px]" style={{ background: "var(--surface-solid)", borderColor: "var(--border)" }} data-testid="rodape-previa-cel">
        {!autorizado && <p className="text-center text-[12px] font-bold" style={{ color: "#8a5a00" }} data-testid="aviso-autorizacao-cel">Marque a autorização na tela para liberar o envio.</p>}
        <button type="button" data-testid="iniciar-cel" className="grid h-[54px] w-full place-items-center rounded-2xl text-[16px] font-extrabold text-white disabled:opacity-50" style={{ background: "var(--primary)" }}
          disabled={pendente || bloqueado || todosEmPausa} onClick={() => setPerguntar({ agendar: null })}>Iniciar envio</button>
        <div className="flex items-center justify-between px-1 pt-1.5">
          <button type="button" className="min-h-[40px] text-[13.5px] font-bold" style={{ color: "var(--muted)" }} onClick={voltar}>Voltar</button>
          <button type="button" data-testid="agendar-cel" className="min-h-[40px] text-[14px] font-extrabold disabled:opacity-50" style={{ color: "var(--primary-dark)" }} disabled={pendente || bloqueado} onClick={() => setAgendando(true)}>Agendar para depois</button>
        </div>
      </div>,
      document.body)}

      {perguntar && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3" style={{ background: "rgba(10,20,15,.55)" }} role="dialog" aria-modal="true" aria-label="Avisos da campanha">
          <div className="card w-full max-w-[460px] p-4">
            <h2 className="font-display font-extrabold text-[16px]">Avisos desta campanha</h2>
            <p className="text-[13px] mt-1.5 leading-relaxed">
              Se acontecer algum problema (WhatsApp desconectado, falhas, limite do dia), você recebe um aviso no seu WhatsApp.
              <b> Quer ser avisado sempre que houver problema?</b>
            </p>
            <div className="flex flex-col gap-2 mt-3">
              <button className="btn-primary justify-center" disabled={pendente} onClick={() => { const a = perguntar.agendar; setPerguntar(null); enviar(a, true); }}>
                Sim, avisar sempre
              </button>
              <button className="btn-ghost justify-center" disabled={pendente} onClick={() => { const a = perguntar.agendar; setPerguntar(null); enviar(a, false); }}>
                Não, no máximo 1 aviso por dia (padrão)
              </button>
              <button className="text-[12px] underline" style={{ color: "var(--muted)" }} onClick={() => setPerguntar(null)}>Voltar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ResumoLinha({ rotulo, valor, cls = "" }: { rotulo: string; valor: string; cls?: string }) {
  return (
    <div className={`rounded-lg px-2.5 py-2 text-[12px] ${cls}`} style={{ background: "var(--surface-3)" }}>
      <span className="block text-[10px] font-bold uppercase tracking-wide" style={{ color: "var(--muted)" }}>{rotulo}</span>
      <span className="[overflow-wrap:anywhere]">{valor}</span>
    </div>
  );
}

function AnexoPrevia({ a }: { a: ArquivoInfo }) {
  const url = `/api/arquivos/${a.id}`;
  if (a.tipo.startsWith("image/")) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt={a.nome} className="rounded-md mb-1 max-h-[220px] w-full object-cover" />;
  }
  if (a.tipo.startsWith("video/")) return <video src={url} controls className="rounded-md mb-1 max-h-[220px] w-full" />;
  if (a.tipo.startsWith("audio/")) return <audio src={url} controls className="mb-1 w-full" />;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-md p-2 mb-1 text-[12px] font-bold" style={{ background: "#ffffffaa" }}>
      <FolderOpen size={16} /> {a.nome}
    </a>
  );
}

/** Mostra a formatação do WhatsApp na prévia: *negrito*, _itálico_ e ~riscado~. */
/** Estado do salvamento automático: Salvando… / Salvo às HH:MM / Erro ao salvar (decisão #219) */
function IndicadorSalvamento({ s, tentar }: { s: { estado: "ocioso" | "salvando" | "salvo" | "erro" | "conflito"; em: Date | null; msg: string }; tentar: () => void }) {
  const hora = s.em?.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  return (
    <span className="text-[11px] font-bold inline-flex items-center gap-1.5" role="status" aria-live="polite" data-testid="indicador-salvamento" data-estado={s.estado}
      style={{ color: s.estado === "erro" || s.estado === "conflito" ? "#b42318" : s.estado === "salvo" ? "#18864b" : "var(--muted)" }}>
      {s.estado === "ocioso" && "Salva Automático"}
      {s.estado === "salvando" && "Salvando…"}
      {s.estado === "salvo" && <>✓ Salvo{hora ? ` às ${hora}` : ""}</>}
      {s.estado === "erro" && <>Erro ao salvar{s.msg ? `: ${s.msg}` : ""} <button type="button" className="underline" onClick={tentar}>Tentar novamente</button></>}
      {s.estado === "conflito" && "Alterada em outra aba"}
    </span>
  );
}

/** Aquecimento do número (decisão #64/#141): <3 dias Novo, <14 dias Aquecendo, depois Aquecido */
function estadoAquecimento(dias: number | null | undefined) {
  const d = dias ?? 0;
  return d < 3 ? { rotulo: "Novo", fundo: "#eaf1ff", cor: "#1d4ed8" } : d < 14 ? { rotulo: "Aquecendo", fundo: "#fff7e0", cor: "#8a5a00" } : { rotulo: "Aquecido", fundo: "#e8f7ee", cor: "#18864b" };
}
const fmtRestante = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return s >= 60 ? `${Math.ceil(s / 60)} min` : `${s} s`;
};

/** Escolha dos números da campanha: cards com limite do dia e a pausa de 30 min (contagem regressiva que libera sozinha) */
function EscolhaNumeros({ d, set, numeros, faltaMs }: { d: Dados; set: Setter; numeros: NumeroInfo[]; faltaMs: (id: string) => number }) {
  const m = MODOS[d.modo];
  // Só dá para escolher número conectado. Se nenhum estiver conectado, o primeiro continua marcado para ainda ser possível montar e agendar.
  const nenhumConectado = numeros.length > 0 && !numeros.some((n) => n.conectado);
  const usavel = (n: NumeroInfo) => n.conectado || (nenhumConectado && n.id === numeros[0]?.id);
  const livre = (n: NumeroInfo) => faltaMs(n.id) === 0 && usavel(n);
  const livres = numeros.filter(livre);
  // Tira da escolha (inclusive de rascunho antigo) os números que não estão conectados
  useEffect(() => {
    const ok = d.sessoes.filter((id) => numeros.some((n) => n.id === id && usavel(n)));
    if (numeros.length > 0 && ok.length !== d.sessoes.length) set("sessoes", ok);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [numeros, d.sessoes]);
  // Sem escolha ainda: marca os primeiros números livres (até o máximo)
  useEffect(() => {
    if (d.sessoes.length === 0 && livres.length > 0) set("sessoes", livres.slice(0, MAX_NUMEROS_CAMPANHA).map((n) => n.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const marcados = d.sessoes.filter((id) => numeros.some((n) => n.id === id && livre(n)));
  const cheio = marcados.length >= MAX_NUMEROS_CAMPANHA;
  const todosIndisponiveis = numeros.length > 0 && livres.length === 0;
  return (
    <div className="card p-4 sm:p-5 max-lg:!bg-transparent max-lg:!border-0 max-lg:!shadow-none max-lg:!p-0" data-testid="numeros-campanha">
      <span className="chip max-lg:hidden" style={{ background: "#6b7a73", color: "#fff", fontSize: 10, letterSpacing: ".06em" }}>PARTE 1</span>
      <h2 className="font-display font-bold text-[15px] mt-1.5 max-lg:hidden">1. Escolha os números desta campanha <span className="text-[12px] font-semibold" style={{ color: "var(--muted)" }}>(todos os que estão conectados e livres)</span></h2>
      <span className="label lg:hidden">Número</span>
      <p className="text-[12px] max-lg:hidden" style={{ color: "var(--muted)" }}>Com mais de um, os envios alternam entre eles. Cada número tem os próprios limites e aquecimento. Um número usado em outra campanha fica em pausa por 30 minutos.</p>
      {todosIndisponiveis && (
        <p className="text-[12px] font-bold rounded-lg p-2.5 mt-2" role="alert" data-testid="todos-em-pausa" style={{ background: "#ffeef0", color: "#b42318" }}>
          Todos os números estão em pausa de 30 min. Aguarde o primeiro ficar disponível ou crie a campanha e agende para depois.
        </p>
      )}
      <div className="grid gap-2 mt-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* Só aparecem os números conectados (os 5º, 6º… entram sozinhos quando conectam). Nenhum conectado: o primeiro fica para avisar "Conecte para usar" */}
        {numeros.filter(usavel).map((n) => {
          const falta = faltaMs(n.id);
          const bloqueado = falta > 0;
          const semConexao = !usavel(n);
          const marcado = !bloqueado && !semConexao && d.sessoes.includes(n.id);
          const aq = estadoAquecimento(n.dias);
          const limite = Math.min(m.porDia, limiteAquecimento(n.dias ?? 0) ?? Infinity);
          const usados = n.usadosHoje ?? 0;
          const pct = Math.min(100, Math.round((usados / limite) * 100));
          const semVaga = !marcado && cheio;
          const travado = bloqueado || semConexao;
          return (
            <label key={n.id} data-testid="cartao-numero" data-estado={bloqueado ? "indisponivel" : "disponivel"}
              className="group relative rounded-xl p-3 flex flex-col gap-1 text-[12px]"
              style={{ border: `1px solid ${marcado ? "var(--primary)" : bloqueado ? "#f3c9cc" : "var(--border)"}`, background: bloqueado ? "#fdf3f3" : semConexao ? "var(--surface-2)" : marcado ? "var(--primary-soft)" : "var(--surface-3)", cursor: travado || semVaga ? "not-allowed" : "pointer" }}
              title={semConexao ? "Número desconectado: conecte o WhatsApp para usá-lo nesta campanha." : bloqueado ? "Este número foi usado em outra campanha há menos de 30 min. Aguarde o tempo restante." : semVaga ? `Máximo de ${MAX_NUMEROS_CAMPANHA} números por campanha.` : undefined}>
              <span className="flex items-center gap-2 font-bold text-[13px]">
                <input type="checkbox" className="w-5 h-5 accent-emerald-600" checked={marcado} disabled={travado || semVaga || (marcado && marcados.length === 1)}
                  onChange={(e) => set("sessoes", e.target.checked ? [...marcados, n.id] : marcados.filter((x) => x !== n.id))} />
                <span style={travado ? { color: "#7a858f" } : undefined}>{n.rotulo}</span>
              </span>
              <span style={{ color: "var(--muted)" }}>{n.numero ?? "número ainda não conectado"} • <span style={{ color: n.conectado ? "#087a44" : "#b42318" }}>{n.conectado ? "conectado" : "desconectado"}</span></span>
              <span><span className="chip" style={{ background: aq.fundo, color: aq.cor }}>{aq.rotulo}</span></span>
              <span>Limite do dia: <b>{usados} / {Number.isFinite(limite) ? limite : "—"}</b> hoje</span>
              <span className="block h-1.5 rounded-full overflow-hidden" style={{ background: "var(--border)" }}><span className="block h-full" style={{ width: `${pct}%`, background: pct >= 100 ? "#b42318" : "var(--primary)" }} /></span>
              {bloqueado ? (
                <>
                  <b style={{ color: "#b42318" }} data-testid="indisponivel">Indisponível</b>
                  <b style={{ color: "#b42318" }} data-testid="tempo-restante">Disponível em {fmtRestante(falta)}</b>
                  <span className="absolute left-2 right-2 top-full z-10 mt-1 rounded-lg px-2.5 py-1.5 text-[11px] font-normal text-white hidden group-hover:block" style={{ background: "#141c18" }} role="tooltip">
                    Este número foi usado em outra campanha há menos de 30 min. Aguarde o tempo restante.
                  </span>
                </>
              ) : semConexao ? (
                <b style={{ color: "#7a858f" }} data-testid="sem-conexao">Conecte para usar</b>
              ) : (
                <b style={{ color: "#18864b" }} data-testid="disponivel">Disponível</b>
              )}
            </label>
          );
        })}
      </div>
    </div>
  );
}
