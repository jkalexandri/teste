"use client";

// Botão "+ Adicionar" do título da tela de Leads no celular: pede para a gaveta de cadastro abrir (a gaveta continua nunca abrindo sozinha).
import { Plus } from "@/components/icons";

export default function BotaoAdicionarCelular() {
  return (
    <button type="button" className="btn-primary lg:hidden !py-2 !px-3.5 shrink-0" data-testid="abrir-adicionar-celular" onClick={() => window.dispatchEvent(new Event("filapro:abrir-adicionar"))}>
      <Plus size={15} /> Adicionar
    </button>
  );
}
