"use client";

// Adicionar leads (decisão #53): um a um, colando vários ("Nome; telefone") ou por arquivo
// .xlsx / .csv — com resumo para conferir antes de salvar. Admin e Super Admin escolhem o dono.
// Toda entrada vai para um pacote de leads (Módulo 5, #355): criar um novo (dar um nome) ou usar um que já existe. Sem pacote, não salva.
// Este é o único lugar onde se cadastra lead à mão (a criação de campanha só escolhe pacote ou lead).
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import PopupPorCima from "@/components/app/PopupPorCima";
import ImportarContatos from "./ImportarContatos";
import ProgressoImportacao from "./ProgressoImportacao";
import { dddValido, formatarTelefone } from "@/lib/telefone";
import { LIMITE_DIARIO_IMPORTACAO, estimarImportacao } from "@filapro/db/src/importacao-tempo";
import { analisarArquivo, salvarColados, salvarImportacao, type Analise } from "./actions";

type Opcao = { id: string; rotulo: string };

export type PacoteOpcao = { id: string; nome: string; donoId: string; total: number };

export default function AdicionarLeads({ donos, escolherDono, meuId, importacaoRecente = null, pacotes, donosSemWhatsapp = [] }: {
  donos: Opcao[]; escolherDono: boolean; meuId: string; importacaoRecente?: string | null;
  /** Donos sem WhatsApp conectado agora (o aviso amarelo aparece ao conferir a lista) */
  donosSemWhatsapp?: string[];
  /** Pacotes de leads dos donos que esta tela pode escolher */
  pacotes: PacoteOpcao[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const [dono, setDono] = useState(escolherDono ? (donos.find((d) => d.id === meuId)?.id ?? "") : meuId);
  const [colado, setColado] = useState("");
  // Origem dos leads (layout em abas): um método por vez
  const [aba, setAba] = useState<"planilha" | "colar" | "contatos">("planilha");
  // Pacote de leads (obrigatório): "novo" (nome digitado) ou "existente" (um dos pacotes do dono escolhido)
  const [modoPacote, setModoPacote] = useState<"novo" | "existente">("novo");
  const [pacoteId, setPacoteId] = useState("");
  const [pacoteNovo, setPacoteNovo] = useState("");
  const pacotesDoDono = pacotes.filter((p) => p.donoId === dono);
  const pacoteValido = modoPacote === "existente" ? pacotesDoDono.some((p) => p.id === pacoteId) : pacoteNovo.trim().length > 0;
  const escolha = modoPacote === "existente" ? { pacoteId } : { novoNome: pacoteNovo };
  const [resultado, setResultado] = useState<{ ok: boolean; mensagem: string } | null>(null);
  // Importação com teste de WhatsApp em andamento ou concluída (decisão #213)
  const [avisoSemConexao, setAvisoSemConexao] = useState<string | null>(null);
  const [importacaoId, setImportacaoId] = useState<string | null>(importacaoRecente);
  const [reaberta] = useState(importacaoRecente !== null); // veio da página (voltou à tela): sem aviso repetido
  const [analise, setAnalise] = useState<Analise | null>(null);
  const [avisoArquivo, setAvisoArquivo] = useState<string | null>(null); // erro da leitura do arquivo: aparece em popup com botão OK
  // Arquivo escolhido (decisão #210): o botão "Importar arquivo selecionado" lê o arquivo e mostra o resumo para conferir
  const [arquivoEscolhido, setArquivoEscolhido] = useState<File | null>(null);
  const arquivoRef = useRef<HTMLInputElement>(null);
  const [ddd, setDdd] = useState(""); // DDD para os números sem DDD (decisão #369)
  const [soltando, setSoltando] = useState(false); // arrastando um arquivo sobre a área de soltar
  // Celular (abaixo de lg): o cadastro vira uma tela cheia em 3 passos — 1 origem, 2 pacote, 3 conferir e salvar. No computador nada muda.
  const [passo, setPasso] = useState<1 | 2 | 3>(1);
  const [movel, setMovel] = useState(false);
  const [linhasContatos, setLinhasContatos] = useState<string[]>([]); // contatos escolhidos no passo 1 (salvos no passo 3)
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px)");
    const ler = () => setMovel(mq.matches);
    ler(); mq.addEventListener("change", ler);
    return () => mq.removeEventListener("change", ler);
  }, []);
  /** Classe que esconde o bloco no celular quando não é o passo dele (no computador aparece sempre) */
  const so = (n: number) => (passo === n ? "" : "max-lg:hidden");
  /** Arquivo escolhido (clique ou arrastar): é lido na hora e o resumo aparece para conferir antes de salvar (decisão #210) */
  function escolherArquivo(f: File) {
    setAnalise(null); setDdd(""); setArquivoEscolhido(f);
    // O navegador já sabe o tamanho: arquivo de 0 bytes nem é enviado (acontece com arquivo em nuvem não baixado)
    if (f.size === 0) {
      setAvisoArquivo("O arquivo chegou vazio (0 bytes). Se ele tem dados, ele provavelmente ainda não foi baixado (Google Drive, OneDrive) ou estava aberto em outro programa. Baixe o arquivo para o aparelho, salve e escolha de novo.");
      return;
    }
    const fd = new FormData();
    fd.set("arquivo", f);
    iniciar(async () => {
      const r = await analisarArquivo(fd);
      setAnalise(r.ok ? r : null);
      if (!r.ok) setAvisoArquivo(r.mensagem);
    });
  }

  const semDono = (escolherDono && !dono) || !pacoteValido;
  // Quantos leads vão entrar, conforme a origem escolhida (celular, passos 1 a 3)
  const qtdLeads = aba === "planilha" ? (analise?.ok ? analise.linhas.length : 0) : aba === "colar" ? colado.split("\n").filter((l) => l.trim()).length : linhasContatos.length;
  const podeP1 = qtdLeads > 0;
  const podeP2 = !semDono;
  /** Salvar do passo 3 (celular): cada origem usa o mesmo salvamento do computador */
  function salvarCelular() {
    const voltar = () => { setPasso(1); setLinhasContatos([]); };
    iniciar(async () => {
      if (aba === "planilha" && analise?.ok) {
        terminar(await salvarImportacao(analise.linhas, dono, escolha, analise.totalInvalidos), () => { setAnalise(null); setArquivoEscolhido(null); if (arquivoRef.current) arquivoRef.current.value = ""; voltar(); });
      } else if (aba === "colar") {
        terminar(await salvarColados(colado, dono, escolha), () => { setColado(""); voltar(); });
      } else {
        terminar(await salvarColados(linhasContatos.join("\n"), dono, escolha, "contatos"), voltar);
      }
    });
  } // sem dono ou sem pacote escolhido, nada é salvo
  function terminar(r: { ok: boolean; mensagem: string; importacaoId?: string; pacoteId?: string; semConexao?: boolean }, limpar?: () => void) {
    if (r.ok && r.importacaoId) {
      // Sem WhatsApp conectado: a importação já entrou na fila (pausada); o popup avisa e pede o OK. O popup da lista do fim da tela não repete o aviso.
      if (r.semConexao) {
        try { sessionStorage.setItem(`imp-pausa-visto:${r.importacaoId}`, "1"); } catch { /* sem armazenamento: segue */ }
        setAvisoSemConexao(r.mensagem);
      }
      // O cadastro virou uma importação: a barra de progresso e o relatório aparecem logo abaixo
      setResultado(null);
      setImportacaoId(r.importacaoId);
      limpar?.();
      // O pacote usado (novo ou não) passa a ser o escolhido: a próxima importação continua nele
      if (r.pacoteId) { setModoPacote("existente"); setPacoteId(r.pacoteId); setPacoteNovo(""); }
      router.refresh();
      return;
    }
    setImportacaoId(null);
    setResultado(r);
    toast(r.mensagem, r.ok ? "ok" : "erro");
    if (r.ok) limpar?.();
    router.refresh();
  }

  return (
    <div className="card p-3 pt-3.5 flex flex-col w-full max-lg:rounded-none max-lg:min-h-dvh max-lg:pb-28">
      <h2 className="font-display font-bold text-[14px] max-lg:hidden">Adicionar leads</h2>
      {/* Topo do celular: título do passo e barra de 3 segmentos (o X de fechar é o da gaveta) */}
      <div className="lg:hidden pr-11" data-testid="topo-passos">
        <div className="flex gap-1.5 mb-2.5" aria-hidden>
          {[1, 2, 3].map((n) => <span key={n} className="h-1.5 flex-1 rounded-full" style={{ background: n <= passo ? "var(--primary)" : "var(--border)" }} />)}
        </div>
        <h2 className="font-display font-extrabold text-[19px] leading-tight" data-testid="titulo-passo">{["De onde vêm os leads?", "Em qual pacote entram?", "Conferir e salvar"][passo - 1]}</h2>
        <p className="help">Passo {passo} de 3</p>
      </div>

      <div className={so(2)}>
      {escolherDono && (
        <div className="mt-2">
          <label className="label" htmlFor="dono">Dono dos leads</label>
          <select id="dono" className="input" value={dono} onChange={(e) => { setDono(e.target.value); setPacoteId(""); setModoPacote("novo"); }}>
            <option value="">Escolha o usuário</option>
            {donos.map((d) => <option key={d.id} value={d.id}>{d.rotulo}</option>)}
          </select>
        </div>
      )}

      {/* Pacote de leads: obrigatório em toda entrada. Um campo só; o botão ao lado do título troca entre "nome novo" e a caixa de seleção dos pacotes que já existem. */}
      <div className="mt-2" data-testid="escolha-pacote">
        <div className="flex items-center justify-between gap-2">
          <span className="label !mb-0">Pacote de leads <span style={{ color: "#9e1d2f" }}>*</span></span>
          <button type="button" className="text-[12px] font-bold underline" style={{ color: "var(--primary)" }} data-testid={modoPacote === "novo" ? "pacote-modo-existente" : "pacote-modo-novo"}
            onClick={() => setModoPacote(modoPacote === "novo" ? "existente" : "novo")}>
            {modoPacote === "novo" ? "Usar pacote existente ▾" : "Criar pacote novo"}
          </button>
        </div>
        {modoPacote === "novo" ? (
          <input className="input mt-1" maxLength={60} value={pacoteNovo} onChange={(e) => setPacoteNovo(e.target.value)} placeholder="Nome do novo pacote (ex.: Feira de maio)" aria-label="Nome do novo pacote de leads" data-testid="pacote-novo-nome" />
        ) : (
          <select className="input mt-1" value={pacoteId} onChange={(e) => setPacoteId(e.target.value)} aria-label="Pacote de leads existente" data-testid="pacote-existente">
            <option value="">{semDono && escolherDono && !dono ? "Escolha o usuário primeiro" : pacotesDoDono.length ? "Escolha o pacote que vai receber os leads" : "Este usuário ainda não tem pacotes"}</option>
            {pacotesDoDono.map((p) => <option key={p.id} value={p.id}>{p.nome} ({p.total.toLocaleString("pt-BR")} leads)</option>)}
          </select>
        )}
        {!pacoteValido && <p className="help mt-1" data-testid="pacote-obrigatorio">{modoPacote === "novo" ? "Dê um nome ao pacote para poder salvar os leads." : "Escolha o pacote que vai receber os leads."}</p>}
      </div>
      </div>

      {/* Abas de origem: um método por vez */}
      <div className={`flex gap-1 rounded-lg p-0.5 mt-2 max-lg:p-1 ${so(1)}`} style={{ background: "var(--surface-3)", border: "1px solid var(--border)" }} role="tablist" aria-label="De onde vêm os leads">
        {([["planilha", "📄 Planilha"], ["colar", "✍️ Colar"], ["contatos", "📇 Contatos"]] as const).map(([k, rot]) => (
          <button key={k} type="button" role="tab" aria-selected={aba === k} data-testid={`aba-${k}`} onClick={() => setAba(k)}
            className={`flex-1 text-[12px] max-lg:text-[13px] max-lg:py-3 font-bold rounded-md py-1.5 ${aba === k ? "bg-white shadow-sm" : ""}`} style={aba === k ? { color: "var(--primary)" } : { color: "var(--muted)" }}>{rot}</button>
        ))}
      </div>

      {aba === "colar" && <div className={so(1)}>
      <div className="mt-2 mb-1 text-[10px] font-bold" style={{ color: "var(--muted)" }}>COLAR VÁRIOS DE UMA VEZ</div>
      <label className="label" htmlFor="bulk">Um por linha • formato Nome; telefone</label>
      <textarea id="bulk" className="input min-h-[64px]" value={colado} onChange={(e) => setColado(e.target.value)} placeholder={"Maria Souza; (11) 98765-4321\nJoão; +1 305 555 1234"} />
      <button
        className="btn-dark w-full mt-2 max-lg:hidden"
        disabled={pendente || semDono || !colado.trim()}
        onClick={() => iniciar(async () => terminar(await salvarColados(colado, dono, escolha), () => setColado("")))}
      >
        {pendente ? "Salvando leads…" : "Salvar leads colados"}
      </button>
      <p className="help mt-1" data-testid="aviso-teste-colar">O WhatsApp só deixa testar cerca de {LIMITE_DIARIO_IMPORTACAO.toLocaleString("pt-BR")} números novos por dia em cada número. Listas maiores continuam sozinhas nos dias seguintes.</p>
      </div>}

      {/* Contatos do celular (decisão #206): lista pesquisável, marcar quem entra e salvar */}
      {aba === "contatos" && <div className={so(1)}><ImportarContatos
        desabilitado={movel ? false : semDono}
        aoEscolher={movel ? (linhas) => setLinhasContatos(linhas) : undefined}
        salvando={pendente}
        aoSalvar={(linhas) => new Promise<boolean>((resolve) => {
          iniciar(async () => {
            const r = await salvarColados(linhas.join("\n"), dono, escolha, "contatos");
            terminar(r);
            resolve(r.ok);
          });
        })}
      />
      {linhasContatos.length > 0 && (
        <div className="lg:hidden mt-2 flex items-center justify-between rounded-xl px-3 py-2.5" style={{ background: "var(--primary-soft)", border: "1px solid var(--primary)" }} data-testid="contatos-escolhidos">
          <span className="text-[13px]"><b>{linhasContatos.length.toLocaleString("pt-BR")}</b> contatos escolhidos</span>
          <button type="button" className="text-[12px] font-bold underline" style={{ color: "var(--primary)" }} onClick={() => setLinhasContatos([])}>Trocar</button>
        </div>
      )}
      </div>}

      {aba === "planilha" && <>
      {/* Área de soltar o arquivo: clicar escolhe, arrastar solta. O arquivo é lido na hora e o resumo aparece para conferir. */}
      <label htmlFor="arquivo" className={`block mt-2 rounded-xl text-center cursor-pointer p-4 ${so(1)}`}
        style={{ border: `2px dashed ${soltando ? "var(--primary)" : "#9bd8b8"}`, background: "var(--primary-soft)" }} data-testid="area-arquivo"
        onDragOver={(e) => { e.preventDefault(); setSoltando(true); }} onDragLeave={() => setSoltando(false)}
        onDrop={(e) => { e.preventDefault(); setSoltando(false); const f = e.dataTransfer.files?.[0]; if (f) escolherArquivo(f); }}>
        <b className="block text-[14px]">Escolher planilha .xlsx ou .csv</b>
        <span className="help">ou arraste o arquivo aqui • nome e telefone são achados em qualquer coluna</span>
        <span className="block mt-2 rounded-lg px-2.5 py-2 text-left text-[13px]" style={{ background: "var(--surface, #fff)", border: "1px solid var(--border)" }} data-testid="nome-arquivo">
          {pendente && arquivoEscolhido ? "Lendo o arquivo…" : arquivoEscolhido ? arquivoEscolhido.name : <span style={{ color: "var(--muted)" }}>Selecione o arquivo...</span>}
        </span>
      </label>
      <input id="arquivo" ref={arquivoRef} type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) escolherArquivo(f); else { setAnalise(null); setArquivoEscolhido(null); } }} />

      {analise?.ok && (
        <div className="rounded-xl p-2.5 mt-2 text-[12px] max-lg:!contents" style={{ background: "var(--surface-3)", border: "1px solid var(--border)" }} data-testid="resumo-arquivo">
          <b className={`text-[13px] max-lg:hidden`}>Conferir antes de salvar</b>
          {/* Passo 1 no celular: só uma linha com o resultado da leitura */}
          <p className="lg:hidden mt-2 rounded-xl px-3 py-2 text-[13px]" style={{ background: "var(--primary-soft)", border: "1px solid var(--primary)", display: passo === 1 ? undefined : "none" }} data-testid="leitura-celular"><b>{analise.linhas.length.toLocaleString("pt-BR")}</b> válidos · <b>{analise.totalInvalidos.toLocaleString("pt-BR")}</b> não importados</p>
          <div className={`grid grid-cols-3 gap-1.5 mt-1.5 text-center ${so(3)}`} data-testid="quadros-arquivo">
            <div className="rounded-lg py-1.5 px-1" style={{ background: "var(--surface-2, #fff)", border: "1px solid var(--border)" }}><b className="block text-[17px] leading-tight">{analise.linhas.length.toLocaleString("pt-BR")}</b><span className="help !text-[10.5px]">telefones válidos</span></div>
            <div className="rounded-lg py-1.5 px-1" style={{ background: "var(--surface-2, #fff)", border: "1px solid var(--border)" }}><b className="block text-[17px] leading-tight">{analise.totalInvalidos.toLocaleString("pt-BR")}</b><span className="help !text-[10.5px]">não importados</span></div>
            <div className="rounded-lg py-1.5 px-1" style={{ background: "var(--surface-2, #fff)", border: "1px solid var(--border)" }}><b className="block text-[13px] leading-tight line-clamp-2" data-testid="tempo-validacao">{estimarImportacao(analise.linhas.length, 0).texto.replace(/ \(conclui.*$/, "")}</b><span className="help !text-[10.5px]">para validar</span></div>
          </div>
          <p className={`help mt-1.5 ${so(3)}`} data-testid="contagem-arquivo">
            {analise.temCabecalho ? "Cabeçalho encontrado (1ª linha ignorada)" : "Sem cabeçalho"} • {analise.colunas}. O WhatsApp só testa cerca de <b>{LIMITE_DIARIO_IMPORTACAO.toLocaleString("pt-BR")} números novos por dia</b> em cada número; o resto continua sozinho nos dias seguintes.
          </p>
          {/* Observações da leitura (só o que existe) */}
          {(!!analise.contagem?.comVariosTelefones || !!analise.contagem?.dddAplicado || !!analise.contagem?.semNome || analise.totalInvalidos > 0) && (
            <details className={`mt-1 text-[12px] ${so(3)}`} data-testid="detalhes-arquivo">
              <summary className="cursor-pointer font-bold">Ver detalhes da leitura</summary>
              <ul className="mt-1 space-y-0.5" style={{ color: "var(--muted)" }}>
                {!!analise.contagem?.comVariosTelefones && <li><b style={{ color: "var(--text)" }}>{analise.contagem.comVariosTelefones}</b> {analise.contagem.comVariosTelefones === 1 ? "nome tem" : "nomes têm"} mais de um telefone (os outros ficam como “Nome - Tel 2”)</li>}
                {!!analise.contagem?.dddAplicado && <li><b style={{ color: "var(--text)" }}>{analise.contagem.dddAplicado}</b> {analise.contagem.dddAplicado === 1 ? "número usa" : "números usam"} o DDD {analise.ddd} que você informou</li>}
                {!!analise.contagem?.semNome && <li><b style={{ color: "#8a5a00" }}>{analise.contagem.semNome}</b> sem nome (entram com o nome em branco; dá para editar depois)</li>}
                {analise.totalInvalidos > 0 && <li><b style={{ color: "#9e1d2f" }}>{analise.totalInvalidos}</b> não serão importados:
                  {" "}{[analise.contagem?.semTelefone ? `${analise.contagem.semTelefone} sem telefone` : "", analise.contagem?.semDdd ? `${analise.contagem.semDdd} sem DDD` : "", analise.contagem?.fixos ? `${analise.contagem.fixos} fixo${analise.contagem.fixos === 1 ? "" : "s"}` : "", analise.contagem?.invalidos ? `${analise.contagem.invalidos} inválido${analise.contagem.invalidos === 1 ? "" : "s"}` : ""].filter(Boolean).join(" • ")}</li>}
              </ul>
            </details>
          )}
          {!!analise.amostra?.length && (
            <details className={`mt-1 text-[12px] ${so(3)}`} data-testid="amostra-arquivo">
              <summary className="cursor-pointer font-bold">Ver como ficaram as primeiras linhas</summary>
              <ul className="mt-1 max-h-[140px] overflow-y-auto">
                {analise.amostra.map((l, i) => <li key={i}>Linha {l.linha} → {l.nome || "(sem nome)"} | {formatarTelefone(l.telefone)}</li>)}
              </ul>
            </details>
          )}
          {analise.invalidos.length > 0 && (
            <details className={`mt-1 text-[12px] ${so(3)}`} data-testid="lista-nao-importados">
              <summary className="cursor-pointer font-bold">Ver a lista dos que não serão importados</summary>
              <ul className="mt-1 max-h-[140px] overflow-y-auto">
                {analise.invalidos.map((i, k) => <li key={k}>Linha {i.linha}: {i.nome || "(sem nome)"} — “{i.telefone || "vazio"}” <b>({i.motivo ?? "inválido"})</b></li>)}
              </ul>
              {analise.totalInvalidos > analise.invalidos.length && <p>… e mais {analise.totalInvalidos - analise.invalidos.length}.</p>}
            </details>
          )}
          {/* DDD: vale para TODOS os números que estão sem DDD (decisão #369). Sem informar, eles não entram. */}
          {!!analise.contagem?.semDdd && (
            <div className={`mt-2 rounded-lg p-2 ${so(2)}`} style={{ border: "1px dashed var(--primary)" }} data-testid="ddd-arquivo">
              <label className="label" htmlFor="ddd-arquivo-campo">Informar um DDD para os {analise.contagem.semDdd} sem DDD</label>
              <div className="flex gap-2 items-center">
                <input id="ddd-arquivo-campo" className="input !w-[80px]" inputMode="numeric" maxLength={2} placeholder="11" value={ddd} data-testid="ddd-campo"
                  onChange={(e) => setDdd(e.target.value.replace(/\D/g, "").slice(0, 2))} />
                <button type="button" className="btn-ghost" disabled={pendente || !dddValido(ddd) || !arquivoEscolhido} data-testid="aplicar-ddd"
                  onClick={() => {
                    const fd = new FormData();
                    fd.set("arquivo", arquivoEscolhido!); fd.set("ddd", ddd);
                    iniciar(async () => { const r = await analisarArquivo(fd); setAnalise(r.ok ? r : null); if (!r.ok) setAvisoArquivo(r.mensagem); });
                  }}>Aplicar DDD</button>
              </div>
              <p className="help mt-1">Este DDD será usado em todos os números que estão sem DDD. Confira que todos são da mesma região: se um contato for de outra cidade, a mensagem pode ir para a pessoa errada.</p>
            </div>
          )}
          {/* WhatsApp do dono desconectado: a lista não é recusada; entra na fila e começa a validar quando conectar */}
          {donosSemWhatsapp.includes(dono) && (
            <p className={`mt-2 rounded-lg px-2 py-1.5 ${so(3)}`} style={{ background: "#fff7e0", border: "1px solid #f0d58a", color: "#7a5a00" }} data-testid="aviso-sem-whatsapp">
              ⚠️ WhatsApp não conectado: a lista entra na fila e começa a validar quando você conectar.
            </p>
          )}
          <div className="flex gap-2 mt-2.5 max-lg:hidden">
            <button
              className="btn-primary flex-1"
              disabled={pendente || semDono || analise.linhas.length === 0}
              data-testid="salvar-importacao"
              onClick={() =>
                iniciar(async () =>
                  terminar(await salvarImportacao(analise.linhas, dono, escolha, analise.totalInvalidos), () => {
                    setAnalise(null);
                    setArquivoEscolhido(null);
                    if (arquivoRef.current) arquivoRef.current.value = "";
                  }),
                )
              }
            >
              Salvar {analise.linhas.length.toLocaleString("pt-BR")} leads
            </button>
            <button className="btn-ghost" onClick={() => { setAnalise(null); setDdd(""); setArquivoEscolhido(null); if (arquivoRef.current) arquivoRef.current.value = ""; }}>Cancelar</button>
          </div>
          {semDono && <p className="help mt-1 max-lg:hidden">Escolha o pacote (e o dono dos leads) para poder salvar.</p>}
        </div>
      )}

      </>}

      {/* ===== Só no celular: resumo do passo 3 e rodapé fixo com Voltar / Continuar / Salvar ===== */}
      {passo === 3 && (
        <div className="lg:hidden mt-3 grid gap-2.5" data-testid="resumo-celular">
          {aba !== "planilha" && (
            <>
              <div className="grid grid-cols-2 gap-1.5 text-center">
                <div className="rounded-lg py-2" style={{ background: "var(--surface-3)", border: "1px solid var(--border)" }}><b className="block text-[19px] leading-tight">{qtdLeads.toLocaleString("pt-BR")}</b><span className="help">leads para validar</span></div>
                <div className="rounded-lg py-2" style={{ background: "var(--surface-3)", border: "1px solid var(--border)" }}><b className="block text-[13px] leading-tight line-clamp-2">{estimarImportacao(qtdLeads, 0).texto.replace(/ \(conclui.*$/, "")}</b><span className="help">tempo para validar</span></div>
              </div>
              <p className="help">O WhatsApp só testa cerca de <b>{LIMITE_DIARIO_IMPORTACAO.toLocaleString("pt-BR")} números novos por dia</b> em cada número.</p>
              {donosSemWhatsapp.includes(dono) && (
                <p className="rounded-lg px-2 py-1.5 text-[12px]" style={{ background: "#fff7e0", border: "1px solid #f0d58a", color: "#7a5a00" }} data-testid="aviso-sem-whatsapp-celular">
                  ⚠️ WhatsApp não conectado: a lista entra na fila e começa a validar quando você conectar.
                </p>
              )}
            </>
          )}
          <dl className="rounded-xl px-3 py-2 text-[13px] grid gap-1" style={{ background: "var(--surface-3)", border: "1px solid var(--border)" }}>
            <div className="flex justify-between gap-2"><dt style={{ color: "var(--muted)" }}>Origem</dt><dd className="font-bold">{aba === "planilha" ? "Planilha" : aba === "colar" ? "Colar" : "Contatos do celular"}</dd></div>
            <div className="flex justify-between gap-2"><dt style={{ color: "var(--muted)" }}>Pacote</dt><dd className="font-bold text-right">{modoPacote === "existente" ? (pacotesDoDono.find((p) => p.id === pacoteId)?.nome ?? "") : pacoteNovo}</dd></div>
            {escolherDono && <div className="flex justify-between gap-2"><dt style={{ color: "var(--muted)" }}>Dono</dt><dd className="font-bold text-right">{donos.find((d) => d.id === dono)?.rotulo}</dd></div>}
          </dl>
        </div>
      )}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-[60] flex gap-2 px-3 pt-2.5 pb-[calc(10px+env(safe-area-inset-bottom))]" style={{ background: "var(--surface-solid, #f4f6f5)", borderTop: "1px solid var(--border)" }} data-testid="rodape-passos">
        {passo > 1 && <button type="button" className="btn-ghost !px-5" onClick={() => setPasso((passo - 1) as 1 | 2)} data-testid="passo-voltar">Voltar</button>}
        {passo < 3 ? (
          <button type="button" className="btn-primary flex-1" disabled={passo === 1 ? !podeP1 : !podeP2} onClick={() => setPasso((passo + 1) as 2 | 3)} data-testid="passo-continuar">Continuar</button>
        ) : (
          <button type="button" className="btn-primary flex-1" disabled={pendente || semDono || qtdLeads === 0} data-testid="passo-salvar" onClick={salvarCelular}>
            {pendente ? "Salvando…" : `Salvar ${qtdLeads.toLocaleString("pt-BR")} leads`}
          </button>
        )}
      </div>

      {importacaoId && <div className={so(1)}><ProgressoImportacao key={importacaoId} id={importacaoId} reaberta={reaberta && importacaoId === importacaoRecente} aoFechar={() => setImportacaoId(null)} /></div>}

      {resultado && (
        <div className={`rounded-lg p-2.5 mt-2 text-[12px] ${passo === 2 ? "max-lg:hidden" : ""}`} role="status" data-testid="resultado-leads" style={{ background: resultado.ok ? "var(--primary-soft)" : "#fff1f1" }}>
          {resultado.mensagem}
        </div>
      )}
      {avisoSemConexao && (
        <PopupPorCima rotulo="WhatsApp não conectado" testid="popup-importar-sem-conexao" onFechar={() => setAvisoSemConexao(null)}>
          <div className="card p-4 w-full max-w-[360px] text-center" role="alertdialog" aria-describedby="popup-importar-sem-conexao-texto">
            <h3 className="font-display font-bold text-[15px]" style={{ color: "#9e1d2f" }}>WhatsApp não conectado</h3>
            <div id="popup-importar-sem-conexao-texto" className="text-[13px] mt-2 grid gap-1.5">
              <p>{avisoSemConexao} Sua lista <b>já entrou na fila de validação</b>, mas os números só começam a ser testados quando o WhatsApp estiver conectado.</p>
              <p className="help">Conecte o WhatsApp no menu WhatsApp. A importação continua sozinha, sem você precisar importar de novo, e os leads com WhatsApp confirmado são liberados aos poucos. Acompanhe no fim da tela Leads.</p>
            </div>
            <button type="button" className="btn-primary w-full mt-3" autoFocus data-testid="popup-importar-sem-conexao-ok" onClick={() => setAvisoSemConexao(null)}>OK</button>
          </div>
        </PopupPorCima>
      )}
      {avisoArquivo && (
        <PopupPorCima rotulo="Não foi possível ler o arquivo" testid="popup-erro-arquivo" onFechar={() => setAvisoArquivo(null)}>
          <div className="card p-4 w-full max-w-[340px] text-center" role="alertdialog" aria-describedby="popup-erro-arquivo-texto">
            <h3 className="font-display font-bold text-[15px]" style={{ color: "#9e1d2f" }}>Não foi possível ler o arquivo</h3>
            <p id="popup-erro-arquivo-texto" className="text-[13px] mt-2" data-testid="erro-arquivo">{avisoArquivo}</p>
            {!avisoArquivo.includes("0 bytes") && <p className="help mt-1.5">Confira o arquivo (a planilha precisa ter os leads preenchidos, com nome e telefone) e tente de novo.</p>}
            <button type="button" className="btn-primary w-full mt-3" autoFocus data-testid="popup-erro-arquivo-ok" onClick={() => setAvisoArquivo(null)}>OK</button>
          </div>
        </PopupPorCima>
      )}
      <p className="help mt-2 max-lg:hidden">{escolherDono ? "Os leads ficam no espaço do usuário escolhido." : "Os leads salvos ficam apenas no seu espaço."}</p>
    </div>
  );
}
