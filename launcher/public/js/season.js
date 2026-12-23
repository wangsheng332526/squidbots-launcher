'use strict';
// Holiday look (user 23/12: B, the garland): a date, a setting (seasonal), an attribute on <html>. No animation.
const Season = (() => {
  // The date of the player's PC, 20 December to 2 January included: '' out of season, 'noel' until the 26th, then 'an'.
  function when(day = new Date()) {
    const m = day.getMonth(), d = day.getDate();
    if (m === 11 && d >= 20) return d <= 26 ? 'noel' : 'an';
    return m === 0 && d <= 2 ? 'an' : '';
  }
  const active = () => (App.state.settings?.seasonal === false || App.state.smoke ? '' : when());
  const HOLLY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#3f9b6a" d="M11 13C8 14 7 12 4 14c0-3-2-3-2-6 3 1 3-1 6 0 2 1 3 3 3 5zM13 13c3 1 4-1 7 1 0-3 2-3 2-6-3 1-3-1-6 0-2 1-3 3-3 5z"/><g fill="#d9596a"><circle cx="12" cy="15" r="2.6"/><circle cx="8.800" cy="18.500" r="2.400"/><circle cx="15.200" cy="18.500" r="2.400"/></g></svg>';
  // The greeting of the home page, drawn by the page: it follows the language and the redraws.
  function note() {
    const season = active();
    return season ? `<span class="season-note">${HOLLY}<span>${esc(season === 'noel' ? t('season.merry', 'Merry Christmas') : t('season.newYear', 'Happy New Year'))}</span></span>` : '';
  }
  // At start, when the setting changes, and once an hour (the launcher often stays open for days).
  function apply() {
    const root = document.documentElement, season = active();
    if ((root.dataset.season || '') === season) return;
    if (season) root.dataset.season = season; else delete root.dataset.season;
    if (App.state.tab === 'home') App.render();
  }
  setInterval(apply, 3600000);
  return { when, note, apply };
})();
