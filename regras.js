/* Regras do app, SEM tela e SEM rede (testadas em tests/regras.test.mjs).
   O banco repete as mesmas regras (função act): a tela nunca é a única trava. */
(function (raiz) {
  'use strict';
  var PERMISSOES = ['lend', 'takeBack', 'repair', 'editCar', 'editLoan', 'history'];
  var FOTOS = ['lf', 'rf', 'lr', 'rr', 'dash'];
  var FOTOS_EXTRA = ['x1', 'x2', 'wash', 'receipt'];
  var MAX_EXTRAS = 20; // x1..x20: o botão "+ Add photo" acrescenta uma caixa por toque
  // Nome de foto aceito: as cinco obrigatórias, wash, receipt e x1..x20 (mesma regra de private.checar no banco).
  function fotoValida(k) { return FOTOS.indexOf(k) >= 0 || k === 'wash' || k === 'receipt' || /^x([1-9]|1[0-9]|20)$/.test(k); }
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
  // Carro vendido (aposentado) tem situação própria: não está pronto, nem fora, nem em conserto.
  // Reservado = pronto, mas guardado para um cliente: não conta como pronto e não vai para conserto nem é vendido.
  function situacao(e, car) {
    if (emprestimoAberto(e, car.id)) return 'out';
    if (car.retiredAt) return 'retired';
    if (car.repair) return 'repair';
    return car.reservedAt ? 'reserved' : 'ready';
  }
  // Carros que podem ser escolhidos numa caixa de seleção: entregar = pronto ou reservado; reservar = só pronto. Ordem por unidade.
  function carrosPara(e, acao) {
    var ok = acao === 'lend' ? ['ready', 'reserved'] : ['ready'];
    return e.cars.filter(function (c) { return ok.indexOf(situacao(e, c)) >= 0; })
      .sort(function (a, b) { return String(a.unit).localeCompare(String(b.unit), 'en', { numeric: true }); });
  }
  function limparReserva(car) {
    car.reservedAt = null; car.reservedBy = null; car.reservedCustomer = null; car.reservedJob = null; car.reservedFor = null; car.reservedNote = null;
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

  function checarRegistro(d, agora, pessoas, folga) {
    var at = new Date(d.at);
    if (!d.at || isNaN(at)) return erro('errDate', 'at');
    if (at.getTime() > agora + 60000) return erro('errFuture', 'at');
    if (milhas(d.miles) === null && !(folga && !texto(d.miles))) return erro('errMiles', 'miles');
    if (COMBUSTIVEL.indexOf(d.fuel) < 0) return erro('errFuel', 'fuel');
    var p = achar(pessoas, d.repId);
    if (!p || !p.active) return erro('errRep', 'repId');
    // Carro que quebrou pode voltar sem fotos (guincho); as que vierem têm de ter nome de foto válido.
    if (Object.keys(d.photos || {}).some(function (f) { return !fotoValida(f); })
      || (!folga && !FOTOS.every(function (f) { return d.photos && d.photos[f]; }))) return erro('errPhotos', 'photos');
    return null;
  }
  function registroDe(d) {
    return { at: new Date(d.at).toISOString(), miles: milhas(d.miles), fuel: d.fuel, repId: d.repId,
      notes: texto(d.notes, 500), photos: Object.assign({}, d.photos) };
  }

  var PRECISA = { lend: 'lend', takeBack: 'takeBack', sendRepair: 'repair', endRepair: 'repair',
    editCar: 'editCar', addCar: 'editCar', editLoan: 'editLoan', reserveCar: 'lend', cancelReservation: 'lend', retireCar: 'team', unretireCar: 'team', setPerm: 'team', setActive: 'team', addUser: 'team', newCode: 'team' };

  // Telefone e cidade: só a administradora e quem LANÇOU a entrega no app (não o "Delivered by"); o banco aplica a mesma regra.
  function veContato(ator, loan) {
    return !!ator && ator.active && (ator.role === 'admin' || (!!loan.createdBy && loan.createdBy === ator.id));
  }
  function fuso(v) { var t = new Date(v).getTime(); return isNaN(t) ? null : t; }

  var ACOES = {
    lend: function (e, d, agora, ator) {
      var car = achar(e.cars, d.carId);
      if (!car) return erro('errCar', 'carId');
      if (car.retiredAt) return erro('errRetired');
      if (['ready', 'reserved'].indexOf(situacao(e, car)) < 0) return erro('errNotReady'); // reservado pode sair: é o cliente chegando
      if (!texto(d.customer)) return erro('errCustomer', 'customer');
      var falha = checarRegistro(d, agora, e.users);
      if (falha) return falha;
      var loan = { id: novoId('l', e.loans), carId: car.id, customer: texto(d.customer), phone: texto(d.phone, 30),
        custCar: texto(d.custCar), custCity: texto(d.custCity, 60), job: texto(d.job, 30), createdBy: ator.id, out: registroDe(d), in: null };
      e.loans.push(loan);
      car.miles = Math.max(car.miles, loan.out.miles);
      limparReserva(car); // a reserva sai na mesma operação da entrega
      return { ok: true, id: loan.id, info: { unit: car.unit, who: loan.customer } };
    },
    takeBack: function (e, d, agora, ator) {
      var loan = achar(e.loans, d.loanId);
      if (!loan || loan.in) return erro('errClosed');
      var car = achar(e.cars, loan.carId), conserto = d.toRepair === true;
      if (conserto) {
        if (!pode(ator, 'repair')) return erro('errPerm');
        if (!texto(d.repairNote)) return erro('errNote', 'repairNote');
        if (car.repair) return erro('errNotReady');
      }
      var falha = checarRegistro(d, agora, e.users, conserto);
      if (falha) return falha;
      if (new Date(d.at) < new Date(loan.out.at)) return erro('errBefore', 'at');
      var m = milhas(d.miles);
      if (loan.out.miles !== null && m !== null && m < loan.out.miles) return erro('errMilesLess', 'miles');
      loan.in = registroDe(d);
      loan.in.toRepair = conserto;
      if (m !== null) car.miles = Math.max(car.miles, m);
      var info = { unit: car.unit, who: loan.customer };
      if (conserto) {
        car.repair = { note: texto(d.repairNote, 300), since: new Date(agora).toISOString() };
        info.toRepair = true; info.note = car.repair.note;
      }
      return { ok: true, id: loan.id, info: info };
    },
    editLoan: function (e, d, agora, ator) {
      var loan = achar(e.loans, d.loanId);
      if (!loan) return erro('errLoan');
      var carAntes = achar(e.cars, loan.carId), novo = carAntes;
      if (texto(d.carId)) { novo = achar(e.cars, d.carId); if (!novo) return erro('errCar', 'carId'); }
      if (!texto(d.customer)) return erro('errCustomer', 'customer');
      var outAt = fuso(d.outAt);
      if (outAt === null) return erro('errDate', 'outAt');
      if (outAt > agora + 60000) return erro('errFuture', 'outAt');
      var outMi = milhas(d.outMiles);
      if (outMi === null && (texto(d.outMiles) || !loan.legacy)) return erro('errMiles', 'outMiles');
      if (COMBUSTIVEL.indexOf(d.outFuel) < 0) return erro('errFuel', 'outFuel');
      var inAt = null, inMi = null, inFuel = null, inNotes = null;
      if (loan.in) {
        inAt = fuso(d.inAt);
        if (inAt === null) return erro('errDate', 'inAt');
        if (inAt > agora + 60000) return erro('errFuture', 'inAt');
        if (inAt < outAt) return erro('errBefore', 'inAt');
        inMi = milhas(d.inMiles);
        if (inMi === null && (texto(d.inMiles) || !loan.in.toRepair)) return erro('errMiles', 'inMiles');
        if (COMBUSTIVEL.indexOf(d.inFuel) < 0) return erro('errFuel', 'inFuel');
        inNotes = texto(d.inNotes, 500);
      }
      if (outMi !== null && inMi !== null && inMi < outMi) return erro('errMilesLess', 'inMiles');
      if (novo.id !== carAntes.id && novo.retiredAt) return erro('errRetired', 'carId'); // trocar PARA carro aposentado, nunca
      if (novo.id !== carAntes.id && novo.reservedAt) return erro('errNotReady', 'carId'); // trocar PARA carro reservado, nunca
      if (novo.id !== carAntes.id && !loan.in && situacao(e, novo) !== 'ready') return erro('errNotReady', 'carId');
      var ve = veContato(ator, loan);
      var campos = [['customer', loan.customer, texto(d.customer)], ['car', carAntes.unit, novo.unit],
        ['phone', loan.phone || '', ve ? texto(d.phone, 30) : loan.phone || ''], ['custCity', loan.custCity || '', ve ? texto(d.custCity, 60) : loan.custCity || ''],
        ['custCar', loan.custCar || '', texto(d.custCar)], ['job', loan.job || '', texto(d.job, 30)],
        ['outAt', loan.out.at, new Date(outAt).toISOString()], ['outMiles', loan.out.miles, outMi],
        ['outFuel', loan.out.fuel, d.outFuel], ['outNotes', loan.out.notes || '', texto(d.outNotes, 500)]];
      if (loan.in) campos.push(['inAt', loan.in.at, new Date(inAt).toISOString()], ['inMiles', loan.in.miles, inMi],
        ['inFuel', loan.in.fuel, d.inFuel], ['inNotes', loan.in.notes || '', inNotes]);
      var mudou = campos.filter(function (c) { return /At$/.test(c[0]) ? fuso(c[1]) !== fuso(c[2]) : c[1] !== c[2]; }).map(function (c) {
        // Telefone e cidade são privados: o histórico só diz que mudaram.
        return c[0] === 'phone' || c[0] === 'custCity' ? { f: c[0] } : { f: c[0], from: c[1], to: c[2] };
      });
      if (!mudou.length) return erro('errNothing');
      loan.carId = novo.id; loan.customer = texto(d.customer); loan.custCar = texto(d.custCar); loan.job = texto(d.job, 30);
      if (ve) { loan.phone = texto(d.phone, 30); loan.custCity = texto(d.custCity, 60); }
      loan.out.at = new Date(outAt).toISOString(); loan.out.miles = outMi; loan.out.fuel = d.outFuel; loan.out.notes = texto(d.outNotes, 500);
      if (loan.in) { loan.in.at = new Date(inAt).toISOString(); loan.in.miles = inMi; loan.in.fuel = d.inFuel; loan.in.notes = inNotes; }
      // Milhas do carro só sobem; o carro antigo não é mexido (o valor de antes é desconhecido).
      novo.miles = Math.max(novo.miles || 0, outMi || 0, inMi || 0);
      return { ok: true, id: loan.id, info: { unit: novo.unit, who: loan.customer, changes: mudou } };
    },
    sendRepair: function (e, d, agora) {
      var car = achar(e.cars, d.carId);
      if (!car) return erro('errCar');
      if (car.retiredAt) return erro('errRetired');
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
    // Aposentar = o carro foi vendido: sai da lista, mas nada é apagado. Só a administradora ('team').
    retireCar: function (e, d, agora) {
      var car = achar(e.cars, d.carId);
      if (!car) return erro('errCar');
      if (car.retiredAt) return erro('errRetired');
      if (emprestimoAberto(e, car.id)) return erro('errNotReady'); // com cliente: primeiro tem que ser recebido
      if (car.reservedAt) return erro('errNotReady'); // reservado: cancela a reserva antes de vender
      var nota = texto(d.note, 200);
      car.retiredAt = new Date(agora).toISOString(); car.retiredNote = nota || null;
      return { ok: true, id: car.id, info: nota ? { unit: car.unit, note: nota } : { unit: car.unit } };
    },
    unretireCar: function (e, d) {
      var car = achar(e.cars, d.carId);
      if (!car) return erro('errCar');
      if (!car.retiredAt) return erro('errNothing');
      car.retiredAt = null; car.retiredNote = null;
      return { ok: true, id: car.id, info: { unit: car.unit } };
    },
    // Reservar: só carro pronto. Guarda cliente, job, data prevista e observação (sem telefone); quem tem 'lend' reserva e cancela.
    reserveCar: function (e, d, agora, ator) {
      var car = achar(e.cars, d.carId);
      if (!car) return erro('errCar', 'carId');
      if (car.retiredAt) return erro('errRetired');
      if (situacao(e, car) !== 'ready') return erro('errNotReady'); // com cliente, em conserto ou já reservado
      var cliente = texto(d.customer), prevista = texto(d.forDate);
      if (!cliente) return erro('errCustomer', 'customer');
      if (prevista && !dia(prevista)) return erro('errDay', 'forDate');
      car.reservedAt = new Date(agora).toISOString(); car.reservedBy = ator.id; car.reservedCustomer = cliente;
      car.reservedJob = texto(d.job, 30) || null; car.reservedFor = dia(prevista); car.reservedNote = texto(d.note, 300) || null;
      return { ok: true, id: car.id, info: { unit: car.unit, who: cliente } };
    },
    cancelReservation: function (e, d) {
      var car = achar(e.cars, d.carId);
      if (!car) return erro('errCar');
      if (!car.reservedAt) return erro('errNothing');
      var quem = car.reservedCustomer;
      limparReserva(car);
      return { ok: true, id: car.id, info: { unit: car.unit, who: quem } };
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
    var r = ACOES[acao](e, d, agora, ator);
    if (!r.ok) return r;
    e.log.push({ at: new Date(agora).toISOString(), byId: ator.id, action: acao, info: r.info });
    return { ok: true, estado: e, id: r.id };
  }

  raiz.Regras = { PERMISSOES: PERMISSOES, FOTOS: FOTOS, FOTOS_EXTRA: FOTOS_EXTRA, MAX_EXTRAS: MAX_EXTRAS, fotoValida: fotoValida, COMBUSTIVEL: COMBUSTIVEL,
    pode: pode, achar: achar, emprestimoAberto: emprestimoAberto, situacao: situacao, carrosPara: carrosPara, diasFora: diasFora,
    oleo: oleo, milhas: milhas, veContato: veContato, aplicar: aplicar };
})(typeof self !== 'undefined' ? self : globalThis);
