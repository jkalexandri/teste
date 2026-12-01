"use client";

// Envolve a criação de campanha (decisão #220). O salvamento automático cria o rascunho e passa a URL para ?editar=<id>;
// o servidor devolve então esse mesmo rascunho. Aqui a tela só recomeça (remonta) quando o servidor trouxer OUTRO rascunho
// (ou nenhum, ex.: clicou em "Nova") — nunca por causa do rascunho que ela mesma acabou de criar. Assim nada digitado se perde.
import { useEffect, useRef, useState, type ComponentProps } from "react";
import NovaCampanha from "./NovaCampanha";

type Props = Omit<ComponentProps<typeof NovaCampanha>, "aoCriar">;

export default function NovaCampanhaRaiz(props: Props) {
  const [instancia, setInstancia] = useState(0);
  const idServidor = props.rascunho?.id ?? null;
  const idEmEdicao = useRef<string | null>(idServidor);
  useEffect(() => {
    if (idServidor !== idEmEdicao.current) { idEmEdicao.current = idServidor; setInstancia((i) => i + 1); }
  }, [idServidor]);
  return <NovaCampanha key={instancia} {...props} aoCriar={(id) => { idEmEdicao.current = id; }} />;
}
