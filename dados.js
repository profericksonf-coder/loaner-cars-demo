/* DADOS INVENTADOS. Nenhum carro, placa, telefone ou cliente daqui existe. */
(function (raiz) {
  'use strict';
  raiz.criarDemo = function (agora) {
    var fotos = { lf: 'frente.svg', rf: 'frente.svg', lr: 'traseira.svg', rr: 'traseira.svg', dash: 'painel.svg' };
    function ha(dias) {
      var x = new Date(agora);
      x.setDate(x.getDate() - dias);
      x.setHours(10, 15, 0, 0);
      return new Date(Math.min(x, agora - 6e4)).toISOString();
    }
    function reg(dias, miles, fuel, repId, notes) {
      return { at: ha(dias), miles: miles, fuel: fuel, repId: repId, notes: notes || '', photos: Object.assign({}, fotos) };
    }
    var modelos = [
      ['Nissan Versa', '2021', 'White', 48210, 52000], ['Toyota Corolla', '2020', 'Silver', 61340, 61700],
      ['Kia Forte', '2022', 'Black', 33875, 38000], ['Hyundai Elantra', '2021', 'Blue', 52960, 52500],
      ['Chevrolet Malibu', '2019', 'Gray', 78120, 82000], ['Toyota Camry', '2020', 'White', 66405, 70000],
      ['Nissan Sentra', '2022', 'Red', 29140, 33000], ['Honda Civic', '2019', 'Black', 71880, 75000],
      ['Ford Escape', '2020', 'Silver', 58730, 62000], ['Kia Soul', '2021', 'Green', 44015, 48000],
      ['Mazda 3', '2020', 'Gray', 50222, 54000], ['Chevrolet Trax', '2022', 'White', 25610, 30000],
      ['Dodge Charger', '2018', 'Black', 92110, 95000]];
    var cars = modelos.map(function (m, i) {
      var n = String(i + 1).padStart(2, '0');
      return { id: 'c' + (i + 1), unit: n, model: m[0], year: m[1], color: m[2], plate: 'TST 01' + n, miles: m[3], oilNext: m[4],
        vin: 'SAMPLEVIN00000' + n, reg: 'Jun 2027', county: 'Sample County', oilNextDate: null, photo: '', repair: null, retiredAt: null, retiredNote: null,
        reservedAt: null, reservedBy: null, reservedCustomer: null, reservedJob: null, reservedFor: null, reservedNote: null };
    });
    cars[4].repair = { note: 'Front brake pads', since: ha(3) };
    cars[10].repair = { note: 'Windshield crack', since: ha(1) };
    // reservado para um cliente (dados inventados): não conta como pronto
    Object.assign(cars[6], { reservedAt: ha(1), reservedBy: 'p2', reservedCustomer: 'Avery Sample', reservedJob: 'D-2087', reservedFor: new Date(agora + 2 * 864e5).toISOString().slice(0, 10), reservedNote: 'Picks up after lunch' });
    cars[12].retiredAt = ha(8); cars[12].retiredNote = 'Sold to a private buyer'; // vendido: fora da lista, nada apagado
    function loan(n, carId, customer, custCar, out, volta) {
      return { id: 'l' + n, carId: carId, customer: customer, custCity: 'Sample City, TX', phone: '(555) 555-010' + n, custCar: custCar, job: 'D-10' + n, createdBy: { 1: 'p2', 2: 'p3', 3: 'p3', 4: 'p2', 5: 'p2', 6: 'p3' }[n], out: out, in: volta || null };
    }
    function linha(dias, action, info) { return { at: ha(dias), byId: 'p1', action: action, info: info }; }
    return {
      versao: 1, cars: cars,
      users: [
        { id: 'p1', name: 'Manager', login: 'manager', role: 'admin', active: true, perms: {} },
        { id: 'p2', name: 'Alex (seller)', login: 'alex', role: 'seller', active: true, perms: {} },
        { id: 'p3', name: 'Sam (seller)', login: 'sam', role: 'seller', active: true, perms: {} }],
      loans: [
        loan(1, 'c1', 'Taylor Sample', '2022 Ford F-150', reg(24, 46890, '3/4', 'p2'), reg(11, 48210, '1/2', 'p2')),
        loan(2, 'c2', 'Jordan Example', '2021 Honda CR-V', reg(19, 61340, 'F', 'p3')),
        loan(3, 'c3', 'Casey Demo', '2020 Ram 1500', reg(9, 33875, '3/4', 'p2', 'Small scratch on rear bumper')),
        loan(4, 'c6', 'Morgan Test', '2023 Toyota RAV4', reg(6, 66405, 'F', 'p3')),
        loan(5, 'c8', 'Riley Sample', '2019 Chevrolet Tahoe', reg(2, 71880, '1/2', 'p2')),
        loan(6, 'c12', 'Jamie Example', '2021 Nissan Rogue', reg(0, 25610, 'F', 'p3'))],
      log: [
        linha(24, 'lend', { unit: '01', who: 'Taylor Sample' }), linha(19, 'lend', { unit: '02', who: 'Jordan Example' }),
        linha(11, 'takeBack', { unit: '01', who: 'Taylor Sample' }), linha(9, 'lend', { unit: '03', who: 'Casey Demo' }),
        linha(6, 'lend', { unit: '06', who: 'Morgan Test' }), linha(3, 'sendRepair', { unit: '05', note: 'Front brake pads' }),
        linha(2, 'lend', { unit: '08', who: 'Riley Sample' }), linha(1, 'sendRepair', { unit: '11', note: 'Windshield crack' }),
        linha(0, 'lend', { unit: '12', who: 'Jamie Example' }), linha(1, 'reserveCar', { unit: '07', who: 'Avery Sample' }), linha(8, 'retireCar', { unit: '13', note: 'Sold to a private buyer' })]
    };
  };
})(typeof self !== 'undefined' ? self : globalThis);
