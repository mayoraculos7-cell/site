// Pedidos: guardados no Cloudflare KV, e-mails pelo Brevo e textos de aviso.
let kv = null;
export function usarArmazenamento(binding) { kv = binding; }

export const STATUS = {
  aguardando_pagamento: "Aguardando pagamento",
  em_preparacao: "Em preparação",
  enviado: "Enviado",
  entregue: "Entregue",
  cancelado: "Cancelado",
};

function loja() {
  if (!kv) throw new Error("Armazenamento de pedidos não configurado.");
  return kv;
}

export async function salvarPedido(p) {
  await loja().put(p.id, JSON.stringify(p), { metadata: { status: p.status } });
  return p;
}

export async function lerPedido(id) {
  if (!/^M7-[A-Z0-9]+$/.test(String(id))) return null;
  return loja().get(String(id), { type: "json" });
}

export async function listarPedidos() {
  const s = loja();
  const chaves = [];
  let cursor;
  do {
    const r = await s.list({ prefix: "M7-", cursor });
    chaves.push(...r.keys.map((k) => k.name));
    cursor = r.list_complete ? null : r.cursor;
  } while (cursor);
  const todos = await Promise.all(chaves.map((k) => s.get(k, { type: "json" })));
  return todos.filter(Boolean).sort((a, b) => (b.criado || "").localeCompare(a.criado || ""));
}

const brl = (n) => `R$ ${Number(n).toFixed(2).replace(".", ",")}`;
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const site = () => process.env.SITE_URL || "https://mayoraculos7.com.br";
const primeiroNome = (p) => String(p.cliente.nome).trim().split(/\s+/)[0];
export const linkRastreio = (codigo) => `https://www.melhorrastreio.com.br/rastreio/${encodeURIComponent(codigo)}`;
export const ehMotoboy = (p) => p.frete?.id === "motoboy";
// Como o pedido saiu de fato (a loja pode mandar de motoboy mesmo quando a cliente escolheu transportadora).
export const saiuDeMotoboy = (p) => p.envio === "motoboy" || (!p.envio && ehMotoboy(p));

export function enderecoTexto(c) {
  return `${c.rua}, ${c.numero}${c.complemento ? ` (${c.complemento})` : ""} - ${c.bairro}, ${c.cidade}/${c.uf} - CEP ${c.cep}`;
}

function listaItens(p) {
  const linhas = p.itens.map((i) => `<tr><td style="padding:6px 0">${i.qtd}× ${esc(i.nome)}</td><td style="padding:6px 0;text-align:right">${brl(i.preco * i.qtd)}</td></tr>`).join("");
  return `<table style="width:100%;border-collapse:collapse;font-size:15px">${linhas}
    <tr><td style="padding:6px 0;border-top:1px solid #d6c9ff">Frete: ${esc(p.frete.nome)}</td><td style="padding:6px 0;border-top:1px solid #d6c9ff;text-align:right">${brl(p.frete.preco)}</td></tr>
    <tr><td style="padding:6px 0;font-weight:bold">Total</td><td style="padding:6px 0;text-align:right;font-weight:bold">${brl(p.total)}</td></tr></table>`;
}

function moldura(titulo, corpo) {
  return `<!doctype html><html><body style="margin:0;background:#eae0ff;font-family:Arial,Helvetica,sans-serif;color:#170A2E">
  <div style="max-width:560px;margin:0 auto;padding:28px 20px">
    <div style="background:#170A2E;color:#eae0ff;border-radius:16px 16px 0 0;padding:22px 24px;text-align:center">
      <img src="${site()}/assets/logo-dourado.png" alt="Mayoráculos7" width="96" style="display:block;margin:0 auto 10px">
      <div style="font-family:Georgia,serif;font-size:24px;letter-spacing:1px;text-transform:uppercase">${titulo}</div>
    </div>
    <div style="background:#ffffff;border-radius:0 0 16px 16px;padding:24px;font-size:15px;line-height:1.55">${corpo}
      <p style="margin-top:24px;font-size:13px;color:#413459">Alguma dúvida? Responda este e-mail ou fale com a gente no WhatsApp (11) 92132-3369.</p>
    </div>
  </div></body></html>`;
}

// Textos de cada etapa, para o e-mail da cliente e para a mensagem de WhatsApp.
export function mensagem(p, etapa) {
  const nome = esc(primeiroNome(p));
  const id = esc(p.id);
  if (etapa === "em_preparacao") {
    return {
      assunto: `Recebemos seu pedido ${p.id} ✨`,
      html: moldura("Pedido confirmado", `<p>Oi, ${nome}! Seu pagamento foi aprovado e o pedido <b>${id}</b> já está em preparação.</p>
        <p>${ehMotoboy(p) ? "Ele sai com o motoboy em até 2 dias úteis, e a gente te avisa quando sair." : "A gente posta em até 2 dias úteis e te manda o código de rastreio por aqui."}</p>
        ${listaItens(p)}
        <p style="margin-top:16px"><b>Entrega:</b><br>${esc(enderecoTexto(p.cliente))}</p>`),
      whatsapp: `Oi, ${primeiroNome(p)}! Aqui é da Mayoráculos7 ✨ Recebemos seu pedido e ele já está em preparação. Logo te mandaremos atualizações!\n\nObrigada pela sua compra 💜`,
    };
  }
  if (etapa === "enviado") {
    if (saiuDeMotoboy(p)) {
      const acompanhar = p.linkEntrega
        ? `<p style="text-align:center;margin:22px 0 6px"><a href="${esc(p.linkEntrega)}" target="_blank" rel="noopener" style="background:#170A2E;color:#eae0ff;text-decoration:none;padding:12px 22px;border-radius:999px;display:inline-block">Acompanhar o motoboy</a></p>
          <p style="text-align:center;font-size:13px;color:#413459;margin:0">Se o botão não abrir, copie este link: ${esc(p.linkEntrega)}</p>`
        : "";
      return {
        assunto: `Seu pedido ${p.id} saiu para entrega 🛵`,
        html: moldura("Saiu para entrega", `<p>Oi, ${nome}! Seu pedido <b>${id}</b> saiu com o motoboy e chega hoje no endereço:</p><p>${esc(enderecoTexto(p.cliente))}</p>${acompanhar}`),
        whatsapp: `Oi, ${primeiroNome(p)}! Seu pedido ${p.id} da Mayoráculos7 saiu com o motoboy e chega hoje 🛵✨` + (p.linkEntrega ? `\nAcompanhe a entrega por aqui: ${p.linkEntrega}` : ""),
      };
    }
    const link = linkRastreio(p.rastreio);
    return {
      assunto: `Seu pedido ${p.id} está a caminho 📦`,
      html: moldura("A caminho", `<p>Oi, ${nome}! Seu pedido <b>${id}</b> foi postado.</p>
        <p>Código de rastreio: <b>${esc(p.rastreio)}</b></p>
        <p style="text-align:center;margin:22px 0"><a href="${link}" target="_blank" rel="noopener" style="background:#170A2E;color:#eae0ff;text-decoration:none;padding:12px 22px;border-radius:999px;display:inline-block">Acompanhar a entrega</a></p>
        <p style="font-size:13px;color:#413459">Se o botão não abrir, acesse <b>melhorrastreio.com.br</b> e digite o código acima. O rastreio pode levar até 1 dia útil para começar a mostrar as atualizações.</p>`),
      whatsapp: `Oi, ${primeiroNome(p)}! Seu pedido ${p.id} da Mayoráculos7 foi postado 📦 Código de rastreio: ${p.rastreio}\nAcompanhe aqui: ${link}`,
    };
  }
  if (etapa === "entregue") {
    return {
      assunto: `Seu pedido ${p.id} chegou 💜`,
      html: moldura("Chegou", `<p>Oi, ${nome}! Seu pedido <b>${id}</b> foi entregue.</p>
        <p>Que essa energia te acompanhe. Na página <a href="${site()}/como-usar/" style="color:#413459">Como usar</a> tem o passo a passo de cada produto.</p>
        <p>Se puder, mostra pra gente como ficou e marca <a href="https://instagram.com/loja.mayoraculos7" style="color:#413459">@loja.mayoraculos7</a> no Instagram.</p>`),
      whatsapp: `Oi, ${primeiroNome(p)}! Vimos que seu pedido ${p.id} chegou 💜 Qualquer dúvida sobre como usar, é só chamar. E se puder, marca @loja.mayoraculos7 no Instagram!`,
    };
  }
  return null;
}

export function emailLoja(p) {
  const c = p.cliente;
  const zap = `https://wa.me/55${String(c.telefone).replace(/\D/g, "").replace(/^55/, "")}`;
  return {
    assunto: `🛍️ Novo pedido ${p.id} · ${brl(p.total)} · ${ehMotoboy(p) ? "MOTOBOY" : p.frete.nome}`,
    html: moldura("Novo pedido pago", `<p><b>${esc(p.id)}</b> · pago com ${esc(p.pagamento?.forma || "Mercado Pago")}</p>
      ${listaItens(p)}
      <p style="margin-top:16px"><b>Cliente:</b> ${esc(c.nome)}<br>CPF: ${esc(c.cpf)}<br>E-mail: ${esc(c.email)}<br>WhatsApp: <a href="${zap}">${esc(c.telefone)}</a></p>
      <p><b>Entregar em:</b><br>${esc(enderecoTexto(c))}</p>
      <p><b>Frete escolhido:</b> ${esc(p.frete.nome)} (${esc(p.frete.prazo)})</p>
      <p style="text-align:center;margin:22px 0 6px"><a href="${site()}/painel/" target="_blank" rel="noopener" style="background:#170A2E;color:#eae0ff;text-decoration:none;padding:12px 22px;border-radius:999px;display:inline-block">Abrir o painel de pedidos</a></p>
      <p style="text-align:center;font-size:13px;color:#413459;margin:0">Se o botão não abrir, digite no navegador: <b>${esc(site().replace(/^https?:\/\//, ""))}/painel</b></p>`),
  };
}

export async function enviarEmail(para, nome, { assunto, html }) {
  const chave = process.env.BREVO_API_KEY;
  if (!chave) { console.warn("BREVO_API_KEY não configurada; e-mail não enviado:", assunto); return false; }
  const remetente = process.env.EMAIL_REMETENTE || "contato@mayoraculos7.com.br";
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", "api-key": chave },
    body: JSON.stringify({
      sender: { name: "Mayoráculos7", email: remetente },
      replyTo: { email: remetente, name: "Mayoráculos7" },
      to: [{ email: para, name: nome || para }],
      subject: assunto,
      htmlContent: html,
    }),
  });
  if (!r.ok) console.error("Brevo recusou o e-mail:", r.status, await r.text());
  return r.ok;
}
