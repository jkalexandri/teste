"use client";

// Fundo animado do painel do Super Admin (decisão #199): o mesmo fundo do login (circuitos, orbes, partículas e feixes de luz),
// fixo atrás da tela inteira. Só nas telas dos grupos Principal e Sistema do Super Admin. Com "reduzir movimento" o login já desliga os feixes.
import CircuitBackground from "@/components/login/CircuitBackground";

/** `azul`: no tema escuro o fundo usa a variação azul do login (decisão #203); no claro fica verde, como no login. */
export default function FundoCircuitos({ azul = false }: { azul?: boolean }) {
  return (
    <div className={`login-future fundo-circuitos ${azul ? "login-azul" : ""}`} data-variacao={azul ? "azul" : "verde"} aria-hidden="true" data-testid="fundo-circuitos" style={{ position: "fixed", inset: 0, zIndex: 0, pointerEvents: "none" }}>
      <CircuitBackground />
      <span className="login-orb" style={{ width: 420, height: 420, left: "-120px", top: "-100px", background: "rgba(37,211,102,.22)" }} />
      <span className="login-orb" style={{ width: 360, height: 360, right: "8%", top: "28%", background: "rgba(45,212,255,.18)" }} />
      <span className="login-orb" style={{ width: 280, height: 280, left: "38%", bottom: "-110px", background: "rgba(37,211,102,.13)" }} />
      <span className="login-particle" style={{ width: 6, height: 6, left: "18%", top: "22%", background: "#25D366" }} />
      <span className="login-particle" style={{ width: 4, height: 4, left: "42%", top: "14%", background: "#2dd4ff", animationDelay: "1.2s" }} />
      <span className="login-particle" style={{ width: 4, height: 4, right: "12%", top: "18%", background: "#2dd4ff", animationDelay: ".6s" }} />
    </div>
  );
}
