(function () {
  const CHAVE = 'm7carrinho';
  const produtos = window.PRODUTOS || [];
  const porSlug = Object.fromEntries(produtos.map((p) => [p.slug, p]));
  const brl = (v) => 'R$ ' + Number(v).toFixed(2).replace('.', ',');
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));

  // ---------- carrinho ----------
  const ler = () => { try { return JSON.parse(localStorage.getItem(CHAVE)) || []; } catch (e) { return []; } };
  const salvar = (itens) => { try { localStorage.setItem(CHAVE, JSON.stringify(itens)); } catch (e) {} atualizarContador(); };
  function atualizarContador() {
    const n = ler().reduce((s, i) => s + i.qtd, 0);
    $$('[data-contador]').forEach((el) => { el.textContent = n; el.hidden = n === 0; });
  }
  function adicionar(slug, variante, qtd) {
    const itens = ler();
    const achado = itens.find((i) => i.slug === slug && i.variante === variante);
    if (achado) achado.qtd += qtd; else itens.push({ slug, variante, qtd });
    salvar(itens);
    avisar('Adicionado ao carrinho');
  }
  function avisar(msg) {
    const t = $('[data-toast]'); if (!t) return;
    t.textContent = msg; t.classList.add('visivel');
    clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('visivel'), 2200);
  }

  // ---------- menu ----------
  const botaoMenu = $('[data-abrir-menu]');
  if (botaoMenu) botaoMenu.addEventListener('click', () => {
    const m = $('[data-menu]'); m.hidden = !m.hidden;
    botaoMenu.setAttribute('aria-expanded', String(!m.hidden));
  });

  // ---------- pesquisa ----------
  const norm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const indice = produtos.filter((p) => p.ativo).map((p) => ({
    p,
    nome: norm(p.nome),
    resto: norm([p.categoria, p.descricao, (p.intencoes || []).join(' ').replace(/-/g, ' '), (p.variantes || []).map((v) => v.nome + ' ' + v.tamanho).join(' '), (p.contem || []).join(' ')].join(' ')),
  }));
  // Devolve os produtos que batem com todas as palavras, os mais relevantes primeiro.
  function buscar(texto) {
    const termos = norm(texto).trim().split(/\s+/).filter(Boolean)
      .map((t) => (t.length > 4 && t.endsWith('s') ? t.slice(0, -1) : t)); // "sabonetes" acha "sabonete"
    if (!termos.length) return [];
    return indice.map((it) => {
      let pts = 0;
      for (const t of termos) {
        if (it.nome.includes(t)) pts += it.nome.startsWith(t) ? 4 : 3;
        else if (it.resto.includes(t)) pts += 1;
        else return null;
      }
      return { it, pts };
    }).filter(Boolean).sort((a, b) => b.pts - a.pts);
  }

  const busca = $('[data-busca]');
  if (busca) {
    const campo = $('[data-campo-busca]', busca);
    const caixaRes = $('[data-resultados]', busca);
    const abrirB = $('[data-abrir-busca]');
    const abrir = () => { busca.hidden = false; abrirB.setAttribute('aria-expanded', 'true'); document.body.style.overflow = 'hidden'; campo.focus(); procurar(); };
    const fechar = () => { busca.hidden = true; abrirB.setAttribute('aria-expanded', 'false'); document.body.style.overflow = ''; };
    function procurar() {
      const q = campo.value.trim();
      caixaRes.innerHTML = '';
      if (!q) { const p = document.createElement('p'); p.textContent = 'Digite o nome de um produto ou o que você quer chamar: proteção, amor, prosperidade, limpeza…'; caixaRes.appendChild(p); return; }
      const todos = buscar(q);
      const achados = todos.slice(0, 8);
      if (todos.length) {
        const ver = document.createElement('a'); ver.className = 'ver-todos'; ver.href = '/busca/?q=' + encodeURIComponent(q);
        ver.textContent = 'Ver todos os resultados para "' + q + '" (' + todos.length + ') →';
        caixaRes.appendChild(ver);
      }
      if (!achados.length) {
        const p = document.createElement('p');
        p.textContent = 'Não encontramos nada com "' + campo.value.trim() + '". Tente outra palavra ou fale com a gente pelo WhatsApp.';
        caixaRes.appendChild(p); return;
      }
      achados.forEach(({ it: { p } }) => {
        const a = document.createElement('a'); a.href = '/produto/' + p.slug + '/';
        const m = document.createElement('div'); m.className = 'mini';
        const src = (window.FOTOS || {})[p.slug];
        if (src) { const im = document.createElement('img'); im.src = src; im.alt = ''; im.loading = 'lazy'; m.appendChild(im); }
        const info = document.createElement('div'); info.className = 'info';
        const cat = document.createElement('small'); cat.textContent = p.categoria;
        const nome = document.createElement('span'); nome.textContent = p.nome;
        info.append(cat, nome);
        const pr = document.createElement('span'); pr.className = 'serif preco';
        pr.textContent = p.estoque === 0 ? 'Esgotado' : (p.variantes.length > 1 ? 'a partir de ' : '') + brl(p.preco_min);
        a.append(m, info, pr); caixaRes.appendChild(a);
      });
    }
    abrirB.addEventListener('click', abrir);
    $('[data-fechar-busca]', busca).addEventListener('click', fechar);
    busca.addEventListener('click', (e) => { if (e.target === busca) fechar(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !busca.hidden) fechar(); });
    campo.addEventListener('input', procurar);
    $('[data-form-busca]', busca).addEventListener('submit', (e) => { e.preventDefault(); const q = campo.value.trim(); if (q) location.href = '/busca/?q=' + encodeURIComponent(q); });
  }

  // chip da categoria atual visível na faixa de chips
  const chipAtivo = $('.chips .chip.ativo');
  if (chipAtivo) { const faixa = chipAtivo.parentElement; faixa.scrollLeft = chipAtivo.offsetLeft - faixa.offsetLeft - 16; }

  // ---------- página de resultados da pesquisa ----------
  const pagBusca = $('[data-pagina-busca]');
  if (pagBusca) {
    const campoP = $('input[name="q"]', pagBusca);
    const grade = $('[data-grade-busca]', pagBusca);
    const cards = Object.fromEntries($$('[data-slug]', grade).map((c) => [c.dataset.slug, c]));
    const titulo = $('[data-titulo-busca]', pagBusca);
    const vazio = $('[data-vazio-busca]', pagBusca);
    function mostrar() {
      const q = campoP.value.trim();
      const res = buscar(q);
      Object.values(cards).forEach((c) => { c.hidden = true; });
      res.forEach(({ it: { p } }) => { const c = cards[p.slug]; if (c) { c.hidden = false; grade.appendChild(c); } });
      titulo.textContent = !q ? 'Digite o que você procura' : res.length ? res.length + (res.length === 1 ? ' resultado' : ' resultados') + ' para "' + q + '"' : 'Nenhum resultado para "' + q + '"';
      vazio.hidden = !q || res.length > 0;
      document.title = (q ? q + ' · ' : '') + 'Pesquisa · Mayoráculos 7';
    }
    campoP.value = new URLSearchParams(location.search).get('q') || '';
    mostrar();
    campoP.addEventListener('input', () => { mostrar(); history.replaceState(null, '', '/busca/' + (campoP.value.trim() ? '?q=' + encodeURIComponent(campoP.value.trim()) : '')); });
    $('form', pagBusca).addEventListener('submit', (e) => { e.preventDefault(); campoP.blur(); });
  }

  // ---------- botões "adicionar" rápidos ----------
  $$('[data-adicionar]').forEach((b) => b.addEventListener('click', (e) => {
    e.preventDefault();
    adicionar(b.dataset.adicionar, Number(b.dataset.variante || 0), 1);
  }));

  // ---------- página de produto ----------
  const pagProduto = $('[data-produto]');
  if (pagProduto) {
    const p = porSlug[pagProduto.dataset.produto];
    let variante = p.variantes.findIndex((v) => v.preco != null);
    let qtd = 1;
    const precoEl = $('[data-preco]', pagProduto);
    const qtdEl = $('[data-qtd]', pagProduto);
    const marcar = () => {
      $$('[data-variante]', pagProduto).forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.variante) === variante)));
      precoEl.textContent = brl(p.variantes[variante].preco);
    };
    $$('[data-variante]', pagProduto).forEach((b) => b.addEventListener('click', () => { variante = Number(b.dataset.variante); marcar(); }));
    $('[data-menos]', pagProduto).addEventListener('click', () => { qtd = Math.max(1, qtd - 1); qtdEl.textContent = qtd; });
    $('[data-mais]', pagProduto).addEventListener('click', () => { qtd += 1; qtdEl.textContent = qtd; });
    $('[data-comprar]', pagProduto).addEventListener('click', () => adicionar(p.slug, variante, qtd));
    marcar();
  }

  // ---------- bolinhas da galeria ----------
  const galeria = $('[data-galeria]');
  const pontos = $('[data-pontos]');
  if (galeria && pontos) {
    const botoes = $$('button', pontos);
    const marcar = () => {
      const i = Math.round(galeria.scrollLeft / galeria.clientWidth);
      botoes.forEach((b, k) => { if (k === i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
    };
    galeria.addEventListener('scroll', () => requestAnimationFrame(marcar), { passive: true });
    botoes.forEach((b, k) => b.addEventListener('click', () => galeria.scrollTo({ left: k * galeria.clientWidth, behavior: 'smooth' })));
  }

  // ---------- filtros da loja ----------
  const loja = $('[data-loja]');
  if (loja) {
    const cards = $$('[data-categoria]', loja);
    const total = $('[data-total]', loja);
    const aviso = $('[data-aviso-banho]', loja);
    const aplicar = (cat) => {
      let n = 0;
      cards.forEach((c) => { const ok = cat === 'Todos' || c.dataset.categoria === cat; c.hidden = !ok; if (ok) n++; });
      $$('[data-filtro]', loja).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filtro === cat)));
      total.textContent = n + (n === 1 ? ' produto' : ' produtos');
      if (aviso) aviso.hidden = !(cat === 'Todos' || cat === 'Banhos de ervas');
    };
    $$('[data-filtro]', loja).forEach((b) => b.addEventListener('click', () => aplicar(b.dataset.filtro)));
    const ordem = $('[data-ordem]', loja);
    const grade = $('[data-grade]', loja);
    ordem.addEventListener('change', () => {
      const ord = [...cards].sort((a, b) => {
        if (ordem.value === 'menor') return a.dataset.preco - b.dataset.preco;
        if (ordem.value === 'maior') return b.dataset.preco - a.dataset.preco;
        return a.dataset.pos - b.dataset.pos;
      });
      ord.forEach((c) => grade.appendChild(c));
    });
    const inicial = new URLSearchParams(location.search).get('categoria');
    aplicar(inicial && $$('[data-filtro]', loja).some((b) => b.dataset.filtro === inicial) ? inicial : 'Todos');
  }

  // ---------- páginas de intenção: troca sem recarregar ----------
  const pagIntencao = $('[data-intencao-pagina]');
  if (pagIntencao) {
    const trocar = (chip, empurrar) => {
      const slug = chip.dataset.intencao;
      $$('[data-intencao]', pagIntencao).forEach((c) => { const ativo = c === chip; c.classList.toggle('ativo', ativo); if (ativo) c.setAttribute('aria-current', 'page'); else c.removeAttribute('aria-current'); });
      $('[data-nome-atual]', pagIntencao).textContent = chip.dataset.nome;
      $('[data-texto-atual]', pagIntencao).textContent = chip.dataset.texto;
      $('[data-icone-atual]', pagIntencao).setAttribute('d', chip.dataset.icone);
      $$('[data-intencoes]', pagIntencao).forEach((card) => { card.hidden = !card.dataset.intencoes.split(' ').includes(slug); });
      document.title = chip.dataset.nome + ' · Mayoráculos 7';
      chip.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      if (empurrar) history.pushState({ slug }, '', chip.getAttribute('href'));
    };
    $$('[data-intencao]', pagIntencao).forEach((chip) => chip.addEventListener('click', (e) => { e.preventDefault(); trocar(chip, true); }));
    window.addEventListener('popstate', () => {
      const chip = $$('[data-intencao]', pagIntencao).find((c) => location.pathname.startsWith(c.getAttribute('href')));
      if (chip) trocar(chip, false);
    });
  }

  // ---------- carrinho ----------
  const pagCarrinho = $('[data-carrinho]');
  if (pagCarrinho) {
    let opcoesFrete = [];
    const lista = $('[data-lista]', pagCarrinho);
    const vazio = $('[data-vazio]', pagCarrinho);
    const cheio = $('[data-cheio]', pagCarrinho);
    const form = $('[data-form]', pagCarrinho);
    const erroEl = $('[data-erro]', pagCarrinho);

    const subtotal = () => ler().reduce((s, i) => s + porSlug[i.slug].variantes[i.variante].preco * i.qtd, 0);
    const freteEscolhido = () => {
      const r = $('input[name="frete"]:checked', pagCarrinho);
      return r ? opcoesFrete.find((o) => o.id === r.value) : null;
    };
    function resumo() {
      const f = freteEscolhido();
      $('[data-subtotal]', pagCarrinho).textContent = brl(subtotal());
      $('[data-frete-valor]', pagCarrinho).textContent = f ? brl(f.preco) : 'calcule pelo CEP';
      $('[data-total-geral]', pagCarrinho).textContent = brl(subtotal() + (f ? f.preco : 0));
    }
    function render() {
      const itens = ler().filter((i) => porSlug[i.slug] && porSlug[i.slug].variantes[i.variante]);
      vazio.hidden = itens.length > 0; cheio.hidden = itens.length === 0;
      lista.innerHTML = '';
      itens.forEach((i, idx) => {
        const p = porSlug[i.slug]; const v = p.variantes[i.variante];
        const linha = document.createElement('div'); linha.className = 'linha-carrinho';
        const ft = document.createElement('div'); ft.className = 'foto';
        const mini = (window.FOTOS || {})[p.slug];
        if (mini) { const im = document.createElement('img'); im.src = mini; im.alt = ''; ft.appendChild(im); ft.style.overflow = 'hidden'; } else { ft.textContent = 'Foto'; }
        const info = document.createElement('div');
        const nome = document.createElement('a'); nome.href = '/produto/' + p.slug + '/'; nome.textContent = p.nome; nome.style.fontWeight = '500';
        const det = document.createElement('div'); det.style.cssText = 'font-size:12px;color:#413459;margin:2px 0 6px';
        det.textContent = (p.variantes.length > 1 ? v.nome + ' · ' : '') + brl(v.preco);
        const q = document.createElement('div'); q.className = 'quantidade';
        const m = document.createElement('button'); m.textContent = '−'; m.setAttribute('aria-label', 'Diminuir');
        const s = document.createElement('span'); s.textContent = i.qtd;
        const ma = document.createElement('button'); ma.textContent = '+'; ma.setAttribute('aria-label', 'Aumentar');
        q.append(m, s, ma); info.append(nome, det, q);
        const preco = document.createElement('div'); preco.className = 'serif'; preco.style.fontSize = '20px'; preco.textContent = brl(v.preco * i.qtd);
        linha.append(ft, info, preco); lista.appendChild(linha);
        const mudar = (d) => { const todos = ler(); const alvo = todos.find((x) => x.slug === i.slug && x.variante === i.variante); alvo.qtd += d; salvar(todos.filter((x) => x.qtd > 0)); opcoesFrete = []; $('[data-opcoes]', pagCarrinho).innerHTML = ''; render(); };
        m.addEventListener('click', () => mudar(-1)); ma.addEventListener('click', () => mudar(1));
      });
      // sugestão: banho do amor quando tem kit da virada no carrinho
      const sug = $('[data-sugestao]', pagCarrinho);
      const banho = porSlug['banho-despertar-do-amor'];
      const temKit = itens.some((i) => porSlug[i.slug].categoria === 'Kits da virada');
      const temBanho = itens.some((i) => i.slug === 'banho-despertar-do-amor');
      if (sug && banho && banho.ativo && temKit && !temBanho) {
        sug.hidden = false; sug.className = 'sugestao-amor'; sug.innerHTML = '';
        const mini = (window.FOTOS || {})[banho.slug];
        const ft = document.createElement('div'); ft.className = 'foto'; ft.style.cssText = 'flex:0 0 72px;height:72px;border-radius:12px;overflow:hidden';
        if (mini) { const im = document.createElement('img'); im.src = mini; im.alt = ''; ft.appendChild(im); }
        const tx = document.createElement('div'); tx.style.cssText = 'flex:1;display:flex;flex-direction:column;gap:4px';
        const o = document.createElement('p'); o.className = 'olho'; o.style.color = '#D4A03C'; o.textContent = 'Quer chamar o amor em 2027?';
        const d = document.createElement('p'); d.style.cssText = 'font-size:14px;line-height:1.5;color:#eae0ff'; d.textContent = 'Inclua o Banho de Despertar do Amor no seu ritual: ele abre os caminhos amorosos para o ano que começa.';
        const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-ouro'; b.style.cssText = 'padding:8px 16px;min-height:0;font-size:14px;align-self:flex-start;margin-top:4px'; b.textContent = 'Incluir por ' + brl(banho.variantes[0].preco);
        b.addEventListener('click', () => { adicionar(banho.slug, 0, 1); opcoesFrete = []; $('[data-opcoes]', pagCarrinho).innerHTML = ''; render(); });
        tx.append(o, d, b); sug.append(ft, tx);
      } else if (sug) { sug.hidden = true; }
      resumo();
    }

    // CEP: preenche endereço e calcula frete
    const cep = $('[name="cep"]', form);
    let coordDestino = null;
    async function coordDoCep(c) {
      try {
        const r = await fetch('https://cep.awesomeapi.com.br/json/' + c, { signal: AbortSignal.timeout(4000) });
        if (!r.ok) return null;
        const d = await r.json();
        return d.lat && d.lng ? { lat: d.lat, lng: d.lng } : null;
      } catch (e) { return null; }
    }
    async function calcularFrete() {
      const limpo = cep.value.replace(/\D/g, '');
      if (limpo.length !== 8) return;
      erroEl.textContent = '';
      fetch('https://viacep.com.br/ws/' + limpo + '/json/').then((r) => r.json()).then((d) => {
        if (d.erro) return;
        form.rua.value = d.logradouro || form.rua.value; form.bairro.value = d.bairro || form.bairro.value;
        form.cidade.value = d.localidade || ''; form.uf.value = d.uf || '';
      }).catch(() => {});
      const caixa = $('[data-opcoes]', pagCarrinho);
      caixa.textContent = 'Calculando o frete…';
      try {
        coordDestino = await coordDoCep(limpo);
        const r = await fetch('/api/frete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cep: limpo, itens: ler(), coord: coordDestino }) });
        const d = await r.json();
        if (!r.ok) throw new Error(d.erro || 'Não foi possível calcular o frete.');
        opcoesFrete = d.opcoes; caixa.innerHTML = '';
        opcoesFrete.forEach((o, k) => {
          const l = document.createElement('label'); l.className = 'opcao-frete';
          const inp = document.createElement('input'); inp.type = 'radio'; inp.name = 'frete'; inp.value = o.id; inp.checked = k === 0;
          const t = document.createElement('span'); t.style.flexGrow = '1'; t.textContent = o.nome + ' · ' + o.prazo;
          const v = document.createElement('strong'); v.textContent = brl(o.preco);
          l.append(inp, t, v); caixa.appendChild(l); inp.addEventListener('change', resumo);
        });
        resumo();
      } catch (e) { caixa.textContent = ''; erroEl.textContent = e.message; }
    }
    cep.addEventListener('input', () => { cep.value = cep.value.replace(/\D/g, '').replace(/^(\d{5})(\d)/, '$1-$2').slice(0, 9); if (cep.value.length === 9) calcularFrete(); });

    form.addEventListener('submit', async (e) => {
      e.preventDefault(); erroEl.textContent = '';
      const f = freteEscolhido();
      if (!f) { erroEl.textContent = 'Informe o CEP e escolha o frete.'; return; }
      const dados = Object.fromEntries(new FormData(form).entries());
      const botao = $('button[type="submit"]', form); botao.disabled = true; botao.textContent = 'Indo para o pagamento…';
      try {
        const r = await fetch('/api/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ itens: ler(), frete: f.id, cliente: dados, coord: coordDestino }) });
        const d = await r.json();
        if (!r.ok || !d.url) throw new Error(d.erro || 'Não foi possível abrir o pagamento.');
        location.href = d.url;
      } catch (err) { erroEl.textContent = err.message; botao.disabled = false; botao.textContent = 'Ir para o pagamento'; }
    });
    render();
  }

  if (document.body.dataset.limparCarrinho === 'sim') salvar([]);
  atualizarContador();
})();
