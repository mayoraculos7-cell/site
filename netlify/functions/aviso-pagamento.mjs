// Recebe o aviso do Mercado Pago, confere o pagamento direto na API dele
// e, se estiver aprovado, marca o pedido como "em preparação" e manda os e-mails.
import { lerPedido, salvarPedido, mensagem, emailLoja, enviarEmail } from "../lib/pedidos.mjs";

const FORMAS = { pix: "Pix", credit_card: "Cartão de crédito", debit_card: "Cartão de débito", ticket: "Boleto", account_money: "Saldo Mercado Pago" };

export default async (req) => {
  const url = new URL(req.url);
  let corpo = {};
  try { corpo = await req.json(); } catch {}
  const tipo = url.searchParams.get("type") || url.searchParams.get("topic") || corpo.type || corpo.topic;
  const idPagamento = url.searchParams.get("data.id") || url.searchParams.get("id") || corpo?.data?.id;
  if (tipo !== "payment" || !/^\d+$/.test(String(idPagamento || ""))) return new Response("ignorado", { status: 200 });

  // Nunca confia no conteúdo do aviso: busca o pagamento no próprio Mercado Pago.
  const r = await fetch(`https://api.mercadopago.com/v1/payments/${idPagamento}`, {
    headers: { Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}` },
  });
  if (!r.ok) return new Response("erro ao consultar pagamento", { status: 502 });
  const pg = await r.json();
  const pedido = await lerPedido(pg.external_reference);
  if (!pedido) return new Response("pedido não encontrado", { status: 200 });

  if (pg.status === "approved" && pedido.status === "aguardando_pagamento") {
    const pago = Math.round(Number(pg.transaction_amount) * 100) / 100;
    pedido.status = "em_preparacao";
    pedido.historico.push({ status: "em_preparacao", em: new Date().toISOString() });
    pedido.pagamento = { id: pg.id, forma: FORMAS[pg.payment_type_id] || FORMAS[pg.payment_method_id] || pg.payment_method_id, valor: pago };
    if (Math.abs(pago - pedido.total) > 0.05) pedido.alerta = `Valor pago (${pago}) diferente do total do pedido (${pedido.total}). Confira no Mercado Pago.`;
    await salvarPedido(pedido);
    const avisoLoja = process.env.LOJA_EMAIL || "mayoraculos7@gmail.com";
    await enviarEmail(avisoLoja, "Mayoráculos7", emailLoja(pedido));
    await enviarEmail(pedido.cliente.email, pedido.cliente.nome, mensagem(pedido, "em_preparacao"));
  } else if (["cancelled", "rejected", "refunded", "charged_back"].includes(pg.status) && pedido.status === "aguardando_pagamento") {
    pedido.pagamento = { id: pg.id, situacao: pg.status };
    await salvarPedido(pedido);
  } else if (["refunded", "charged_back"].includes(pg.status) && pedido.status !== "cancelado") {
    pedido.status = "cancelado";
    pedido.historico.push({ status: "cancelado", em: new Date().toISOString(), motivo: pg.status });
    await salvarPedido(pedido);
  }
  return new Response("ok", { status: 200 });
};
