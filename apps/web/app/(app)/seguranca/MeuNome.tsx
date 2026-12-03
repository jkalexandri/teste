"use client";

// O usuário altera o próprio nome (qualquer perfil).
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { alterarMeuNome } from "./actions";

export default function MeuNome({ nome }: { nome: string }) {
  const toast = useToast();
  const router = useRouter();
  const [valor, setValor] = useState(nome);
  const [ocupado, setOcupado] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    const r = await alterarMeuNome(valor);
    setOcupado(false);
    toast(r.mensagem, r.ok ? "ok" : "erro");
    if (r.ok) router.refresh();
  }

  return (
    <form onSubmit={salvar} data-testid="meu-nome">
      <h2 className="font-display font-bold text-[15px]">Seu nome</h2>
      <p className="help">É o nome que aparece para você e para a sua equipe. O e-mail de acesso não muda.</p>
      <div className="flex flex-wrap gap-2 mt-2 items-end">
        <div className="flex-1 min-w-[220px]">
          <label className="label" htmlFor="meu-nome-campo">Nome</label>
          <input id="meu-nome-campo" className="input" value={valor} maxLength={80} onChange={(e) => setValor(e.target.value)} autoComplete="name" />
        </div>
        <button className="btn-primary" type="submit" disabled={ocupado || valor.trim() === nome}>{ocupado ? "Salvando…" : "Salvar nome"}</button>
      </div>
    </form>
  );
}
