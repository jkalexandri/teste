"use client";

// Formulário de Avisos (modelo 7 aprovado — decisão #324): faixa de status, horário de silêncio e um cartão por aviso
// com a mensagem de exemplo. Cada interruptor é um input checkbox (name = campo do usuário).
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { salvarAvisos, testarAviso } from "./actions";
import AtivarCelular from "./AtivarCelular";

type Campo = "avisoQuente" | "avisoAnuncio" | "avisoRespondeu" | "avisoCampanhaInicio" | "avisoCampanhaFim" | "avisoConexao";
const TIPOS: { campo: Campo; icone: string; rotulo: string; exemplo: string; ignoraSilencio?: boolean; novo?: boolean }[] = [
  { campo: "avisoQuente", icone: "🔥", rotulo: "Lead Quente", exemplo: "🔥 Maria Silva é lead Quente." },
  { campo: "avisoAnuncio", icone: "📣", rotulo: "Lead de anúncio", exemplo: "📣 Novo lead do Google Ads: João Souza." },
  { campo: "avisoRespondeu", icone: "💬", rotulo: "Lead respondeu", exemplo: "💬 Ana respondeu: “Quero o preço”." },
  { campo: "avisoCampanhaInicio", icone: "▶️", rotulo: "Início de campanha", exemplo: "▶️ Campanha “Black Friday” iniciada." },
  { campo: "avisoCampanhaFim", icone: "✅", rotulo: "Fim de campanha", exemplo: "✅ Black Friday: 480 enviados, 12 falhas." },
  { campo: "avisoConexao", icone: "🔄", rotulo: "Conexão segura (IP)", exemplo: "🔄 Trocando seu IP. Reconecta em ~3 min.", ignoraSilencio: true, novo: true },
];
type Inicial = {
  numeroAvisos: string; whatsapp: string; avisoCelular: boolean; ultimoAvisoEm: string | null; aparelhos: number;
  silencioAtivo: boolean; silencioDe: string; silencioAte: string;
} & Record<Campo, boolean>;

const chip = (cl: string) => `inline-block rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${cl}`;

export default function FormAvisos({ inicial }: { inicial: Inicial }) {
  const router = useRouter();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const [ligados, setLigados] = useState<Record<Campo, boolean>>({
    avisoQuente: inicial.avisoQuente, avisoAnuncio: inicial.avisoAnuncio, avisoRespondeu: inicial.avisoRespondeu,
    avisoCampanhaInicio: inicial.avisoCampanhaInicio, avisoCampanhaFim: inicial.avisoCampanhaFim, avisoConexao: inicial.avisoConexao,
  });
  const [celular, setCelular] = useState(inicial.avisoCelular);
  const [silencio, setSilencio] = useState(inicial.silencioAtivo);
  // "hoje às 14:35", "ontem às 14:35" ou "05/12 às 14:35" (horário de Brasília)
  const ultimo = (() => {
    if (!inicial.ultimoAvisoEm) return null;
    const d = new Date(inicial.ultimoAvisoEm), agora = new Date();
    const dia = (x: Date) => x.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
    const hm = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
    if (dia(d) === dia(agora)) return `hoje às ${hm}`;
    if (dia(d) === dia(new Date(agora.getTime() - 86400_000))) return `ontem às ${hm}`;
    return `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" })} às ${hm}`;
  })();
  const temNumero = !!(inicial.numeroAvisos || inicial.whatsapp);
  // Número que recebe: o dos avisos ou, em branco, o do cadastro
  const [numero, setNumero] = useState(inicial.numeroAvisos);
  const [editandoNumero, setEditandoNumero] = useState(false);
  const numeroMostrado = numero || inicial.whatsapp;
  const textoCelular = !celular ? "celular (app) desligado" : inicial.aparelhos > 0 ? `celular (app) ativado em ${inicial.aparelhos} aparelho${inicial.aparelhos > 1 ? "s" : ""}` : "celular (app) ligado, nenhum aparelho ativado";

  return (
    <form
      className="mt-3 space-y-3"
      data-testid="form-avisos"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        iniciar(async () => { const r = await salvarAvisos(fd); toast(r.mensagem, r.ok ? "ok" : "erro"); router.refresh(); });
      }}
    >
      {/* Faixa de status + número que recebe (modelo aprovado: info do telefone numa linha, "Alterar número" e "Enviar aviso de teste") */}
      <div className="card p-3" data-testid="status-avisos">
        <div className="flex flex-wrap items-center gap-3">
          <span className="w-2.5 h-2.5 rounded-full" style={{ background: temNumero ? "#0e9f5a" : "#d99a00", boxShadow: `0 0 0 4px ${temNumero ? "#e3f6ec" : "#fff7e0"}` }} />
          <div className="flex-1 min-w-[220px]">
            <b className="text-[14px]">{temNumero ? "Avisos funcionando" : "Cadastre o número que recebe os avisos"}</b>
            <div className="help" data-testid="info-avisos">
              {temNumero ? `Enviando para ${numeroMostrado.replace(/^\+55\s*/, "")}` : "Nenhum número cadastrado"} • {ultimo ? `último aviso ${ultimo}` : "nenhum aviso enviado ainda"} • {textoCelular}
            </div>
          </div>
          <button type="button" className="btn-ghost" data-testid="alterar-numero" onClick={() => setEditandoNumero(!editandoNumero)}>{editandoNumero ? "Fechar" : temNumero ? "Alterar número" : "Cadastrar número"}</button>
          <button type="button" className="btn-ghost" disabled={pendente} onClick={() => iniciar(async () => { const r = await testarAviso(); toast(r.mensagem, r.ok ? "ok" : "erro"); })}>Enviar aviso de teste</button>
        </div>
        <input type="hidden" name="numeroAvisos" value={numero} />
        {editandoNumero && (
          <div className="mt-2 max-w-[320px]">
            <label className="label" htmlFor="numeroAvisos">WhatsApp que recebe os avisos</label>
            <input id="numeroAvisos" className="input" value={numero} onChange={(e) => setNumero(e.target.value)} placeholder={inicial.whatsapp || "(11) 98765-4321"} />
            <p className="help mt-0.5">{inicial.whatsapp ? `Em branco: usa o do cadastro (${inicial.whatsapp}).` : "Informe DDD + número."} </p>
            <button type="submit" className="btn-primary mt-2" disabled={pendente} data-testid="salvar-numero">{pendente ? "Salvando…" : "Salvar número"}</button>
          </div>
        )}
      </div>

      {/* Horário de silêncio */}
      <div className="card p-3 flex flex-wrap items-center gap-3" data-testid="silencio">
        <span className="text-[22px]">🌙</span>
        <div className="flex-1 min-w-[240px]">
          <b className="text-[13px]">Horário de silêncio</b> <span className={chip("bg-[#fff7e0] text-[#8a5a00]")}>NOVO</span>
          <div className="help">Nesse período os avisos de leads e campanhas esperam e chegam juntos quando terminar. Avisos de conexão segura (IP) e de queda do número não esperam. Horário de Brasília.</div>
        </div>
        <input type="checkbox" name="silencioAtivo" className="interruptor" checked={silencio} onChange={(e) => setSilencio(e.target.checked)} aria-label="Ligar horário de silêncio" />
        <span className="help">das</span>
        <input type="time" name="silencioDe" className="input !w-[110px]" defaultValue={inicial.silencioDe} style={silencio ? undefined : { opacity: 0.5 }} />
        <span className="help">até</span>
        <input type="time" name="silencioAte" className="input !w-[110px]" defaultValue={inicial.silencioAte} style={silencio ? undefined : { opacity: 0.5 }} />
      </div>

      {/* Um cartão por aviso */}
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3" data-testid="cartoes-avisos">
        {TIPOS.map((t) => {
          const on = ligados[t.campo];
          return (
            <div key={t.campo} className="card p-3 flex flex-col gap-2" style={on ? undefined : { background: "var(--surface-2, rgba(0,0,0,.04))", boxShadow: "none" }} data-testid={`aviso-${t.campo}`}>
              <div className="flex items-center gap-2">
                <span className="text-[20px]">{t.icone}</span>
                <b className="flex-1 text-[13.5px]">{t.rotulo}</b>
                {t.novo && <span className={chip("bg-[#fff7e0] text-[#8a5a00]")}>NOVO</span>}
                <input type="checkbox" name={t.campo} className="interruptor" checked={on} onChange={(e) => setLigados({ ...ligados, [t.campo]: e.target.checked })} aria-label={t.rotulo} />
              </div>
              <div className="rounded-[4px_12px_12px_12px] px-2.5 py-2 text-[12px]" style={{ background: "#e7f6dd", border: "1px solid #cfe8c2", color: "#1b2b20", opacity: on ? 1 : 0.45 }}>{t.exemplo}</div>
              <div className="flex flex-wrap gap-1.5">
                {on ? (
                  <>
                    <span className={chip("bg-[#e3f6ec] text-[#087a44]")}>WhatsApp</span>
                    {celular && <span className={chip("bg-[#e8f0ff] text-[#1f4fb4]")}>App</span>}
                    {silencio && <span className={chip("bg-[#eef2f0] text-[#51615a]")}>{t.ignoraSilencio ? "Ignora o silêncio" : "Espera o silêncio"}</span>}
                  </>
                ) : <span className={chip("bg-[#eef2f0] text-[#51615a]")}>Desligado</span>}
              </div>
            </div>
          );
        })}
      </div>

      {/* Notificações no celular (app — decisão #99) */}
      <div className="card p-3">
        <label className="flex items-start gap-3 cursor-pointer">
          <input type="checkbox" name="avisoCelular" className="interruptor mt-0.5" checked={celular} onChange={(e) => setCelular(e.target.checked)} />
          <span><b className="text-[13px]">Receber também no celular (app)</b><span className="help block">Os mesmos avisos chegam como notificação do FilaPro Leads nos aparelhos ativados abaixo.</span></span>
        </label>
        <AtivarCelular />
      </div>

      <p className="help">Os avisos de leads, quando vêm muitos juntos, viram um resumo: o primeiro chega na hora e os seguintes, em até 10 minutos, chegam juntos. Os avisos de início e de fim de campanha chegam na hora (fora do horário de silêncio).</p>
      <div className="flex justify-end gap-2 pb-24">
        <button type="submit" className="btn-primary" disabled={pendente}>{pendente ? "Salvando…" : "Salvar"}</button>
      </div>
    </form>
  );
}
