/* Telas. Tudo entra na página como TEXTO (textContent), nunca como HTML. */
(function () {
  'use strict';
  var R = window.Regras, T = window.TEXTOS, B = window.Banco;
  var CH_LINGUA = 'httd-lingua';
  var raiz = document.getElementById('raiz'), aviso = document.getElementById('aviso');
  var relogioAviso;

  // ---------- guardar neste aparelho ----------
  function ler(ch) { try { return localStorage.getItem(ch); } catch (e) { console.warn('[httd] sem acesso ao armazenamento', e.name); return null; } }
  function gravar(ch, v) {
    try { localStorage.setItem(ch, v); return true; }
    catch (e) { console.error('[httd] falhou ao gravar ' + ch + ':', e.name); return false; }
  }
  var estado = null, semRede = false, emFormulario = false, convite = null, ativacao = {};
  var lingua = ler(CH_LINGUA) === 'es' ? 'es' : 'en'; // começa em inglês (bandeira dos EUA) até a pessoa escolher
  var pessoaId = null, filtro = 'all', busca = '';

  // ---------- ajudantes ----------
  function t(ch, v) {
    var s = T[ch] ? T[ch][lingua === 'es' ? 1 : 0] : ch;
    return s.replace(/\{(\w+)\}/g, function (_, k) { return v && v[k] != null ? v[k] : ''; });
  }
  function h(tag, at) {
    var el = document.createElement(tag);
    Object.keys(at || {}).forEach(function (k) {
      var v = at[k];
      if (v == null || v === false) return;
      if (k === 'on') Object.keys(v).forEach(function (ev) { el.addEventListener(ev, v[ev]); });
      else if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    Array.prototype.slice.call(arguments, 2).flat(Infinity).forEach(function (f) {
      if (f != null && f !== false) el.append(f);
    });
    return el;
  }
  function local() { return lingua === 'es' ? 'es-US' : 'en-US'; }
  function num(n) { return Number(n).toLocaleString('en-US'); }
  function mi(n) { return n === null ? t('noMiles') : num(n) + ' mi'; }
  function data(iso, hora) {
    return new Date(iso).toLocaleString(local(), hora ? { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric', year: 'numeric' });
  }
  function diaTxt(d) { return data(d + 'T12:00'); } // meio-dia: o fuso não muda o dia
  function oleoTxt(ol) {
    return t({ over: 'oilOver', soon: 'oilSoon', dateOver: 'oilDateOver', dateSoon: 'oilDateSoon' }[ol.tipo], { n: num(ol.milhas), d: ol.data && diaTxt(ol.data) });
  }
  function dias(loan) {
    var n = R.diasFora(loan, Date.now()), p = loan.in ? 'kept' : 'out';
    return t(p + (n > 1 ? 'N' : n), { n: n });
  }
  function eu() { var u = estado && R.achar(estado.users, pessoaId); return u && u.active ? u : null; }
  function nome(id) { var u = R.achar(estado.users, id); return u ? u.name : '?'; }
  function quemFez(r) { return r.repId ? nome(r.repId) : r.repName; } // importado do sistema antigo só tem o nome escrito
  function carro(id) { return R.achar(estado.cars, id); }
  function ir(r) { if (location.hash === '#/' + r) desenhar(); else location.hash = '#/' + r; }
  function avisar(txt) {
    aviso.textContent = txt; aviso.classList.add('ver');
    clearTimeout(relogioAviso); relogioAviso = setTimeout(function () { aviso.classList.remove('ver'); }, 3200);
  }
  // ---------- servidor ----------
  async function carregar() {
    var novo = await B.carregar(), mudou = JSON.stringify(novo) !== JSON.stringify(estado);
    var u = novo.users.find(function (x) { return x.authId === B.uid(); });
    estado = novo; pessoaId = u ? u.id : null; semRede = false;
    return mudou;
  }
  function esquecer() { estado = null; pessoaId = null; convite = null; }
  function sair() { esquecer(); B.sair(); desenhar(); } // B.sair apaga a sessão deste aparelho na hora
  function sessaoAcabou() { esquecer(); desenhar(); avisar(t('errSession')); }
  // Busca o que os outros fizeram. Não redesenha no meio de um formulário ou da busca.
  async function atualizar() {
    if (!B.temSessao()) return;
    try {
      var mudou = await carregar();
      if (mudou && !emFormulario && !(document.activeElement && document.activeElement.matches('input'))) desenhar();
    } catch (e) {
      console.error('[httd] não consegui atualizar:', e.erro || e.message);
      if (e.erro === 'errSession') sessaoAcabou();
      else if (!estado) { semRede = true; desenhar(); }
    }
  }
  var enviadas = new WeakMap(); // foto já enviada não vai de novo se a pessoa tentar outra vez
  async function enviarFotos(fotos) {
    var nomes = {};
    await Promise.all(Object.keys(fotos).map(async function (f) {
      if (!enviadas.has(fotos[f])) enviadas.set(fotos[f], await B.enviarFoto(fotos[f]));
      nomes[f] = enviadas.get(fotos[f]);
    }));
    return nomes;
  }
  // Confere aqui (resposta na hora) e depois no banco, que é quem decide.
  async function fazer(acao, d) {
    var r = R.aplicar(estado, pessoaId, acao, d, Date.now());
    if (!r.ok) { console.warn('[httd] ação recusada:', acao, r.erro); return r; }
    try {
      var envio = Object.assign({}, d);
      ['at', 'outAt', 'inAt'].forEach(function (k) { if (d[k]) envio[k] = new Date(d[k]).toISOString(); });
      if (d.photos) envio.photos = await enviarFotos(d.photos);
      if (d.photo instanceof File) envio.photo = (await enviarFotos({ photo: d.photo })).photo;
      r = await B.agir(acao, envio);
    } catch (e) {
      console.error('[httd] ação falhou:', acao, e.erro || e.message);
      if (e.erro === 'errSession') sessaoAcabou();
      return { ok: false, erro: e.erro || 'errNet' };
    }
    if (!r.ok) { console.warn('[httd] banco recusou:', acao, r.erro); atualizar(); return r; }
    console.info('[httd] ação registrada:', acao);
    try { await carregar(); } catch (e) { console.error('[httd] gravou, mas não consegui recarregar:', e.erro || e.message); location.reload(); }
    avisar(t('d_' + acao));
    return r;
  }
  function botao(txt, fn, cls) { return h('button', { type: 'button', class: cls || 'bt', on: { click: fn } }, txt); }
  function elo(txt, r, cls) { return h('a', { href: '#/' + r, class: cls || 'bt' }, txt); }
  function placa(car) { return h('span', { class: 'placa' }, car.plate); }

  // ---------- língua ----------
  // Ícone no canto: mostra a escolha atual; o clique abre as opções.
  function troca(rotulo, atual, opcoes, escolher) {
    function icone(o) { return h('span', { class: 'ic ic-' + o[0], 'aria-hidden': 'true' }); }
    var agora = opcoes.find(function (o) { return o[0] === atual; });
    var caixa = h('details', { class: 'abre troca' },
      h('summary', { 'aria-label': rotulo + ': ' + agora[1], title: rotulo }, icone(agora)),
      h('div', { class: 'menu' }, opcoes.map(function (o) {
        return h('button', { type: 'button', 'aria-pressed': String(o === agora), on: { click: function () { escolher(o[0], caixa); } } }, icone(o), o[1]);
      })));
    return caixa;
  }
  function seletorLingua() {
    return troca(t('language'), lingua, [['en', 'English'], ['es', 'Español']], function (l) {
      lingua = l; gravar(CH_LINGUA, lingua); desenhar();
    });
  }
  // Troca só o próprio ícone, sem redesenhar a tela: pode ser usado no meio de um formulário.
  function seletorTema() {
    return troca(t('theme'), window.Tema.atual(), window.Tema.OPCOES.map(function (o) { return [o, t('theme_' + o)]; }), function (o, caixa) {
      window.Tema.escolher(o);
      var nova = seletorTema();
      caixa.replaceWith(nova); nova.querySelector('summary').focus();
    });
  }

  // ---------- entrar ----------
  function porta(titulo, conteudo) {
    return h('main', { class: 'entrar' }, h('div', { class: 'canto' }, seletorLingua(), seletorTema()), h('img', { class: 'logo-grande', src: 'logo.png', alt: 'Hail to the Dent, Auto Hail Repair', width: 614, height: 395 }),
      h('div', { class: 'entrar-caixa' }, h('h1', { tabindex: '-1' }, titulo), conteudo));
  }
  function campoLogin(v) { return campo('login', t('login'), entrada(v, { maxlength: 30, autocapitalize: 'off', spellcheck: 'false', autocomplete: 'username' })); }
  function campoSenha(nomeC, rotulo, tipo) { return campo(nomeC, rotulo, entrada('', { type: 'password', maxlength: 72, autocomplete: tipo })); }
  async function abrirConta(login, senha) {
    var r = await B.entrar(login, senha);
    if (!r.ok) return r;
    await carregar();
    if (!eu()) { esquecer(); B.sair(); return { ok: false, erro: 'errNoAccess' }; }
    ir('cars');
    return r;
  }
  function telaEntrar() {
    return porta(t('signTitle'), [
      montarForm([campoLogin(''), campoSenha('password', t('password'), 'current-password')], t('signIn'), async function (d) {
        if (!d.login.trim()) return { ok: false, erro: 'errLogin', campo: 'login' };
        if (!d.password) return { ok: false, erro: 'errSignIn', campo: 'password' };
        return abrirConta(d.login, d.password);
      }),
      elo(t('haveCode'), 'activate', 'voltar'), h('p', { class: 'nota' }, t('forgot'))]);
  }
  // O código chega no link; sai do endereço na hora para não ficar no histórico do navegador.
  function telaAtivar(login, codigo) {
    emFormulario = true;
    if (login || codigo) {
      ativacao = { login: login || '', code: codigo || '' };
      history.replaceState(null, '', '#/activate');
    }
    return porta(t('activateTitle'), [h('p', { class: 'nota' }, t('activateSub')),
      montarForm([campoLogin(ativacao.login), campo('code', t('code'), entrada(ativacao.code, { maxlength: 20, autocapitalize: 'characters', spellcheck: 'false' })),
        campoSenha('password', t('newPassword'), 'new-password'), campoSenha('again', t('again'), 'new-password')], t('createPassword'), async function (d) {
        if (d.password.length < 8) return { ok: false, erro: 'errPassword', campo: 'password' };
        if (d.password !== d.again) return { ok: false, erro: 'errAgain', campo: 'again' };
        if (B.temSessao()) { esquecer(); await B.sair(); }
        var r = await B.ativar(d.login, d.code, d.password);
        if (!r.ok) return r;
        ativacao = {};
        return abrirConta(d.login, d.password);
      }), elo(t('haveAccount'), 'cars', 'voltar')]);
  }
  function telaEsperar() {
    return porta(t(semRede ? 'noNet' : 'loading'), semRede && [h('p', { class: 'nota' }, t('errNet')),
      h('div', { class: 'acoes' }, botao(t('retry'), function () { semRede = false; desenhar(); atualizar(); }), botao(t('signOut'), sair, 'bt sec'))]);
  }
  function telaSemAcesso() { return porta(t('inactive'), [h('p', { class: 'nota' }, t('errNoAccess')), h('div', { class: 'acoes' }, botao(t('signOut'), sair))]); }

  // ---------- moldura ----------
  function moldura(aba, conteudo, formulario) {
    var u = eu(), abas = ['cars', 'loans'];
    if (R.pode(u, 'history')) abas.push('history');
    if (R.pode(u, 'team')) abas.push('team');
    return [
      h('header', { class: 'topo' },
        h('a', { href: '#/cars', class: 'marca' }, h('img', { src: 'logo.png', alt: 'Hail to the Dent', width: 614, height: 395 })),
        h('nav', { class: 'abas', 'aria-label': t('nav') }, abas.map(function (a) {
          return h('a', { href: '#/' + a, 'aria-current': a === aba ? 'page' : null }, t(a));
        })),
        // Trocar a língua redesenha a tela; num formulário isso apagaria o que foi digitado.
        h('div', { class: 'canto' }, !formulario && seletorLingua(), seletorTema(),
          !formulario && h('details', { class: 'abre conta' },
            h('summary', {}, h('span', { class: 'inicial', 'aria-hidden': 'true' }, u.name.charAt(0)), h('span', { class: 'quem' }, u.name)),
            h('div', { class: 'menu' }, h('p', {}, h('b', {}, u.name), t(u.role)),
              botao(t('signOut'), sair, 'eu'))))),
      h('main', { class: 'corpo' }, conteudo)];
  }
  // Toque fora ou Esc fecha o menu aberto; abrir um fecha o outro.
  function fecharMenu(ev) {
    raiz.querySelectorAll('.abre[open]').forEach(function (m) {
      if (ev.type === 'click' ? m.contains(ev.target) : ev.key !== 'Escape') return;
      m.open = false;
      if (ev.type === 'keydown') m.querySelector('summary').focus();
    });
  }
  document.addEventListener('click', fecharMenu);
  document.addEventListener('keydown', fecharMenu);
  function soLeitura(u) {
    var algo = R.PERMISSOES.some(function (p) { return p !== 'history' && R.pode(u, p); });
    var adm = estado.users.find(function (x) { return x.role === 'admin' && x.active; });
    return algo ? null : h('p', { class: 'leitura' }, t('viewOnly', { admin: adm.name }));
  }

  // ---------- lista de carros ----------
  // Número cheio = o carro está na oficina. Número vazado = está com cliente.
  function selo(s) { return h('span', { class: 'selo' }, t(s === 'ready' || s === 'reserved' ? s + '1' : s)); }
  // Quadro (card) do carro. A cor da situação é reforçada pelo texto do selo, nunca sozinha.
  function quadroCarro(car) {
    var s = R.situacao(estado, car), loan = R.emprestimoAberto(estado, car.id), ol = R.oleo(car, Date.now());
    var foto = h('figure', { class: 'q-foto', 'data-foto': car.photo || null, 'data-capa': car.photo ? '' : null },
      h('span', {}, t(car.photo ? 'loading' : 'noPhoto')), h('figcaption', { class: 'so-leitor' }, car.model));
    var dados = h('dl', { class: 'q-dados' }, [[t('plate'), car.plate], [t('color'), car.color], [t('miles'), mi(car.miles)], [t('oilShort'), car.oilNext ? num(car.oilNext) + ' mi' : '']]
      .filter(function (p) { return p[1]; }).map(function (p) { return h('div', {}, h('dt', {}, p[0]), h('dd', {}, p[1])); }));
    var extra = null;
    if (s === 'out') {
      // Telefone e cidade só para quem lançou a entrega e para a administradora (o banco já filtra; aqui é a segunda trava).
      var ve = R.veContato(eu(), loan);
      extra = h('div', { class: 'q-fora' }, h('b', {}, loan.customer),
        h('span', {}, t('outSince', { d: data(loan.out.at) }) + ' · ' + dias(loan)),
        loan.job && h('span', {}, t('job') + ': ' + loan.job),
        loan.custCar && h('span', {}, t('custCar') + ': ' + loan.custCar),
        ve && loan.custCity && h('span', {}, t('custCity') + ': ' + loan.custCity),
        ve && loan.phone && h('span', {}, t('phone') + ': ' + loan.phone));
    } else if (s === 'repair') {
      extra = h('div', { class: 'q-fora' }, h('b', {}, car.repair.note), h('span', {}, t('since', { d: data(car.repair.since) })));
    } else if (s === 'reserved') {
      extra = h('div', { class: 'q-fora' }, h('b', {}, car.reservedCustomer),
        car.reservedJob && h('span', {}, t('job') + ': ' + car.reservedJob),
        car.reservedFor && h('span', {}, t('expectedOut', { d: diaTxt(car.reservedFor) })),
        car.reservedNote && h('span', {}, car.reservedNote));
    } else if (s === 'retired') {
      extra = h('div', { class: 'q-fora' }, h('span', {}, t('retiredSince', { d: data(car.retiredAt) })), car.retiredNote && h('span', {}, car.retiredNote));
    }
    return h('li', {}, h('a', { href: '#/car/' + car.id, class: 'quadro s-' + s }, foto,
      h('div', { class: 'q-corpo' },
        h('div', { class: 'q-topo' }, h('span', { class: 'num' }, h('span', { class: 'so-leitor' }, t('unit') + ' '), car.unit),
          h('span', { class: 'c-nome' }, h('b', {}, car.model), h('span', {}, car.year)), selo(s)),
        dados, ol && h('p', { class: 'oleo' }, oleoTxt(ol)), extra)));
  }
  function telaCarros() {
    var u = eu(), lista = h('ul', { class: 'quadros' }), vazio = h('p', { class: 'vazio', role: 'status' });
    // Carros vendidos (aposentados) ficam fora da lista e das contagens; só aparecem no filtro discreto "Retired".
    var ativos = estado.cars.filter(function (c) { return !c.retiredAt; }), aposentados = estado.cars.filter(function (c) { return c.retiredAt; });
    var cont = { all: ativos.length, ready: 0, reserved: 0, out: 0, repair: 0 };
    ativos.forEach(function (c) { cont[R.situacao(estado, c)]++; });
    var podeDesfazer = R.pode(u, 'team');
    function encher() {
      var q = busca.trim().toLowerCase();
      var l = (filtro === 'retired' ? aposentados : ativos).filter(function (c) {
        if (filtro !== 'all' && filtro !== 'retired' && R.situacao(estado, c) !== filtro) return false;
        var lo = R.emprestimoAberto(estado, c.id);
        return !q || [c.unit, c.plate, c.model, c.color, c.year, lo && lo.customer, lo && lo.job, c.reservedCustomer, c.reservedJob].join(' ').toLowerCase().indexOf(q) >= 0;
      }).sort(function (a, b) { return a.unit.localeCompare(b.unit, 'en', { numeric: true }); });
      lista.replaceChildren.apply(lista, l.map(function (c) {
        var li = quadroCarro(c);
        if (c.retiredAt && podeDesfazer) li.append(botao(t('unretire'), function (ev) { desfazerBaixa(c.id, ev.target); }, 'bt sec peq desfazer'));
        return li;
      }));
      vazio.textContent = l.length ? '' : t(filtro === 'retired' ? 'noRetired' : 'none');
    }
    var botaoRet = null;
    function escolherFiltro(f) {
      filtro = filtro === f ? 'all' : f;
      filtros.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.classList.contains('f-' + filtro))); });
      if (botaoRet) botaoRet.setAttribute('aria-pressed', String(filtro === 'retired'));
      encher();
    }
    // Contagem por situação, grande no topo; tocar filtra e tocar de novo volta para "Todos".
    var filtros = h('div', { class: 'filtros', role: 'group', 'aria-label': t('cars') }, ['ready', 'reserved', 'out', 'repair', 'all'].map(function (f) {
      return h('button', { type: 'button', class: 'f-' + f, 'aria-pressed': String(filtro === f), on: { click: function () { escolherFiltro(f); } } }, h('b', {}, cont[f]), h('span', {}, t(f)));
    }));
    if (aposentados.length) botaoRet = h('button', { type: 'button', 'aria-pressed': String(filtro === 'retired'), on: { click: function () { escolherFiltro('retired'); } } },
      t('retired') + ' (' + aposentados.length + ')');
    encher();
    return moldura('cars', [soLeitura(u),
      h('div', { class: 'titulo' }, h('h1', { tabindex: '-1' }, t('cars')), h('span', { class: 'acoes' }, R.pode(u, 'lend') && elo(t('handOutCar'), 'lend'), R.pode(u, 'lend') && elo(t('reserveCarBtn'), 'reserve', 'bt sec'), R.pode(u, 'editCar') && elo(t('addCar'), 'newcar'))),
      h('div', { class: 'ferramentas' }, filtros,
        h('input', { type: 'search', class: 'busca', placeholder: t('search'), 'aria-label': t('search'), value: busca, maxlength: 60, autocomplete: 'off',
          on: { input: function (ev) { busca = ev.target.value; encher(); } } })),
      botaoRet && h('div', { class: 'retirados' }, botaoRet),
      lista, vazio]);
  }

  // ---------- carro ----------
  function ficha(pares) {
    if (!pares.some(function (p) { return p[1]; })) return null;
    return h('dl', { class: 'ficha' }, pares.filter(function (p) { return p[1]; }).map(function (p) { return h('div', {}, h('dt', {}, p[0]), h('dd', {}, p[1])); }));
  }
  function linhaEmprestimo(l) {
    var c = carro(l.carId);
    return h('li', {}, h('a', { href: '#/loan/' + l.id, class: 'linha' },
      h('span', { class: 'num' }, c.unit),
      h('span', { class: 'meio' }, h('b', {}, l.customer), h('span', {}, c.model + ' · ' + quemFez(l.out))),
      h('span', { class: 'fim' }, h('b', {}, dias(l)), h('span', {}, data(l.out.at) + (l.in ? ' – ' + data(l.in.at) : '')))));
  }
  function telaCarro(id) {
    var c = carro(id), u = eu();
    if (!c) return telaNada('cars');
    var s = R.situacao(estado, c), aberto = R.emprestimoAberto(estado, id), ol = R.oleo(c, Date.now());
    var passados = estado.loans.filter(function (l) { return l.carId === id && l.in; }).reverse();
    var acoes = [
      (s === 'ready' || s === 'reserved') && R.pode(u, 'lend') && elo(t('lend'), 'lend/' + id),
      s === 'ready' && R.pode(u, 'lend') && elo(t('reserve'), 'reserve/' + id, 'bt sec'),
      s === 'reserved' && R.pode(u, 'lend') && botao(t('cancelReservation'), function (ev) { cancelarReserva(id, ev.target); }, 'bt sec'),
      s === 'out' && R.pode(u, 'takeBack') && elo(t('takeBack'), 'return/' + aberto.id),
      s === 'repair' && R.pode(u, 'repair') && botao(t('endRepair'), async function (ev) { ev.target.disabled = true; var r = await fazer('endRepair', { carId: id }); if (!r.ok) avisar(t(r.erro)); desenhar(); }),
      s === 'ready' && R.pode(u, 'repair') && elo(t('sendRepair'), 'repair/' + id, 'bt sec'),
      R.pode(u, 'editCar') && elo(t('editCar'), 'edit/' + id, 'bt sec'),
      // Vender o carro: só a administradora, e só sem cliente com ele (o banco confere igual).
      !c.retiredAt && !aberto && !c.reservedAt && R.pode(u, 'team') && elo(t('retire'), 'retire/' + id, 'bt sec'),
      c.retiredAt && R.pode(u, 'team') && botao(t('unretire'), function (ev) { desfazerBaixa(id, ev.target); }, 'bt sec')].filter(Boolean);
    return moldura('cars', [elo('← ' + t('cars'), 'cars', 'voltar'), soLeitura(u),
      h('div', { class: 'cabeca s-' + s }, h('span', { class: 'num' }, c.unit),
        h('div', {}, h('h1', { tabindex: '-1' }, c.model), h('p', { class: 'nota' }, c.plate + ' · ' + c.year)), selo(s)),
      acoes.length ? h('div', { class: 'acoes' }, acoes) : null,
      ol && h('p', { class: 'alerta' }, oleoTxt(ol)),
      c.repair && h('p', { class: 'alerta' }, c.repair.note + '. ' + t('since', { d: data(c.repair.since) })),
      c.reservedAt && h('section', { class: 'bloco b-reserva' }, h('h2', {}, t('reservedBlock')),
        ficha([[t('customer'), c.reservedCustomer], [t('job'), c.reservedJob], [t('expectedDay'), c.reservedFor && diaTxt(c.reservedFor)], [t('notes'), c.reservedNote],
          [t('reservedOn'), data(c.reservedAt) + ' · ' + nome(c.reservedBy)]])),
      c.retiredAt && h('p', { class: 'alerta' }, t('retiredSince', { d: data(c.retiredAt) }) + (c.retiredNote ? '. ' + c.retiredNote : '')),
      h('div', { class: c.photo ? 'com-foto' : '' }, c.photo && miniatura('photo', c.photo),
        ficha([[t('color'), c.color], [t('miles'), mi(c.miles)], [t('oilNext'), c.oilNext && num(c.oilNext)], [t('oilNextDate'), c.oilNextDate && diaTxt(c.oilNextDate)],
          [t('reg'), c.reg], [t('county'), c.county], [t('vin'), c.vin]])),
      aberto && h('section', {}, h('h2', {}, t('current')), h('ul', { class: 'linhas' }, linhaEmprestimo(aberto))),
      h('section', {}, h('h2', {}, t('past')), passados.length ? h('ul', { class: 'linhas' }, passados.map(linhaEmprestimo)) : h('p', { class: 'vazio' }, t('noPast')))]);
  }

  // ---------- empréstimos ----------
  function telaEmprestimos() {
    var ab = estado.loans.filter(function (l) { return !l.in; }).sort(function (a, b) { return a.out.at < b.out.at ? -1 : 1; });
    var fe = estado.loans.filter(function (l) { return l.in; }).sort(function (a, b) { return a.in.at < b.in.at ? 1 : -1; });
    return moldura('loans', [h('div', { class: 'titulo' }, h('h1', { tabindex: '-1' }, t('loans')), R.pode(eu(), 'lend') && elo(t('handOutCar'), 'lend')),
      h('section', {}, h('h2', {}, t('openTitle') + ' (' + ab.length + ')'), ab.length ? h('ul', { class: 'linhas' }, ab.map(linhaEmprestimo)) : h('p', { class: 'vazio' }, t('noOpen'))),
      h('section', {}, h('h2', {}, t('closedTitle') + ' (' + fe.length + ')'), fe.length ? h('ul', { class: 'linhas' }, fe.map(linhaEmprestimo)) : h('p', { class: 'vazio' }, t('noClosed')))]);
  }
  // Nome legível de uma foto: as fixas vêm de textos.js; x3..x20 viram "Extra N".
  function rotuloFoto(f) { var m = /^x(\d+)$/.exec(f); return T[f] || !m ? t(f) : t('extraN', { n: m[1] }); }
  function ordemFoto(f) { var m = /^x(\d+)$/.exec(f); return m ? +m[1] : 100 + R.FOTOS_EXTRA.indexOf(f); }
  function miniatura(f, v) {
    return h('figure', { class: 'foto' + (v ? ' tem' : ''), 'data-foto': v || null }, h('span', {}, t(v ? 'loading' : 'noPhoto')), h('figcaption', {}, rotuloFoto(f)));
  }
  // As fotos são privadas: pede endereços temporários e só então mostra.
  async function mostrarFotos() {
    var figs = Array.from(raiz.querySelectorAll('[data-foto]')), urls = {};
    if (!figs.length) return;
    try { urls = await B.verFotos(figs.map(function (x) { return x.dataset.foto; })); }
    catch (e) { console.error('[httd] fotos não abriram:', e.erro || e.message); }
    figs.forEach(function (x) {
      var u = urls[x.dataset.foto], ant = x.querySelector('span');
      if (!u) { ant.textContent = t('photoFail'); return; }
      if (x.hasAttribute('data-capa')) { ant.replaceWith(h('img', { src: u, alt: '', loading: 'lazy' })); return; }
      ant.replaceWith(h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, h('img', { src: u, alt: x.querySelector('figcaption').textContent })));
    });
  }
  function lado(titulo, r, quem) {
    if (!r) return h('section', { class: 'lado falta' }, h('h2', {}, titulo), h('p', { class: 'vazio' }, t('notBack')));
    var extras = Object.keys(r.photos || {}).filter(function (f) { return R.FOTOS.indexOf(f) < 0 && R.fotoValida(f); })
      .sort(function (a, b) { return ordemFoto(a) - ordemFoto(b); });
    return h('section', { class: 'lado' }, h('h2', {}, titulo),
      ficha([[t('when'), data(r.at, !r.semHora)], [quem, quemFez(r)], [t('miles'), mi(r.miles)], [t('fuel'), r.fuel], [t('notes'), r.notes]]),
      h('div', { class: 'fotos' }, R.FOTOS.concat(extras).map(function (f) { return miniatura(f, r.photos[f]); })));
  }
  function telaEmprestimo(id) {
    var l = R.achar(estado.loans, id);
    if (!l) return telaNada('loans');
    var c = carro(l.carId);
    return moldura('loans', [elo('← ' + t('loans'), 'loans', 'voltar'),
      h('div', { class: 'titulo' }, h('h1', { tabindex: '-1' }, l.customer),
        h('div', { class: 'acoes' }, !l.in && R.pode(eu(), 'takeBack') && elo(t('takeBack'), 'return/' + id), R.pode(eu(), 'editLoan') && elo(t('editLoan'), 'editloan/' + id, 'bt sec'))),
      h('p', { class: 'resumo' }, h('b', {}, dias(l)), l.in && l.out.miles !== null && l.in.miles !== null && h('span', {}, t('driven', { n: num(l.in.miles - l.out.miles) })),
        l.in && l.in.toRepair && h('span', {}, t('sendRepair'))),
      h('section', { class: 'bloco b-cliente' }, h('h2', {}, t('custBlock')),
        ficha([[t('custCar'), l.custCar], [t('job'), l.job], [t('phone'), l.phone], [t('custCity'), l.custCity]]), !(l.custCar || l.job || l.phone || l.custCity) && h('p', { class: 'vazio' }, t('noInfo'))),
      h('section', { class: 'bloco b-nosso' }, h('h2', {}, t('ourBlock')),
        ficha([[t('unit'), h('a', { href: '#/car/' + c.id }, c.unit + ' · ' + c.model)], [t('plate'), c.plate], [t('color'), c.color]])),
      h('div', { class: 'lados' }, lado(t('goingOut'), l.out, t('repOut')), lado(t('comingBack'), l.in, t('repIn')))]);
  }

  // ---------- formulários ----------
  function campo(nomeC, rotulo, el, largo) {
    el.id = 'f-' + nomeC; el.name = nomeC;
    return h('div', { class: 'campo' + (largo ? ' largo' : ''), 'data-campo': nomeC }, h('label', { for: el.id }, rotulo), el);
  }
  function entrada(v, extra) { return h('input', Object.assign({ type: 'text', value: v == null ? '' : v, maxlength: 120, autocomplete: 'off' }, extra)); }
  function montarForm(campos, rotuloBotao, enviar, voltar) {
    var msg = h('p', { class: 'erro', role: 'alert' }), bt = h('button', { type: 'submit', class: 'bt' }, rotuloBotao), ocupado = false;
    var f = h('form', { novalidate: true, on: { submit: async function (ev) {
      ev.preventDefault();
      if (ocupado) return; // toque duplo não registra duas vezes
      f.querySelectorAll('[aria-invalid]').forEach(function (x) { x.removeAttribute('aria-invalid'); });
      msg.textContent = '';
      var d = {}, r; new FormData(f).forEach(function (v, k) { if (typeof v === 'string') d[k] = v; });
      ocupado = true; bt.disabled = true; bt.textContent = t('saving');
      try { r = await enviar(d); }
      catch (e) { console.error('[httd] formulário falhou:', e.erro || e.message); r = { ok: false, erro: e.erro || 'errNet' }; }
      ocupado = false; bt.disabled = false; bt.textContent = rotuloBotao;
      if (r.ok) return;
      msg.textContent = t(r.erro);
      var cx = r.campo && f.querySelector('[data-campo="' + r.campo + '"]');
      var alvo = cx && cx.querySelector('input,select,textarea');
      if (alvo) { alvo.setAttribute('aria-invalid', 'true'); cx.append(msg); alvo.focus(); cx.scrollIntoView({ block: 'center' }); }
      else f.querySelector('.acoes').before(msg);
    } } }, campos, h('div', { class: 'acoes' }, bt, voltar && elo(t('cancel'), voltar, 'bt sec')));
    return f;
  }
  function formulario(aba, voltar, titulo, campos, rotuloBotao, enviar) {
    emFormulario = true;
    return moldura(aba, [h('h1', { tabindex: '-1' }, titulo), montarForm(campos, rotuloBotao, enviar, voltar)], true);
  }
  function agoraLocal() { var d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); }
  function caixaFoto(f, guarda) {
    var mostra = h('span', { class: 'visor' }, t('addPhoto'));
    var inp = h('input', { type: 'file', accept: 'image/*', class: 'so-leitor', on: { change: function () {
      var arq = inp.files[0];
      if (!arq || !/^image\//.test(arq.type)) return;
      guarda[f] = arq;
      mostra.replaceChildren(h('img', { src: URL.createObjectURL(arq), alt: '' }));
    } } });
    return h('label', { class: 'pega-foto' }, inp, mostra, h('span', {}, rotuloFoto(f)));
  }
  function grupoFotos(guarda) {
    function caixa(f) { return caixaFoto(f, guarda); }
    var grade = h('div', { class: 'fotos' }, R.FOTOS_EXTRA.map(caixa)), proxima = 3;
    // Cada toque acrescenta a próxima caixa xN livre (x3..x20); o botão some ao chegar no limite.
    var mais = h('button', { type: 'button', class: 'bt sec', on: { click: function () {
      if (proxima > R.MAX_EXTRAS) return;
      grade.appendChild(caixa('x' + proxima)); proxima++;
      if (proxima > R.MAX_EXTRAS) mais.hidden = true;
    } } }, t('addPhotoMore'));
    return h('fieldset', { class: 'campo largo', 'data-campo': 'photos' }, h('legend', {}, t('photos')),
      h('div', { class: 'fotos' }, R.FOTOS.map(caixa)),
      h('p', { class: 'sub' }, t('extra')), grade, mais);
  }
  function camposRegistro(car, rotuloQuem, guarda, ref) {
    var alerta = h('p', { class: 'dica', role: 'status' });
    var cxMi = entrada('', { inputmode: 'numeric', maxlength: 9, placeholder: car && car.miles !== null ? num(car.miles) : '', on: { input: function () {
      var v = R.milhas(cxMi.value), cc = ref ? ref.car : car;
      alerta.textContent = cc && v !== null && v < cc.miles ? t('milesWarn', { n: num(cc.miles) }) : '';
    } } });
    var cm = campo('miles', t('miles'), cxMi); cm.append(alerta);
    var u = eu();
    var comb = h('div', { class: 'campo', 'data-campo': 'fuel', role: 'radiogroup', 'aria-labelledby': 'r-fuel' }, h('span', { class: 'rotulo', id: 'r-fuel' }, t('fuel')),
      h('div', { class: 'tanque' }, R.COMBUSTIVEL.map(function (x) { return h('label', {}, h('input', { type: 'radio', name: 'fuel', value: x }), h('span', {}, x)); })));
    return [campo('at', t('when'), h('input', { type: 'datetime-local', value: agoraLocal(), max: agoraLocal() })),
      campo('repId', rotuloQuem, h('select', {}, h('option', { value: '' }, t('choose')), estado.users.filter(function (x) { return x.active; }).map(function (x) {
        return h('option', { value: x.id, selected: u.role === 'seller' && x.id === u.id }, x.name);
      }))), cm, comb, grupoFotos(guarda), campo('notes', t('notes'), h('textarea', { rows: 3, maxlength: 500 }), true)];
  }
  function resumoCarro(c) { return h('p', { class: 'resumo' }, h('span', { class: 'num' }, c.unit), h('b', {}, c.year + ' ' + c.model), placa(c)); }

  function textoCarro(c) { return [c.unit, c.year + ' ' + c.model, c.plate, c.color].filter(Boolean).join(' · '); }
  // Caixa de seleção do carro (entregar/reservar). onPick recebe o carro escolhido (ou null) e redesenha só o que depende dele.
  function seletorCarro(lista, id, onPick) {
    var sel = h('select', { required: true, on: { change: function () { onPick(R.achar(estado.cars, sel.value)); } } },
      h('option', { value: '' }, t('chooseCar')),
      lista.map(function (c) { return h('option', { value: c.id, selected: c.id === id }, textoCarro(c) + (c.reservedAt && !R.emprestimoAberto(estado, c.id) ? ' · ' + t('reservedFor', { who: c.reservedCustomer }) : '')); }));
    return campo('carId', t('car'), sel, true);
  }
  function semCarros(aba) { return moldura(aba, [elo('← ' + t('cars'), 'cars', 'voltar'), h('p', { class: 'vazio' }, t('noCarsReady'))]); }
  function telaSaida(id) {
    if (!R.pode(eu(), 'lend')) return telaNada('cars');
    var lista = R.carrosPara(estado, 'lend'), fotos = {}, ref = { car: id ? carro(id) : null };
    if (id && (!ref.car || !lista.some(function (c) { return c.id === id; }))) return telaNada('cars');
    if (!lista.length) return semCarros('cars');
    var dep = h('div', { class: 'dep' }), cliente = entrada(''), job = entrada('', { maxlength: 30 }), sujo = { customer: false, job: false };
    cliente.addEventListener('input', function () { sujo.customer = true; }); job.addEventListener('input', function () { sujo.job = true; });
    var registro = camposRegistro(ref.car, t('repOut'), fotos, ref);
    function escolhido(c) {
      ref.car = c;
      dep.replaceChildren.apply(dep, c ? [c.reservedAt && h('p', { class: 'nota' }, t('fromReservation'))].filter(Boolean) : []);
      // Reserva preenche cliente e job, mas nunca por cima do que a pessoa já digitou.
      if (!sujo.customer) cliente.value = c && c.reservedCustomer || '';
      if (!sujo.job) job.value = c && c.reservedJob || '';
      var mi = document.getElementById('f-miles');
      if (mi) { mi.placeholder = c && c.miles !== null ? num(c.miles) : ''; mi.dispatchEvent(new Event('input')); }
    }
    var seletor = seletorCarro(lista, id, escolhido);
    var corpo = formulario('cars', id ? 'car/' + id : 'cars', t('lend'), [seletor, dep, h('div', { class: 'campos' },
      campo('customer', t('customer'), cliente), campo('phone', t('phone'), entrada('', { type: 'tel', maxlength: 30 })),
      campo('custCar', t('custCar'), entrada()), campo('custCity', t('custCity'), entrada('', { maxlength: 60 })), campo('job', t('job'), job),
      registro)], t('lend'), async function (d) {
      var r = await fazer('lend', Object.assign(d, { photos: fotos })); if (r.ok) ir('car/' + d.carId); return r;
    });
    if (ref.car) escolhido(ref.car);
    return corpo;
  }
  function telaVolta(id) {
    var l = R.achar(estado.loans, id), fotos = {};
    if (!l || l.in || !R.pode(eu(), 'takeBack')) return telaNada('loans');
    var c = carro(l.carId);
    // Carro que quebrou com o cliente: fecha o empréstimo e já vai para o conserto (milhas e fotos opcionais).
    var nota = campo('repairNote', t('repairNote'), h('textarea', { rows: 3, maxlength: 300 }), true), ajuda = h('p', { class: 'dica', role: 'status' });
    var chk = h('input', { type: 'checkbox', role: 'switch', name: 'toRepair', on: { change: function () {
      nota.hidden = !chk.checked; ajuda.textContent = chk.checked ? t('brokeHelp') : '';
    } } });
    nota.hidden = true;
    var quebrou = R.pode(eu(), 'repair') && !c.repair && [h('div', { class: 'campo largo' }, h('label', { class: 'chave' }, h('span', {}, t('brokeDown')), chk), ajuda), nota];
    return formulario('loans', 'loan/' + id, t('takeBack'), [resumoCarro(c),
      h('p', { class: 'nota' }, l.customer + ' · ' + dias(l) + ' · ' + t('goingOut') + ': ' + mi(l.out.miles) + ', ' + t('fuel').toLowerCase() + ' ' + l.out.fuel),
      h('div', { class: 'campos' }, quebrou, camposRegistro(c, t('repIn'), fotos))], t('takeBack'), async function (d) {
      d.toRepair = d.toRepair === 'on';
      if (!d.toRepair) delete d.repairNote;
      var r = await fazer('takeBack', Object.assign(d, { loanId: id, photos: fotos })); if (r.ok) ir('loan/' + id); return r;
    });
  }
  function paraLocal(iso) { var d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); }
  function escolha(opcoes, atual) {
    return opcoes.map(function (o) { return h('option', { value: o[0], selected: o[0] === atual }, o[1]); });
  }
  function telaEditarEmprestimo(id) {
    var l = R.achar(estado.loans, id);
    if (!l || !R.pode(eu(), 'editLoan')) return telaNada('loans');
    var carros = estado.cars.filter(function (c) { return c.id === l.carId || (!c.retiredAt && (l.in || R.situacao(estado, c) === 'ready')); })
      .sort(function (a, b) { return a.unit.localeCompare(b.unit, 'en', { numeric: true }); });
    var comb = R.COMBUSTIVEL.map(function (x) { return [x, x]; });
    var lados = [campo('outAt', t('goingOut') + ': ' + t('when'), h('input', { type: 'datetime-local', value: paraLocal(l.out.at), max: agoraLocal() })),
      campo('outMiles', t('goingOut') + ': ' + t('miles'), entrada(l.out.miles, { inputmode: 'numeric', maxlength: 9 })),
      campo('outFuel', t('goingOut') + ': ' + t('fuel'), h('select', {}, escolha(comb, l.out.fuel))),
      campo('outNotes', t('goingOut') + ': ' + t('notes'), h('textarea', { rows: 3, maxlength: 500 }, l.out.notes), true)];
    if (l.in) lados.push(campo('inAt', t('comingBack') + ': ' + t('when'), h('input', { type: 'datetime-local', value: paraLocal(l.in.at), max: agoraLocal() })),
      campo('inMiles', t('comingBack') + ': ' + t('miles'), entrada(l.in.miles, { inputmode: 'numeric', maxlength: 9 })),
      campo('inFuel', t('comingBack') + ': ' + t('fuel'), h('select', {}, escolha(comb, l.in.fuel))),
      campo('inNotes', t('comingBack') + ': ' + t('notes'), h('textarea', { rows: 3, maxlength: 500 }, l.in.notes), true));
    var contato = R.veContato(eu(), l) ? [campo('phone', t('phone'), entrada(l.phone, { type: 'tel', maxlength: 30 })), campo('custCity', t('custCity'), entrada(l.custCity, { maxlength: 60 }))] : [];
    return formulario('loans', 'loan/' + id, t('editLoan'), h('div', { class: 'campos' },
      campo('carId', t('car'), h('select', {}, escolha(carros.map(function (c) { return [c.id, c.unit + ' · ' + c.model + ' · ' + c.plate]; }), l.carId))),
      campo('customer', t('customer'), entrada(l.customer)), contato, campo('custCar', t('custCar'), entrada(l.custCar)), campo('job', t('job'), entrada(l.job, { maxlength: 30 })),
      lados), t('saveLoan'), async function (d) {
      var r = await fazer('editLoan', Object.assign(d, { loanId: id })); if (r.ok) ir('loan/' + id); return r;
    });
  }
  async function cancelarReserva(id, bt) {
    bt.disabled = true;
    var r = await fazer('cancelReservation', { carId: id });
    if (!r.ok) avisar(t(r.erro));
    desenhar();
  }
  // Reservar: só carro pronto. Sem telefone (a reserva não guarda dado de contato).
  function telaReservar(id) {
    if (!R.pode(eu(), 'lend')) return telaNada('cars');
    var lista = R.carrosPara(estado, 'reserve');
    if (id && !lista.some(function (c) { return c.id === id; })) return telaNada('cars');
    if (!lista.length) return semCarros('cars');
    var dep = h('div', { class: 'dep' });
    function escolhido(c) { dep.replaceChildren.apply(dep, []); }
    var corpo = formulario('cars', id ? 'car/' + id : 'cars', t('reserve'), [seletorCarro(lista, id, escolhido), dep, h('p', { class: 'nota' }, t('reserveHelp')),
      h('div', { class: 'campos' }, campo('customer', t('customer'), entrada()), campo('job', t('job'), entrada('', { maxlength: 30 })),
        campo('forDate', t('expectedOutLabel'), entrada('', { type: 'date' })),
        campo('note', t('notes'), h('textarea', { rows: 3, maxlength: 300 }), true))], t('reserve'), async function (d) {
      var r = await fazer('reserveCar', d); if (r.ok) ir('car/' + d.carId); return r;
    });
    if (id) escolhido(carro(id));
    return corpo;
  }
  async function desfazerBaixa(id, bt) {
    bt.disabled = true;
    var r = await fazer('unretireCar', { carId: id });
    if (!r.ok) avisar(t(r.erro));
    desenhar();
  }
  // Confirmação: tela própria com o aviso do que acontece (nada é apagado, dá para desfazer) e botão explícito.
  function telaAposentar(id) {
    var c = carro(id);
    if (!c || !R.pode(eu(), 'team') || c.retiredAt || c.reservedAt || R.emprestimoAberto(estado, id)) return telaNada('cars');
    return formulario('cars', 'car/' + id, t('retire'), [resumoCarro(c), h('p', { class: 'nota' }, t('retireHelp')),
      h('div', { class: 'campos' }, campo('note', t('retireNote'), h('textarea', { rows: 2, maxlength: 200 }), true))], t('retire'), async function (d) {
      var r = await fazer('retireCar', Object.assign(d, { carId: id })); if (r.ok) ir('cars'); return r;
    });
  }
  function telaConserto(id) {
    var c = carro(id);
    if (!c || !R.pode(eu(), 'repair') || R.situacao(estado, c) !== 'ready') return telaNada('cars');
    return formulario('cars', 'car/' + id, t('sendRepair'), [resumoCarro(c), h('div', { class: 'campos' }, campo('note', t('repairNote'), h('textarea', { rows: 3, maxlength: 300 }), true))], t('sendRepair'), async function (d) {
      var r = await fazer('sendRepair', Object.assign(d, { carId: id })); if (r.ok) ir('car/' + id); return r;
    });
  }
  function telaEditar(id) {
    var c = id ? carro(id) : {}, fotos = {};
    if (!c || !R.pode(eu(), 'editCar')) return telaNada('cars');
    return formulario('cars', id ? 'car/' + id : 'cars', t(id ? 'editCar' : 'addCar'), h('div', { class: 'campos' },
      campo('unit', t('unit'), entrada(c.unit, { maxlength: 8 })), campo('plate', t('plate'), entrada(c.plate, { maxlength: 12 })),
      campo('model', t('model'), entrada(c.model, { maxlength: 60 })), campo('year', t('year'), entrada(c.year, { inputmode: 'numeric', maxlength: 4 })),
      campo('color', t('color'), entrada(c.color, { maxlength: 30 })), campo('miles', t('miles'), entrada(c.miles, { inputmode: 'numeric', maxlength: 9 })),
      campo('oilNext', t('oilNext'), entrada(c.oilNext, { inputmode: 'numeric', maxlength: 9 })), campo('oilNextDate', t('oilNextDate'), entrada(c.oilNextDate, { type: 'date' })),
      campo('reg', t('reg'), entrada(c.reg, { maxlength: 20, placeholder: 'Jun 2028' })), campo('county', t('county'), entrada(c.county, { maxlength: 40 })),
      campo('vin', t('vin'), entrada(c.vin, { maxlength: 17, autocapitalize: 'characters', spellcheck: 'false' })),
      h('div', { class: 'campo', 'data-campo': 'photo' }, h('div', { class: 'fotos' }, caixaFoto('photo', fotos)))), t('save'), async function (d) {
      var r = await fazer(id ? 'editCar' : 'addCar', Object.assign(d, { carId: id, photo: fotos.photo })); if (r.ok) ir('car/' + r.id); return r;
    });
  }

  // ---------- histórico ----------
  function telaHistorico() {
    if (!R.pode(eu(), 'history')) return telaNada('cars');
    var dia = '', grupos = [];
    estado.log.slice().reverse().forEach(function (x) {
      var d = data(x.at);
      if (d !== dia) { dia = d; grupos.push([d, []]); }
      var liga = x.action === 'setPerm' || x.action === 'setActive', inf = Object.assign({}, x.info);
      if (inf.perm) inf.perm = t('p_' + inf.perm);
      if (x.action === 'retireCar') inf.note = inf.note ? ': ' + inf.note : '';
      var mud = (x.info.changes || []).map(function (m) {
        if (m.f === 'photo') return t('photo');
        if (!('from' in m) && !('to' in m)) return t(m.f); // telefone e cidade: só se diz que mudaram
        var v = /At$/.test(m.f) ? function (z) { return z == null ? '–' : data(z, true); } : function (z) { return z == null ? '–' : z; };
        return t(m.f) + ': ' + v(m.from) + ' → ' + v(m.to);
      }).join('; ');
      grupos[grupos.length - 1][1].push(h('li', {}, h('time', { datetime: x.at }, new Date(x.at).toLocaleTimeString(local(), { hour: 'numeric', minute: '2-digit' })),
        h('span', {}, h('b', {}, nome(x.byId)), ' ' + t('l_' + x.action + (x.info.toRepair ? 'Repair' : '') + (liga ? (x.info.on ? 'On' : 'Off') : ''), inf) + (mud ? ' (' + mud + ')' : ''))));
    });
    return moldura('history', [h('h1', { tabindex: '-1' }, t('history')), h('p', { class: 'nota' }, t('histSub')),
      grupos.length ? grupos.map(function (g) { return h('section', {}, h('h2', {}, g[0]), h('ul', { class: 'diario' }, g[1])); }) : h('p', { class: 'vazio' }, t('noHist'))]);
  }

  // ---------- equipe ----------
  function telaEquipe() {
    if (!R.pode(eu(), 'team')) return telaNada('cars');
    return moldura('team', [h('div', { class: 'titulo' }, h('h1', { tabindex: '-1' }, t('team')), elo(t('addUser'), 'newuser', 'bt sec')), h('p', { class: 'nota' }, t('teamSub')),
      h('div', { class: 'equipe' }, estado.users.map(function (u) {
        return h('section', { class: 'membro' + (u.active ? '' : ' off') }, h('h2', {}, u.name), h('p', { class: 'nota' }, t(u.role) + ' · ' + u.login + (u.active ? u.authId ? '' : ' · ' + t('pending') : ' · ' + t('inactive'))),
          u.role === 'admin' ? h('p', {}, t('adminAll')) : [R.PERMISSOES.map(function (p) {
            return h('label', { class: 'chave' }, h('span', {}, t('p_' + p)), h('input', { type: 'checkbox', role: 'switch', checked: !!u.perms[p], disabled: !u.active, on: { change: async function (ev) {
              var cx = ev.target; cx.disabled = true;
              var r = await fazer('setPerm', { userId: u.id, perm: p, on: cx.checked });
              cx.disabled = false;
              if (!r.ok) { cx.checked = !cx.checked; avisar(t(r.erro)); }
            } } }));
          }), h('div', { class: 'acoes' },
            u.active && botao(t('newCode'), async function (ev) {
              ev.target.disabled = true;
              var r = await fazer('newCode', { userId: u.id });
              if (r.ok) { convite = { name: u.name, login: u.login, code: r.code }; ir('code'); } else { avisar(t(r.erro)); desenhar(); }
            }, 'bt sec peq'),
            botao(t(u.active ? 'turnOff' : 'turnOn'), async function (ev) { ev.target.disabled = true; var r = await fazer('setActive', { userId: u.id, on: !u.active }); if (!r.ok) avisar(t(r.erro)); desenhar(); }, 'bt sec peq'))]);
      }))]);
  }
  function telaNovaPessoa() {
    if (!R.pode(eu(), 'team')) return telaNada('cars');
    return formulario('team', 'team', t('addUser'), h('div', { class: 'campos' }, campo('name', t('name'), entrada('', { maxlength: 60 })),
      campo('login', t('login'), entrada('', { maxlength: 30, autocapitalize: 'off', spellcheck: 'false' }))), t('addUser'), async function (d) {
      var r = await fazer('addUser', d);
      if (r.ok) { convite = { name: d.name.trim(), login: d.login.trim().toLowerCase(), code: r.code }; ir('code'); }
      return r;
    });
  }
  // O código só aparece aqui, uma vez: o banco guarda apenas a impressão digital dele.
  function telaConvite() {
    if (!R.pode(eu(), 'team') || !convite) return telaNada('team');
    var link = location.origin + location.pathname + '#/activate/' + convite.login + '/' + convite.code;
    return moldura('team', [elo('← ' + t('team'), 'team', 'voltar'), h('h1', { tabindex: '-1' }, t('codeTitle', { who: convite.name })), h('p', { class: 'nota' }, t('codeSub')),
      ficha([[t('login'), convite.login], [t('code'), convite.code.replace(/(.{4})(?=.)/g, '$1-')]]),
      h('div', { class: 'acoes' }, botao(t('copyLink'), function () {
        navigator.clipboard.writeText(link).then(function () { avisar(t('copied')); }, function (e) { console.error('[httd] não copiou:', e.name); avisar(t('copyFail')); });
      }))]);
  }
  function telaNada(aba) { return moldura(aba, [h('h1', { tabindex: '-1' }, t('notFound')), elo(t('cars'), 'cars')]); }

  // ---------- caminho ----------
  var ROTAS = { cars: telaCarros, car: telaCarro, loans: telaEmprestimos, loan: telaEmprestimo, editloan: telaEditarEmprestimo, lend: telaSaida, 'return': telaVolta,
    repair: telaConserto, reserve: telaReservar, retire: telaAposentar, edit: telaEditar, newcar: function () { return telaEditar(null); }, history: telaHistorico, team: telaEquipe, newuser: telaNovaPessoa, code: telaConvite };
  var rotaAntes = null;
  function desenhar() {
    document.documentElement.lang = lingua;
    document.title = t('app') + ' · Hail to the Dent';
    var p = location.hash.replace(/^#\/?/, '').split('/'), rota = p[0] || 'cars';
    emFormulario = false;
    if (rota !== 'code') convite = null;
    var tela = rota === 'activate' ? telaAtivar(p[1], p[2]) : !B.temSessao() ? telaEntrar() : !estado ? telaEsperar() : !eu() ? telaSemAcesso() : Object.prototype.hasOwnProperty.call(ROTAS, rota) ? ROTAS[rota](p[1]) : telaNada('cars');
    raiz.replaceChildren.apply(raiz, [].concat(tela));
    mostrarFotos();
    if (rotaAntes !== null && rotaAntes !== location.hash) {
      window.scrollTo(0, 0);
      var t1 = raiz.querySelector('h1'); if (t1) t1.focus({ preventScroll: true });
    }
    rotaAntes = location.hash;
  }
  window.addEventListener('hashchange', function () { desenhar(); if (!emFormulario) atualizar(); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) atualizar(); });
  desenhar(); atualizar();
})();
