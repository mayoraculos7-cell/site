// Painel de pedidos: lista os pedidos e muda o status (com e-mail para a cliente).
// Protegido pela senha da variável PAINEL_SENHA.
import { timingSafeEqual, createHash } from "node:crypto";
import { resposta } from "../lib/loja.mjs";
import { listarPedidos, lerPedido, salvarPedido, mensagem, enviarEmail, STATUS } from "../lib/pedidos.mjs";

const hash = (t) => createHash("sha256").update(String(t)).digest();
function autorizado(req) {
  const senha = process.env.PAINEL_SENHA;
  if (!senha || senha.length < 8) return false;
  return timingSafeEqual(hash(req.headers.get("x-senha") || ""), hash(senha));
}

const zap = (p, texto) => `https://wa.me/55${String(p.cliente.telefone).replace(/\D/g, "").replace(/^55/, "")}?text=${encodeURIComponent(texto)}`;

export default async (req) => {
  if (!autorizado(req)) {
    await new Promise((r) => setTimeout(r, 1200));
    return resposta(401, { erro: process.env.PAINEL_SENHA ? "Senha incorreta." : "Defina a variável PAINEL_SENHA no Netlify (mínimo 8 caracteres)." });
  }
  if (req.method === "GET") {
    const pedidos = (await listarPedidos()).map((p) => {
      const m = mensagem(p, p.status);
      return { ...p, statusNome: STATUS[p.status], whatsapp: m ? zap(p, m.whatsapp) : zap(p, `Oi, ${p.cliente.nome.split(" ")[0]}! Aqui é da Mayoráculos7 ✨`) };
    });
    return resposta(200, { pedidos });
  }
  if (req.method === "POST") {
    const { pedido: id, acao, rastreio, envio, link, avisar = true } = await req.json();
    const p = await lerPedido(String(id));
    if (!p) return resposta(404, { erro: "Pedido não encontrado." });
    if (!["em_preparacao", "enviado", "entregue", "cancelado"].includes(acao)) return resposta(400, { erro: "Ação inválida." });
    if (acao === "enviado") {
      const porMotoboy = envio === "motoboy" || (!envio && p.frete.id === "motoboy");
      if (porMotoboy) {
        const url = String(link || "").trim();
        if (url && (!/^https:\/\/[^\s<>"]+$/.test(url) || url.length > 500)) return resposta(400, { erro: "O link de acompanhamento precisa começar com https://" });
        p.envio = "motoboy";
        p.linkEntrega = url || null;
        delete p.rastreio;
      } else {
        const codigo = String(rastreio || "").trim().toUpperCase();
        if (codigo && !/^[A-Z0-9-]{6,40}$/.test(codigo)) return resposta(400, { erro: "Esse código de rastreio parece incompleto." });
        if (!codigo && avisar) return resposta(400, { erro: "Cole o código de rastreio, ou desmarque \"Avisar a cliente\"." });
        p.envio = "transportadora";
        if (codigo) p.rastreio = codigo; else delete p.rastreio;
        delete p.linkEntrega;
      }
    }
    p.status = acao;
    p.historico.push({ status: acao, em: new Date().toISOString() });
    await salvarPedido(p);
    const m = mensagem(p, acao);
    const enviado = m && avisar ? await enviarEmail(p.cliente.email, p.cliente.nome, m) : false;
    return resposta(200, { ok: true, avisou: Boolean(avisar), emailEnviado: enviado, whatsapp: m ? zap(p, m.whatsapp) : null });
  }
  return resposta(405, { erro: "Método não permitido." });
};
