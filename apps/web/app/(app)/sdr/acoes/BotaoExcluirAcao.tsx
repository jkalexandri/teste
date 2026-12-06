"use client";

// Excluir Ação iniciada (decisão #315). Sem leads: confirmação simples. Com leads: popup informa, pede a Ação de destino (Listbox),
// confirma ("Tem certeza?") e transfere os leads na hora. Telefone repetido no destino: avisa e só descarta com nova confirmação.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import ListboxAcao, { type OpcaoAcao } from "@/components/app/ListboxAcao";
import { excluirAcao } from "./mover";

export default function BotaoExcluirAcao({ id, nome, leads, destinos }: { id: string; nome: string; leads: number; destinos: OpcaoAcao[] }) {
  const toast = useToast();
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [destino, setDestino] = useState("");
  const [etapa, setEtapa] = useState<"escolher" | "certeza" | "duplicados">("escolher");
  const [dups, setDups] = useState(0);
  const [ocupado, setOcupado] = useState(false);
  const opcoes = destinos.filter((d) => d.id !== id);
  const nomeDestino = opcoes.find((o) => o.id === destino)?.nome ?? "";

  function fechar() { setAberto(false); setDestino(""); setEtapa("escolher"); setDups(0); }
  async function executar(descartar: boolean) {
    setOcupado(true);
    const r = await excluirAcao(id, leads ? destino : null, descartar);
    setOcupado(false);
    if (r.precisaConfirmar) { setDups(r.duplicados ?? 0); setEtapa("duplicados"); return; }
    toast(r.mensagem, r.ok ? "ok" : "erro");
    if (r.ok) { fechar(); router.refresh(); } else setEtapa("escolher");
  }

  return (
    <>
      <button className="btn-ghost" onClick={() => setAberto(true)} data-testid="excluir-acao">Excluir</button>
      {aberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3" style={{ background: "rgba(10,20,15,.55)" }} role="dialog" aria-modal="true" aria-label="Excluir Ação" data-testid="popup-excluir-acao">
          <div className="card p-5 w-full max-w-[540px]">
            <h2 className="font-display font-extrabold text-[18px]">Excluir a Ação “{nome}”?</h2>
            {leads === 0 ? (
              <>
                <p className="help mt-2">Esta Ação não tem leads. Ao excluir, ela some da lista. Não dá para desfazer.</p>
                <div className="flex justify-end gap-2 mt-4">
                  <button className="btn-ghost" onClick={fechar}>Cancelar</button>
                  <button className="btn-primary !bg-[#d92d20]" disabled={ocupado} onClick={() => executar(false)} data-testid="confirmar-excluir">{ocupado ? "Excluindo…" : "Excluir Ação"}</button>
                </div>
              </>
            ) : etapa === "escolher" ? (
              <>
                <p className="mt-3 rounded-lg p-3 text-[13px]" style={{ background: "#fff3f2", border: "1px solid #f4c7c3" }}><b>Esta Ação tem {leads} lead{leads > 1 ? "s" : ""}.</b> Ao excluir, {leads > 1 ? "os leads são transferidos" : "o lead é transferido"} <b>imediatamente</b> para a Ação que você escolher abaixo, com histórico e status. Depois disso não dá para desfazer.</p>
                <label className="label mt-3 block">Transferir para a Ação</label>
                <ListboxAcao opcoes={opcoes} valor={destino} onChange={setDestino} vazio="— escolha a Ação de destino —" testid="destino-excluir" />
                <div className="flex justify-end gap-2 mt-4">
                  <button className="btn-ghost" onClick={fechar}>Cancelar</button>
                  <button className="btn-primary !bg-[#d92d20]" disabled={!destino} onClick={() => setEtapa("certeza")} data-testid="transferir-e-excluir">Transferir {leads} lead{leads > 1 ? "s" : ""} e excluir</button>
                </div>
              </>
            ) : etapa === "certeza" ? (
              <>
                <p className="mt-3 text-[13.5px]"><b>Tem certeza?</b> A Ação “{nome}” será excluída e {leads} lead{leads > 1 ? "s" : ""} {leads > 1 ? "vão" : "vai"} agora para “{nomeDestino}”.</p>
                <div className="flex justify-end gap-2 mt-4">
                  <button className="btn-ghost" onClick={() => setEtapa("escolher")}>Voltar</button>
                  <button className="btn-primary !bg-[#d92d20]" disabled={ocupado} onClick={() => executar(false)} data-testid="certeza-excluir">{ocupado ? "Transferindo…" : "Sim, transferir e excluir"}</button>
                </div>
              </>
            ) : (
              <>
                <p className="mt-3 rounded-lg p-3 text-[13px]" style={{ background: "#fff7e0", border: "1px solid #f0d98a" }}><b>{dups} lead{dups > 1 ? "s" : ""} já existe{dups > 1 ? "m" : ""} em “{nomeDestino}”</b> (mesmo telefone) e {dups > 1 ? "serão descartados" : "será descartado"}. Os demais são transferidos.</p>
                <div className="flex justify-end gap-2 mt-4">
                  <button className="btn-ghost" onClick={fechar}>Cancelar</button>
                  <button className="btn-primary !bg-[#d92d20]" disabled={ocupado} onClick={() => executar(true)} data-testid="descartar-excluir">{ocupado ? "Transferindo…" : "Descartar repetidos e excluir"}</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
