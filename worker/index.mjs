// Ponto de entrada no Cloudflare: /api/* roda o código da loja; o resto é o site estático.
import frete from "./api/frete.mjs";
import checkout from "./api/checkout.mjs";
import avisoPagamento from "./api/aviso-pagamento.mjs";
import painel from "./api/painel.mjs";
import { usarArmazenamento } from "./lib/pedidos.mjs";

const rotas = {
  "/api/frete": frete,
  "/api/checkout": checkout,
  "/api/aviso-pagamento": avisoPagamento,
  "/api/painel": painel,
};

export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url);
    const rota = rotas[pathname.replace(/\/$/, "")];
    if (rota) {
      // As variáveis do painel do Cloudflare chegam em env; o código lê process.env.
      for (const [k, v] of Object.entries(env)) if (typeof v === "string") process.env[k] = v;
      usarArmazenamento(env.PEDIDOS);
      try {
        return await rota(req);
      } catch (e) {
        console.error(e);
        return new Response(JSON.stringify({ erro: "Erro inesperado. Tente de novo." }), { status: 500, headers: { "Content-Type": "application/json; charset=utf-8" } });
      }
    }
    if (pathname.startsWith("/api/")) return new Response("Não encontrado", { status: 404 });
    return env.ASSETS.fetch(req);
  },
};
