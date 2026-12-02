"use client";

// "Prévia real" do passo Antibloqueio (decisão #234): dois balões de WhatsApp mostrando COMO O LEAD RECEBE a mensagem, com a linha em
// branco, o carimbo de data e hora (camada 13) e a frase de cancelamento (camada 14). O texto é montado pela MESMA função do envio
// (`montarMensagem`), com as opções escolhidas nesta tela; por isso o que aparece aqui é o que sai de verdade.
// Usa até 2 primeiros nomes de leads do próprio usuário; sem leads, os exemplos Maria e João.
import { useMemo } from "react";
import { montarMensagem, saudacao } from "@filapro/db/src/envio";
import { aplicarLink, MARCADOR_LINK } from "@filapro/db/src/midia";
import { dividirEmDuas, podeQuebrar, type Versao } from "@filapro/db/src/versoes";
import { formatoWhatsapp } from "./formato-whatsapp";

type Dados = { mensagem: string; versoes: Versao[]; variarVersoes: boolean; variarEstrutura: boolean; descadastro: boolean; textoDescadastro: string; incluirDataHora: boolean };

export default function PreviaReal({ d, amostra, imagens = [], links = [] }: { d: Dados; amostra: string[]; /** Imagens que alternam (Camada 6): cada exemplo mostra uma diferente */ imagens?: { id: string; nome: string }[]; /** Links da Camada 6: cada exemplo mostra um diferente no lugar do {link} */ links?: string[] }) {
  const nomes = amostra.length ? amostra : ["Maria", "João"];
  const usaLeadsReais = amostra.length > 0;
  const agora = useMemo(() => new Date(), []);
  const principal = d.mensagem.trim();
  const versao1 = d.variarVersoes ? d.versoes.find((v) => v.texto.trim())?.texto ?? "" : "";
  // Cada balão usa um sorteio diferente, para mostrar que o carimbo e a frase de cancelamento mudam de uma mensagem para outra
  const balao = (texto: string, nome: string, sorteio: number, origem = "") =>
    montarMensagem(texto, { nome, origem, saudacao: saudacao(sorteio * 3, agora.getHours() * 60), descadastro: d.descadastro, textoDescadastro: d.textoDescadastro, incluirDataHora: d.incluirDataHora, quando: agora, sorteioCarimbo: sorteio, sorteioDescadastro: sorteio });
  // 2º exemplo: com a Camada 2 ligada e um texto que pode ser quebrado, mostra o "Quebrado em 2" (duas mensagens seguidas: a data e hora
  // e o cancelamento vão na segunda). Senão, a versão 1 (Camada 1) ou a principal de novo, com outro carimbo e outra frase.
  const corte = d.variarEstrutura && podeQuebrar(principal) ? dividirEmDuas(principal) : null;
  const nome2 = nomes[1] ?? nomes[0]!;
  // {origem} (Camada 7): o 1º exemplo mostra um lead de anúncio e o 2º um lead sem anúncio, onde o trecho some
  const usaOrigem = /\{origem\}/i.test([principal, ...d.versoes.map((v) => v.texto)].join(" "));
  // {link} vira o link do exemplo (o 1º e o 2º, alternando); sem links cadastrados, o marcador fica visível para o usuário notar
  const comLink = (t: string, i: number) => (links.length ? aplicarLink(t, links[i % links.length]!) : t);
  const itens: { rotulo: string; textos: string[]; imagem?: { id: string; nome: string } }[] = principal
    ? [
        { rotulo: `Mensagem para “${nomes[0]}” — Principal${usaOrigem ? " (exemplo de lead vindo de anúncio do Facebook)" : ""}`, textos: [comLink(balao(principal, nomes[0]!, 0.1, usaOrigem ? "Facebook" : ""), 0)], imagem: imagens[0] },
        corte
          ? {
              rotulo: `Mensagem para “${nome2}” — Quebrado em 2 (espera de 4 a 8 s)`,
              imagem: imagens[1] ?? imagens[0],
              textos: [
                comLink(montarMensagem(corte[0], { nome: nome2, saudacao: saudacao(1.5, agora.getHours() * 60), descadastro: false, textoDescadastro: "", incluirDataHora: false, quando: agora }), 1),
                comLink(montarMensagem(corte[1], { nome: nome2, saudacao: saudacao(1.5, agora.getHours() * 60), descadastro: d.descadastro, textoDescadastro: d.textoDescadastro, incluirDataHora: d.incluirDataHora, quando: agora, sorteioCarimbo: 0.5, sorteioDescadastro: 0.5 }), 1),
              ],
            }
          : { rotulo: `Mensagem para “${nome2}” — ${versao1 ? "Versão 1" : "Principal"}`, textos: [comLink(balao(versao1 || principal, nome2, 0.5), 1)], imagem: imagens[1] ?? imagens[0] },
      ]
    : [];
  return (
    <div className="card p-4 sm:p-5" data-testid="previa-real">
      <span className="chip" style={{ background: "#6b7a73", color: "#fff", fontSize: 10, letterSpacing: ".06em" }}>PRÉVIA REAL</span>
      <h2 className="font-display font-bold text-[15px] mt-1.5">Como o lead recebe <span className="text-[12px] font-semibold" style={{ color: "var(--muted)" }}>— camadas 2, 6, 13 e 14</span></h2>
      {itens.length === 0 ? (
        <p className="text-[12px] mt-2" style={{ color: "var(--muted)" }} data-testid="previa-real-vazia">Escreva a mensagem principal no passo Mensagem para ver aqui como o lead vai receber.</p>
      ) : (
        <div className="grid md:grid-cols-2 gap-3 mt-2">
          {itens.map((x, i) => (
            <div key={i} data-testid="previa-real-balao">
              <div className="text-[11px] mb-1" style={{ color: "var(--muted)" }}>{x.rotulo}</div>
              <div className="flex flex-col gap-1.5">
                {x.imagem && (
                  // A imagem vai junto com a 1ª mensagem; o texto é a legenda (Camada 6)
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/arquivos/${x.imagem.id}`} alt={x.imagem.nome} className="rounded-xl w-full max-h-[140px] object-cover" data-testid="previa-real-imagem" />
                )}
                {x.textos.map((t, k) => (
                  <div key={k} className="rounded-xl p-3 text-[13px] leading-snug" style={{ background: "#dcf8c6", color: "#13221a", whiteSpace: "pre-wrap", border: "1px solid #c5e8ad" }} data-testid="previa-real-mensagem" suppressHydrationWarning>
                    {formatoWhatsapp(t)}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="text-[11px] mt-2" style={{ color: "var(--muted)" }}>
        A linha em branco aparece de verdade. {usaLeadsReais ? "Os nomes são de leads da sua lista." : "Exemplo com nomes fictícios (você ainda não tem leads)."} O sistema não acrescenta o nome da plataforma ao texto que o lead recebe.
      </p>
    </div>
  );
}
