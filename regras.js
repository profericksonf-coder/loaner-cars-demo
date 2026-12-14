/* Regras do app, SEM tela e SEM rede (testadas em tests/regras.test.mjs).
   O banco repete as mesmas regras (função act): a tela nunca é a única trava. */
(function (raiz) {
  'use strict';
  var PERMISSOES = ['lend', 'takeBack', 'repair', 'editCar', 'history'];
  var FOTOS = ['lf', 'rf', 'lr', 'rr', 'dash'];
  var FOTOS_EXTRA = ['x1', 'x2', 'wash', 'receipt'];
  var COMBUSTIVEL = ['E', '1/8', '1/4', '3/8', '1/2', '5/8', '3/4', '7/8', 'F'];
  var ALERTA_OLEO = 500, ALERTA_OLEO_DIAS = 14;

  function pode(u, p) {
    if (!u || !u.active) return false;
    if (u.role === 'admin') return true;
    return p !== 'team' && !!(u.perms && u.perms[p]);
  }
  function achar(l, id) { return l.find(function (x) { return x.id === id; }); }
  function emprestimoAberto(e, carId) {
    return e.loans.find(function (l) { return l.carId === carId && !l.in; });
  }
  // A situação é calculada, nunca digitada: carro com empréstimo aberto está fora.
  function situacao(e, car) {
    if (emprestimoAberto(e, car.id)) return 'out';
    return car.repair ? 'repair' : 'ready';
  }
  function diasFora(loan, agora) {
    var a = new Date(loan.out.at), b = new Date(loan.in ? loan.in.at : agora);
    var d = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
    return Math.max(0, Math.round(d / 864e5));
  }
  // Troca de óleo vence por milhas ou por data, o que vier primeiro.
  function oleo(car, agora) {
    var passou = car.oilNext && car.miles !== null ? car.miles - car.oilNext : null, falta = null;
    if (car.oilNextDate) {
      var h = new Date(agora);
      falta = Math.round((Date.parse(car.oilNextDate) - Date.UTC(h.getFullYear(), h.getMonth(), h.getDate())) / 864e5);
    }
    if (passou !== null && passou >= 0) return { tipo: 'over', milhas: passou };
    if (falta !== null && falta <= 0) return { tipo: 'dateOver', data: car.oilNextDate };
    if (passou !== null && -passou <= ALERTA_OLEO) return { tipo: 'soon', milhas: -passou };
    return falta !== null && falta <= ALERTA_OLEO_DIAS ? { tipo: 'dateSoon', data: car.oilNextDate } : null;
  }
  function dia(v) {
    var d = new Date(v + 'T00:00:00Z');
    return /^20\d\d-\d\d-\d\d$/.test(v) && !isNaN(d) && d.toISOString().slice(0, 10) === v ? v : null;
  }
  function texto(v, max) { return String(v == null ? '' : v).trim().slice(0, max || 120); }
  function milhas(v) {
    var s = String(v == null ? '' : v).replace(/[,\s]/g, '');
    return /^\d{1,7}$/.test(s) ? Number(s) : null;
  }
  function erro(cod, campo) { return { ok: false, erro: cod, campo: campo }; }
  function novoId(p, lista) {
    var n = lista.reduce(function (m, x) { return Math.max(m, Number(String(x.id).slice(1)) || 0); }, 0);
    return p + (n + 1);
  }

  function checarRegistro(d, agora, pessoas) {
    var at = new Date(d.at);
    if (!d.at || isNaN(at)) return erro('errDate', 'at');
    if (at.getTime() > agora + 60000) return erro('errFuture', 'at');
    if (milhas(d.miles) === null) return erro('errMiles', 'miles');
    if (COMBUSTIVEL.indexOf(d.fuel) < 0) return erro('errFuel', 'fuel');
    var p = achar(pessoas, d.repId);
    if (!p || !p.active) return erro('errRep', 'repId');
    if (!FOTOS.every(function (f) { return d.photos && d.photos[f]; })) return erro('errPhotos', 'photos');
    return null;
  }
  function registroDe(d) {
    return { at: new Date(d.at).toISOString(), miles: milhas(d.miles), fuel: d.fuel, repId: d.repId,
      notes: texto(d.notes, 500), photos: Object.assign({}, d.photos) };
  }

  var PRECISA = { lend: 'lend', takeBack: 'takeBack', sendRepair: 'repair', endRepair: 'repair',
    editCar: 'editCar', addCar: 'editCar', setPerm: 'team', setActive: 'team', addUser: 'team', newCode: 'team' };

  var ACOES = {
    lend: function (e, d, agora) {
      var car = achar(e.cars, d.carId);
      if (!car) return erro('errCar');
      if (situacao(e, car) !== 'ready') return erro('errNotReady');
      if (!texto(d.customer)) return erro('errCustomer', 'customer');
      var falha = checarRegistro(d, agora, e.users);
      if (falha) return falha;
      var loan = { id: novoId('l', e.loans), carId: car.id, customer: texto(d.customer), phone: texto(d.phone, 30),
        custCar: texto(d.custCar), custCity: texto(d.custCity, 60), job: texto(d.job, 30), out: registroDe(d), in: null };
      e.loans.push(loan);
      car.miles = Math.max(car.miles, loan.out.miles);
      return { ok: true, id: loan.id, info: { unit: car.unit, who: loan.customer } };
    },
    takeBack: function (e, d, agora) {
      var loan = achar(e.loans, d.loanId);
      if (!loan || loan.in) return erro('errClosed');
      var falha = checarRegistro(d, agora, e.users);
      if (falha) return falha;
      if (new Date(d.at) < new Date(loan.out.at)) return erro('errBefore', 'at');
      if (loan.out.miles !== null && milhas(d.miles) < loan.out.miles) return erro('errMilesLess', 'miles');
      var car = achar(e.cars, loan.carId);
      loan.in = registroDe(d);
      car.miles = Math.max(car.miles, loan.in.miles);
      return { ok: true, id: loan.id, info: { unit: car.unit, who: loan.customer } };
    },
    sendRepair: function (e, d, agora) {
      var car = achar(e.cars, d.carId);
      if (!car) return erro('errCar');
      if (situacao(e, car) !== 'ready') return erro('errNotReady');
      if (!texto(d.note)) return erro('errNote', 'note');
      car.repair = { note: texto(d.note, 300), since: new Date(agora).toISOString() };
      return { ok: true, id: car.id, info: { unit: car.unit, note: car.repair.note } };
    },
    endRepair: function (e, d) {
      var car = achar(e.cars, d.carId);
      if (!car || !car.repair) return erro('errCar');
      car.repair = null;
      return { ok: true, id: car.id, info: { unit: car.unit } };
    },
    addCar: function (e, d) { return salvarCarro(e, d, null); },
    editCar: function (e, d) {
      var car = achar(e.cars, d.carId);
      return car ? salvarCarro(e, d, car) : erro('errCar');
    },
    addUser: function (e, d) {
      var nome = texto(d.name, 60), login = texto(d.login, 30).toLowerCase();
      if (!nome) return erro('errName', 'name');
      if (!/^[a-z0-9._-]{3,30}$/.test(login)) return erro('errLogin', 'login');
      if (e.users.some(function (x) { return x.login === login; })) return erro('errLoginDup', 'login');
      var u = { id: novoId('p', e.users), name: nome, login: login, role: 'seller', active: true, perms: {} };
      e.users.push(u);
      return { ok: true, id: u.id, info: { who: nome } };
    },
    newCode: function (e, d) { // o código em si nasce no banco
      var u = achar(e.users, d.userId);
      if (!u || u.role === 'admin') return erro('errAdmin');
      return u.active ? { ok: true, id: u.id, info: { who: u.name } } : erro('errPerm');
    },
    setPerm: function (e, d) {
      var u = achar(e.users, d.userId);
      if (!u || u.role === 'admin') return erro('errAdmin');
      if (PERMISSOES.indexOf(d.perm) < 0) return erro('errPerm');
      u.perms[d.perm] = !!d.on;
      return { ok: true, id: u.id, info: { who: u.name, perm: d.perm, on: !!d.on } };
    },
    setActive: function (e, d) {
      var u = achar(e.users, d.userId);
      if (!u || u.role === 'admin') return erro('errAdmin');
      u.active = !!d.on;
      return { ok: true, id: u.id, info: { who: u.name, on: !!d.on } };
    }
  };

  function salvarCarro(e, d, car) {
    var unit = texto(d.unit, 8), id = car && car.id;
    if (!unit) return erro('errUnit', 'unit');
    if (e.cars.some(function (c) { return c.id !== id && c.unit === unit; })) return erro('errUnitDup', 'unit');
    if (!texto(d.model)) return erro('errModel', 'model');
    if (!/^(19|20)\d\d$/.test(texto(d.year))) return erro('errYear', 'year');
    if (!texto(d.plate, 12)) return erro('errPlate', 'plate');
    if (milhas(d.miles) === null) return erro('errMiles', 'miles');
    if (texto(d.oilNext) && milhas(d.oilNext) === null) return erro('errMiles', 'oilNext');
    if (texto(d.oilNextDate) && !dia(texto(d.oilNextDate))) return erro('errDay', 'oilNextDate');
    var dados = { unit: unit, model: texto(d.model, 60), year: texto(d.year), color: texto(d.color, 30),
      plate: texto(d.plate, 12).toUpperCase(), miles: milhas(d.miles), oilNext: milhas(d.oilNext),
      vin: texto(d.vin, 17).toUpperCase(), reg: texto(d.reg, 20), county: texto(d.county, 40),
      oilNextDate: dia(texto(d.oilNextDate)), photo: d.photo || (car && car.photo) || '' };
    if (!car) {
      car = Object.assign({ id: novoId('c', e.cars), repair: null }, dados);
      e.cars.push(car);
      return { ok: true, id: car.id, info: { unit: unit } };
    }
    var mudou = Object.keys(dados).filter(function (k) { return car[k] !== dados[k]; })
      .map(function (k) { return { f: k, from: car[k], to: dados[k] }; });
    if (!mudou.length) return erro('errNothing');
    Object.assign(car, dados);
    return { ok: true, id: car.id, info: { unit: unit, changes: mudou } };
  }

  /* Única porta para mudar qualquer coisa: confere a permissão, valida, muda uma CÓPIA
     e escreve no histórico quem fez. Nenhuma ação apaga. */
  function aplicar(estado, atorId, acao, d, agora) {
    var ator = achar(estado.users, atorId);
    if (!Object.prototype.hasOwnProperty.call(PRECISA, acao) || !pode(ator, PRECISA[acao])) return erro('errPerm');
    var e = JSON.parse(JSON.stringify(estado));
    var r = ACOES[acao](e, d, agora);
    if (!r.ok) return r;
    e.log.push({ at: new Date(agora).toISOString(), byId: ator.id, action: acao, info: r.info });
    return { ok: true, estado: e, id: r.id };
  }

  raiz.Regras = { PERMISSOES: PERMISSOES, FOTOS: FOTOS, FOTOS_EXTRA: FOTOS_EXTRA, COMBUSTIVEL: COMBUSTIVEL,
    pode: pode, achar: achar, emprestimoAberto: emprestimoAberto, situacao: situacao, diasFora: diasFora,
    oleo: oleo, milhas: milhas, aplicar: aplicar };
})(typeof self !== 'undefined' ? self : globalThis);
