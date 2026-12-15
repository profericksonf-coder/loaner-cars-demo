/* Demonstração: tudo fica na memória desta página. Nada é enviado a lugar nenhum e recarregar volta ao início. */
(function () {
  'use strict';
  var R = window.Regras, dados = window.criarDemo(Date.now()), uid = 'p1';
  function copia(x) { return JSON.parse(JSON.stringify(x)); }
  function codigo() {
    var letras = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    return Array.from(crypto.getRandomValues(new Uint8Array(12)), function (n) { return letras[n % letras.length]; }).join('');
  }
  window.Banco = {
    temSessao: function () { return !!uid; },
    uid: function () { return uid; },
    entrar: async function (login) { // qualquer senha serve: é demonstração
      var u = dados.users.find(function (x) { return x.login === login.trim().toLowerCase(); });
      if (!u) return { ok: false, erro: 'errSignIn' };
      uid = u.id;
      return { ok: true };
    },
    ativar: async function () { return { ok: true }; },
    sair: async function () { uid = null; },
    carregar: async function () {
      var e = copia(dados);
      e.users.forEach(function (u) { u.authId = u.id; });
      // Mesma regra do banco: telefone e cidade só para a administradora e para quem entregou o carro.
      var eu = e.users.find(function (u) { return u.id === uid; });
      dados.loans.forEach(function (l, i) {
        if (!R.veContato(eu, l)) { e.loans[i].phone = ''; e.loans[i].custCity = ''; }
      });
      return e;
    },
    agir: async function (acao, d) {
      var r = R.aplicar(dados, uid, acao, d, Date.now());
      if (!r.ok) return r;
      dados = r.estado;
      return { ok: true, id: r.id, code: acao === 'addUser' || acao === 'newCode' ? codigo() : undefined };
    },
    enviarFoto: async function (arq) { return URL.createObjectURL(arq); },
    verFotos: async function (nomes) {
      var m = {};
      nomes.forEach(function (n) { m[n] = n; });
      return m;
    }
  };
})();
