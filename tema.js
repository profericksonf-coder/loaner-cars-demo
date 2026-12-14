/* Tema dia/noite. Carrega no <head>, antes da tela aparecer, para não piscar branco no escuro.
   A pessoa escolhe light (dia) ou dark (noite). Antes da primeira escolha, vale o tema do aparelho. */
(function () {
  'use strict';
  var CH = 'httd-tema', OPCOES = ['light', 'dark'];
  var aparelho = window.matchMedia('(prefers-color-scheme: dark)');
  var escolha = null;
  try { var g = localStorage.getItem(CH); if (OPCOES.indexOf(g) >= 0) escolha = g; }
  catch (e) { console.warn('[httd] tema: sem acesso ao armazenamento', e.name); }

  function atual() { return escolha || (aparelho.matches ? 'dark' : 'light'); }
  function aplicar() {
    var escuro = atual() === 'dark';
    document.documentElement.setAttribute('data-tema', escuro ? 'dark' : 'light');
    document.querySelector('meta[name=theme-color]').content = escuro ? '#1b1e21' : '#ffffff';
  }
  aparelho.addEventListener('change', aplicar);
  aplicar();

  window.Tema = {
    OPCOES: OPCOES,
    atual: atual,
    escolher: function (v) {
      if (OPCOES.indexOf(v) < 0) return;
      escolha = v;
      try { localStorage.setItem(CH, v); } catch (e) { console.warn('[httd] tema: não consegui guardar a escolha', e.name); }
      aplicar();
    }
  };
})();
