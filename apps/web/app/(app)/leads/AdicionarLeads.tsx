"use client";

// Adicionar leads (decisão #53): um a um, colando vários ("Nome; telefone") ou por arquivo
// .xlsx / .csv — com resumo para conferir antes de salvar. Admin e Super Admin escolhem o dono.
// Toda entrada vai para um pacote de leads (Módulo 5, #355): criar um novo (dar um nome) ou usar um que já existe. Sem pacote, não salva.
// Este é o único lugar onde se cadastra lead à mão (a criação de campanha só escolhe pacote ou lead).
import { useRef, useState, useTransition } from "react";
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

export default function AdicionarLeads({ donos, escolherDono, meuId, importacaoRecente = null, pacotes }: {
  donos: Opcao[]; escolherDono: boolean; meuId: string; importacaoRecente?: string | null;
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

  const semDono = (escolherDono && !dono) || !pacoteValido; // sem dono ou sem pacote escolhido, nada é salvo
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
    <div className="card p-3 pt-3.5 flex flex-col w-full">
      <h2 className="font-display font-bold text-[14px]">Adicionar leads</h2>

      {escolherDono && (
        <div className="mt-2">
          <label className="label" htmlFor="dono">Dono dos leads</label>
          <select id="dono" className="input" value={dono} onChange={(e) => { setDono(e.target.value); setPacoteId(""); setModoPacote("novo"); }}>
            <option value="">Escolha o usuário</option>
            {donos.map((d) => <option key={d.id} value={d.id}>{d.rotulo}</option>)}
          </select>
        </div>
      )}

      {/* Pacote de leads: obrigatório em toda entrada. "Pacote existente" troca o nome por uma caixa de seleção com os pacotes do dono (e a quantidade de leads de cada um). */}
      <div className="mt-2 rounded-lg p-2" style={{ background: "var(--surface-3)", border: "1px solid var(--border)" }} data-testid="escolha-pacote">
        <span className="label">Pacote de leads <span style={{ color: "#9e1d2f" }}>*</span></span>
        <div className="flex gap-1 rounded-lg p-0.5" style={{ background: "var(--border)" }} role="radiogroup" aria-label="Pacote novo ou existente">
          <label className={`flex-1 text-center text-[12px] font-bold rounded-md py-1.5 cursor-pointer ${modoPacote === "novo" ? "bg-white shadow-sm" : ""}`} style={modoPacote === "novo" ? { color: "var(--primary)" } : { color: "var(--muted)" }}>
            <input type="radio" name="modo-pacote" checked={modoPacote === "novo"} onChange={() => setModoPacote("novo")} className="sr-only" data-testid="pacote-modo-novo" /> Criar pacote novo
          </label>
          <label className={`flex-1 text-center text-[12px] font-bold rounded-md py-1.5 cursor-pointer ${modoPacote === "existente" ? "bg-white shadow-sm" : ""}`} style={modoPacote === "existente" ? { color: "var(--primary)" } : { color: "var(--muted)" }}>
            <input type="radio" name="modo-pacote" checked={modoPacote === "existente"} onChange={() => setModoPacote("existente")} className="sr-only" data-testid="pacote-modo-existente" /> Usar pacote existente
          </label>
        </div>
        {modoPacote === "novo" ? (
          <input className="input mt-1.5" maxLength={60} value={pacoteNovo} onChange={(e) => setPacoteNovo(e.target.value)} placeholder="Nome do pacote (ex.: Feira de maio)" aria-label="Nome do novo pacote de leads" data-testid="pacote-novo-nome" />
        ) : (
          <select className="input mt-1.5" value={pacoteId} onChange={(e) => setPacoteId(e.target.value)} aria-label="Pacote de leads existente" data-testid="pacote-existente">
            <option value="">{semDono && escolherDono && !dono ? "Escolha o usuário primeiro" : pacotesDoDono.length ? "Escolha o pacote que vai receber os leads" : "Este usuário ainda não tem pacotes"}</option>
            {pacotesDoDono.map((p) => <option key={p.id} value={p.id}>{p.nome} ({p.total.toLocaleString("pt-BR")} leads)</option>)}
          </select>
        )}
        {!pacoteValido && <p className="help mt-1" data-testid="pacote-obrigatorio">{modoPacote === "novo" ? "Dê um nome ao pacote para poder salvar os leads." : "Escolha o pacote que vai receber os leads."}</p>}
      </div>

      {/* Abas de origem: um método por vez */}
      <div className="flex gap-1 rounded-lg p-0.5 mt-2" style={{ background: "var(--surface-3)", border: "1px solid var(--border)" }} role="tablist" aria-label="De onde vêm os leads">
        {([["planilha", "📄 Planilha"], ["colar", "✍️ Colar"], ["contatos", "📇 Contatos"]] as const).map(([k, rot]) => (
          <button key={k} type="button" role="tab" aria-selected={aba === k} data-testid={`aba-${k}`} onClick={() => setAba(k)}
            className={`flex-1 text-[12px] font-bold rounded-md py-1.5 ${aba === k ? "bg-white shadow-sm" : ""}`} style={aba === k ? { color: "var(--primary)" } : { color: "var(--muted)" }}>{rot}</button>
        ))}
      </div>

      {aba === "colar" && <>
      <div className="mt-2 mb-1 text-[10px] font-bold" style={{ color: "var(--muted)" }}>COLAR VÁRIOS DE UMA VEZ</div>
      <label className="label" htmlFor="bulk">Um por linha • formato Nome; telefone</label>
      <textarea id="bulk" className="input min-h-[64px]" value={colado} onChange={(e) => setColado(e.target.value)} placeholder={"Maria Souza; (11) 98765-4321\nJoão; +1 305 555 1234"} />
      <button
        className="btn-dark w-full mt-2"
        disabled={pendente || semDono || !colado.trim()}
        onClick={() => iniciar(async () => terminar(await salvarColados(colado, dono, escolha), () => setColado("")))}
      >
        {pendente ? "Salvando leads…" : "Salvar leads colados"}
      </button>
      <p className="help mt-1" data-testid="aviso-teste-colar">O WhatsApp só deixa testar cerca de {LIMITE_DIARIO_IMPORTACAO.toLocaleString("pt-BR")} números novos por dia em cada número. Listas maiores continuam sozinhas nos dias seguintes.</p>
      </>}

      {/* Contatos do celular (decisão #206): lista pesquisável, marcar quem entra e salvar */}
      {aba === "contatos" && <ImportarContatos
        desabilitado={semDono}
        salvando={pendente}
        aoSalvar={(linhas) => new Promise<boolean>((resolve) => {
          iniciar(async () => {
            const r = await salvarColados(linhas.join("\n"), dono, escolha, "contatos");
            terminar(r);
            resolve(r.ok);
          });
        })}
      />}

      {aba === "planilha" && <>
      <div className="mt-2" />
      <label className="label" htmlFor="arquivo">Planilha Excel (.xlsx) ou CSV</label>
      <input
        id="arquivo"
        ref={arquivoRef}
        type="file"
        accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        className="input !py-1.5"
        onChange={(e) => {
          setAnalise(null);
          setDdd("");
          setArquivoEscolhido(e.target.files?.[0] ?? null);
        }}
      />
      <p className="help mt-1">Com ou sem cabeçalho: as colunas de nome e telefone são encontradas sozinhas. O WhatsApp testa cerca de {LIMITE_DIARIO_IMPORTACAO.toLocaleString("pt-BR")} números novos por dia em cada número.</p>
      {/* Botão do arquivo escolhido (decisão #210): lê o arquivo e mostra o resumo para conferir antes de salvar */}
      {arquivoEscolhido && !analise?.ok && (
        <div className="mt-2" data-testid="arquivo-escolhido">
          <button type="button" className="btn-primary w-full" disabled={pendente || semDono} data-testid="importar-arquivo-selecionado"
            onClick={() => {
              // O navegador já sabe o tamanho: arquivo de 0 bytes nem é enviado (acontece com arquivo em nuvem não baixado)
              if (arquivoEscolhido.size === 0) {
                const r: Analise = { ok: false, mensagem: "O arquivo chegou vazio (0 bytes). Se ele tem dados, ele provavelmente ainda não foi baixado (Google Drive, OneDrive) ou estava aberto em outro programa. Baixe o arquivo para o aparelho, salve e escolha de novo.", linhas: [], invalidos: [], totalInvalidos: 0, temCabecalho: false, colunas: "" };
                setAvisoArquivo(r.mensagem); return;
              }
              const fd = new FormData();
              fd.set("arquivo", arquivoEscolhido);
              iniciar(async () => {
                const r = await analisarArquivo(fd);
                setAnalise(r.ok ? r : null);
                if (!r.ok) setAvisoArquivo(r.mensagem);
              });
            }}>
            {pendente ? "Lendo o arquivo…" : "Importar arquivo selecionado"}
          </button>
          <p className="help mt-1">Arquivo: <b>{arquivoEscolhido.name}</b> — o sistema lê e mostra um resumo para você conferir antes de salvar.</p>
        </div>
      )}

      {analise?.ok && (
        <div className="rounded-lg p-2.5 mt-2 text-[12px]" style={{ background: "var(--surface-3)", border: "1px solid var(--border)" }} data-testid="resumo-arquivo">
          <b>Conferir antes de salvar</b>
          <div className="grid grid-cols-3 gap-1.5 mt-1.5 text-center" data-testid="quadros-arquivo">
            <div className="rounded-lg py-1.5 px-1" style={{ background: "var(--surface-2, #fff)", border: "1px solid var(--border)" }}><b className="block text-[17px] leading-tight">{analise.linhas.length.toLocaleString("pt-BR")}</b><span className="help !text-[10.5px]">telefones válidos</span></div>
            <div className="rounded-lg py-1.5 px-1" style={{ background: "var(--surface-2, #fff)", border: "1px solid var(--border)" }}><b className="block text-[17px] leading-tight">{analise.totalInvalidos.toLocaleString("pt-BR")}</b><span className="help !text-[10.5px]">não importados</span></div>
            <div className="rounded-lg py-1.5 px-1" style={{ background: "var(--surface-2, #fff)", border: "1px solid var(--border)" }}><b className="block text-[13px] leading-tight line-clamp-2" data-testid="tempo-validacao">{estimarImportacao(analise.linhas.length, 0).texto.replace(/ \(conclui.*$/, "")}</b><span className="help !text-[10.5px]">para validar</span></div>
          </div>
          <p className="mt-1.5 rounded-lg px-2 py-1.5" style={{ background: "#fff7e0", border: "1px solid #f0d58a", color: "#7a5a00" }} data-testid="aviso-teste-diario">
            O WhatsApp só deixa testar cerca de <b>{LIMITE_DIARIO_IMPORTACAO.toLocaleString("pt-BR")} números novos por dia</b> em cada número (para não bloquear a sua conta). Os leads com WhatsApp confirmado são liberados aos poucos e o resto continua sozinho nos dias seguintes. Números já testados nos últimos 30 dias não contam.
          </p>
          <ul className="mt-1 space-y-0.5" style={{ color: "var(--muted)" }} data-testid="contagem-arquivo">
            <li>{analise.temCabecalho ? "Cabeçalho encontrado (1ª linha ignorada)" : "Sem cabeçalho"} • {analise.colunas}</li>
            <li><b style={{ color: "var(--text)" }}>{analise.linhas.length.toLocaleString("pt-BR")}</b> com telefone válido (serão testados no WhatsApp)</li>
            {!!analise.contagem?.comVariosTelefones && <li><b style={{ color: "var(--text)" }}>{analise.contagem.comVariosTelefones}</b> {analise.contagem.comVariosTelefones === 1 ? "nome tem" : "nomes têm"} mais de um telefone (os outros ficam como “Nome - Tel 2”)</li>}
            {!!analise.contagem?.dddAplicado && <li><b style={{ color: "var(--text)" }}>{analise.contagem.dddAplicado}</b> {analise.contagem.dddAplicado === 1 ? "número usa" : "números usam"} o DDD {analise.ddd} que você informou</li>}
            {!!analise.contagem?.semNome && <li><b style={{ color: "#8a5a00" }}>{analise.contagem.semNome}</b> sem nome (entram com o nome em branco; dá para editar depois)</li>}
            {analise.totalInvalidos > 0 && <li><b style={{ color: "#9e1d2f" }}>{analise.totalInvalidos}</b> não serão importados:
              {" "}{[analise.contagem?.semTelefone ? `${analise.contagem.semTelefone} sem telefone` : "", analise.contagem?.semDdd ? `${analise.contagem.semDdd} sem DDD` : "", analise.contagem?.fixos ? `${analise.contagem.fixos} fixo${analise.contagem.fixos === 1 ? "" : "s"}` : "", analise.contagem?.invalidos ? `${analise.contagem.invalidos} inválido${analise.contagem.invalidos === 1 ? "" : "s"}` : ""].filter(Boolean).join(" • ")}</li>}
          </ul>
          {!!analise.amostra?.length && (
            <details className="mt-1" data-testid="amostra-arquivo">
              <summary className="cursor-pointer font-bold">Ver como ficaram as primeiras linhas</summary>
              <ul className="mt-1 max-h-[140px] overflow-y-auto">
                {analise.amostra.map((l, i) => <li key={i}>Linha {l.linha} → {l.nome || "(sem nome)"} | {formatarTelefone(l.telefone)}</li>)}
              </ul>
            </details>
          )}
          {analise.invalidos.length > 0 && (
            <details className="mt-1" data-testid="lista-nao-importados">
              <summary className="cursor-pointer font-bold">Ver a lista dos que não serão importados</summary>
              <ul className="mt-1 max-h-[140px] overflow-y-auto">
                {analise.invalidos.map((i, k) => <li key={k}>Linha {i.linha}: {i.nome || "(sem nome)"} — “{i.telefone || "vazio"}” <b>({i.motivo ?? "inválido"})</b></li>)}
              </ul>
              {analise.totalInvalidos > analise.invalidos.length && <p>… e mais {analise.totalInvalidos - analise.invalidos.length}.</p>}
            </details>
          )}
          {/* DDD: vale para TODOS os números que estão sem DDD (decisão #369). Sem informar, eles não entram. */}
          {!!analise.contagem?.semDdd && (
            <div className="mt-2 rounded-lg p-2" style={{ border: "1px dashed var(--primary)" }} data-testid="ddd-arquivo">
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
          <p className="mt-1" style={{ color: "var(--muted)" }}>Repetidos e números de outros usuários da empresa são ignorados ao salvar.</p>
          <div className="flex gap-2 mt-2">
            <button
              className="btn-primary"
              disabled={pendente || semDono || analise.linhas.length === 0}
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
        </div>
      )}

      </>}

      {importacaoId && <ProgressoImportacao key={importacaoId} id={importacaoId} reaberta={reaberta && importacaoId === importacaoRecente} aoFechar={() => setImportacaoId(null)} />}

      {resultado && (
        <div className="rounded-lg p-2.5 mt-2 text-[12px]" role="status" data-testid="resultado-leads" style={{ background: resultado.ok ? "var(--primary-soft)" : "#fff1f1" }}>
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
      <p className="help mt-2">{escolherDono ? "Os leads ficam no espaço do usuário escolhido." : "Os leads salvos ficam apenas no seu espaço."}</p>
    </div>
  );
}
