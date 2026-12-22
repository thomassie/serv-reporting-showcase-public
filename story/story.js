/* Annual report as a story told in steps (D3 v7), drawn into one element:

     <div id="serv-story" data-base=""></div>

   data-base        where data/story.json lives (default: next to the page)
   data-sticky-top  height in px of a fixed header on the host page (default 0)

   The text scrolls, one graphic is held in view and changes with the step whose text has passed a line on the
   screen (scrolly.js). Same pattern as "From Syria to Germany": chapters hold steps, a step names a scene, a
   scene draws once and returns update(step, duration).
   Reads data/story.js (or, if that script is not loaded, data/story.json), written by 03_analysis/08_story_data.R from the same figures as the PDF report. Every
   number in the text is computed here from that file; none is typed.
   One meaning per colour: ink = the figure a step is about; aqua = its companion series; blue = raises the result;
   red = lowers the result; grey = the year before and everything else.
   Code and comments are English; all text shown on the page is German. */
(function () {
  'use strict';

  const root = document.getElementById('serv-story');
  if (!root || typeof d3 === 'undefined') return;
  const BASE = root.dataset.base ? root.dataset.base.replace(/\/?$/, '/') : '';
  root.classList.add('sv');
  root.style.setProperty('--sticky-top', (Math.max(0, parseFloat(root.dataset.stickyTop || '0')) || 0) + 'px');

  // ---------- formats (Swiss: apostrophe as thousands separator, typographic minus) ----------
  const LOC = d3.formatLocale({ decimal: '.', thousands: '’', grouping: [3], currency: ['', ''], minus: '−' });
  const num = (v, d = 1) => (v == null || Number.isNaN(v) ? '–' : LOC.format(`,.${d}f`)(v));
  const signed = (v, d = 1) => (+v.toFixed(d) > 0 ? '+' : '') + num(v, d);
  const pct = (x, d = 0) => `${num(100 * x, d)} %`;
  const signedPct = (x) => `${signed(100 * x, 0)} %`;
  const mrd = (v) => `${num(v / 1000, 1)} Mrd.`;
  const mio = (v, d = 1) => `${num(v, d)} Mio.`;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DUR = REDUCED ? 0 : 600;
  const BASIS = { published: 'publiziert', derived: 'abgeleitet', modelled: 'modelliert', calibrated: 'kalibriert', total: '' };

  root.innerHTML = `
<header class="masthead wrap" id="sv-top">
  <img class="masthead__logo" src="${BASE}assets/serv_logo.svg" alt="SERV" width="120">
  <div class="masthead__title">
  <p class="eyebrow">Jahresbericht als Geschichte</p>
  <h1 id="sv-h1"></h1>
  <p class="lede" id="sv-lede"></p>
  <p class="notice"><strong>Mockup mit synthetischen Daten.</strong> Kein Bericht der SERV: Die Daten auf Stufe Police sind
    erfunden und auf publizierte Kennzahlen kalibriert. <a href="#sv-method">Grundlagen</a></p>
  </div>
</header>
<div class="totop wrap"><a href="#sv-top" id="sv-totop"><svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M5 9V1.5M1.5 5L5 1.5L8.5 5"/></svg>Start</a></div>
<div class="wrap">
  <div class="story">
    <div class="story__graphic">
      <div class="story__figure" id="sv-figure">
        <div class="story__head">
          <p class="eyebrow" id="sv-kicker"></p>
          <p class="story__title" id="sv-title"></p>
        </div>
        <div class="legend" id="sv-key"></div>
        <div class="chart" id="sv-chart" aria-hidden="true"></div>
        <p class="note" id="sv-note"></p>
      </div>
    </div>
    <div class="story__steps" id="sv-steps"></div>
  </div>
  <section class="method" id="sv-method" aria-labelledby="sv-h-method"></section>
</div>`;
  const $ = (id) => root.querySelector('#sv-' + id);

  // data/story.js holds the same data as a script, so the page also opens straight from disk (file://),
  // where fetch() is blocked. Without it the JSON file is fetched.
  (window.SERV_STORY_DATA ? Promise.resolve(window.SERV_STORY_DATA) : fetch(BASE + 'data/story.json')
    .then((r) => { if (!r.ok) throw new Error('Daten konnten nicht geladen werden (' + r.status + ').'); return r.json(); }))
    .then(start)
    .catch((err) => { $('steps').innerHTML = '<p class="error">' + esc(err.message) + '</p>'; });

  function start(D) {
    const { fy, py } = D.meta;
    const key = (label) => D.key.find((r) => r.label === label);
    const line = (table, name) => table.find((r) => r.line === name);
    const of = (rows, year) => rows.find((r) => r.year === year);
    const result = { fy: of(D.results, fy).mio, py: of(D.results, py).mio };
    const exposure = key('Exposure per 31.12.'), booked = key('Prämienerlöse (gebucht)'), earned = key('Verdiente Prämien');
    const expenseTotal = key('Schadenaufwand'), capital = key('Kapital per 31.12.');
    const stockFy = of(D.stocks, fy), stockPy = of(D.stocks, py);
    const bridgeOf = (label) => D.bridge.find((b) => b.label === label).change;
    const h1 = { fy: of(D.outlook.half_year, fy), next: of(D.outlook.half_year, fy + 1) };

    $('h1').textContent = `Das Geschäftsjahr ${fy}`;
    $('lede').textContent = `Mehr Geschäft, aber ein tieferes Ergebnis: Diese Seite führt Schritt für Schritt durch das Geschäftsjahr ${fy}. Sie zeigt, wie die Zahlen zustande kommen, weshalb sie sich verändert haben und was für ${fy + 1} bereits feststeht.`;

    // ---------- the steps ----------
    // scene: which graphic; focus / show / late: what the graphic emphasises at this step (read by the scene's update);
    // alt: what the graphic shows at this step, for screen readers.
    const best = d3.greatest(D.results, (r) => r.mio), worst = d3.least(D.results, (r) => r.mio);
    const otherBridge = bridgeOf('Umschuldungen') + bridgeOf('Personal- und Sachaufwand') + bridgeOf('Finanzerfolg und Übriges') + bridgeOf('Zinsertrag aus Geldanlagen');
    const newVintage = D.premiums.vintages[0], earnedTotal = d3.sum(D.premiums.vintages, (v) => v.current);
    const unearned = line(D.balance, 'Unverdiente Prämien');
    const flowFy = of(D.claims.flows, fy), flowPy = of(D.claims.flows, py);
    const topCase = D.claims.cases[0];
    const exp = (name) => line(D.expense, name);
    const releases = exp('Veränderung Rückstellungen für gemeldete Schäden');
    const regionsByChange = [...D.regions].sort((a, b) => b.change - a.change);
    const industriesByChange = [...D.industries].sort((a, b) => b.change - a.change);
    const up = D.countries.filter((c) => c.change > 0), down = D.countries.filter((c) => c.change < 0);
    const andList = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} und ${xs[xs.length - 1]}`);
    const bal = (name) => line(D.balance, name);
    const moreLess = (change) => (change < 0 ? 'weniger' : 'mehr');

    const CH = [
      { n: 1, id: 'year', title: 'Das Jahr in drei Zahlen', steps: [
        { scene: 'figure', kpi: 'exposure',
          text: `<p>Das Exposure ist die Summe aller Risiken, für die die Versicherung einsteht: die laufenden Policen und die Zusagen, die sie bereits gegeben hat.</p>
                 <p>Ende ${fy} beläuft es sich auf <strong>${mrd(exposure.current)} CHF</strong>. Das sind ${pct(Math.abs(exposure.change_rel))} ${moreLess(exposure.change)} als ein Jahr zuvor.</p>`,
          alt: `Exposure ${mrd(exposure.current)} CHF; Vorjahr ${mrd(exposure.prior)} CHF.` },
        { scene: 'figure', kpi: 'booked',
          text: `<p>Die Prämienerlöse sind die Prämien für die Policen, die im Lauf des Jahres ausgestellt wurden.</p>
                 <p>${fy} belaufen sie sich auf <strong>${mio(booked.current)} CHF</strong>, ${pct(Math.abs(booked.change_rel))} ${moreLess(booked.change)} als ${py}.</p>`,
          alt: `Prämienerlöse ${mio(booked.current)} CHF; Vorjahr ${mio(booked.prior)} CHF.` },
        { scene: 'figure', kpi: 'result',
          text: `<p>Unter dem Strich bleibt ein Unternehmenserfolg von <strong>${mio(result.fy)} CHF</strong>. Im Vorjahr lag er bei ${mio(result.py)} CHF.</p>`,
          alt: `Unternehmenserfolg ${mio(result.fy)} CHF; Vorjahr ${mio(result.py)} CHF.` },
        { scene: 'results', focus: [py, fy],
          text: `<p>Mehr Geschäft und trotzdem ein tieferes Ergebnis: Bei einer Exportrisikoversicherung ist das nichts Ungewöhnliches, denn ihr Ergebnis schwankt von Jahr zu Jahr stark.</p>
                 <p>Die Grafik zeigt den Unternehmenserfolg seit ${D.results[0].year}. Er reicht von <strong>${mio(worst.mio)} CHF</strong> im Jahr ${worst.year} bis <strong>${mio(best.mio)} CHF</strong> im Jahr ${best.year}.</p>
                 <p>Woran es ${fy} lag, zeigen die folgenden Kapitel der Reihe nach.</p>`,
          alt: `Unternehmenserfolg pro Jahr von ${D.results[0].year} bis ${fy}; ${py} und ${fy} hervorgehoben.` },
      ] },
      { n: 2, id: 'result', title: 'Das Ergebnis', steps: [
        { scene: 'bridge', show: 1, focus: 0,
          text: `<p>Die Grafik baut sich in diesem Kapitel Schritt für Schritt auf. Sie beginnt links mit dem Ergebnis des Jahres ${py}, <strong>${mio(result.py)} CHF</strong>.</p>
                 <p>Säule für Säule kommt hinzu, was das Ergebnis ${fy} erhöht oder gesenkt hat.</p>`,
          alt: `Brücke vom Ergebnis ${py} zum Ergebnis ${fy}; erster Balken: ${mio(result.py)} CHF.` },
        { scene: 'bridge', show: 2, focus: 1,
          text: `<p>Zuerst die verdienten Prämien: Sie verändern das Ergebnis um <strong>${signed(bridgeOf('Verdiente Prämien'))} Mio. CHF</strong>.</p>
                 <p>Gemessen daran, wie stark die Prämienerlöse gewachsen sind, ist das wenig. Weshalb das so ist, erklärt das Kapitel «Prämien».</p>`,
          alt: `Verdiente Prämien: ${signed(bridgeOf('Verdiente Prämien'))} Mio. CHF.` },
        { scene: 'bridge', show: 3, focus: 2,
          text: `<p>Den Ausschlag gibt der Schadenaufwand. Er beläuft sich auf ${mio(expenseTotal.current)} CHF, nach ${mio(expenseTotal.prior)} CHF im Vorjahr, und verändert das Ergebnis damit um <strong>${signed(bridgeOf('Schadenaufwand'))} Mio. CHF</strong>.</p>
                 <p>Kein anderer Posten fällt annähernd so stark ins Gewicht.</p>
                 <p class="note">Der Schadenaufwand ${fy} ist kalibriert: Er ist so angesetzt, dass das Jahr mit dem publizierten Ergebnis schliesst.</p>`,
          alt: `Schadenaufwand: ${signed(bridgeOf('Schadenaufwand'))} Mio. CHF, der grösste Schritt.` },
        { scene: 'bridge', show: 7, focus: [3, 4, 5, 6],
          text: `<p>Hinzu kommen mehrere kleinere Posten: die Umschuldungen, die Kosten, der Finanzerfolg und die Zinsen. Zusammen senken sie das Ergebnis um weitere <strong>${num(-otherBridge)} Mio. CHF</strong>.</p>
                 <p>Die Erträge aus den Umschuldungsabkommen laufen nach und nach aus, und die Geldanlagen werfen bei tieferen Zinsen weniger ab.</p>`,
          alt: `Umschuldungen, Personal- und Sachaufwand, Finanzerfolg und Zinsertrag: zusammen ${signed(otherBridge)} Mio. CHF.` },
        { scene: 'bridge', show: 8, focus: 7,
          text: `<p>Am Ende steht das Ergebnis ${fy}: <strong>${mio(result.fy)} CHF</strong>.</p>
                 <p>Es ist weiterhin positiv, und der Rückgang hat im Wesentlichen eine Ursache: die Schäden.</p>`,
          alt: `Letzter Balken: Ergebnis ${fy}, ${mio(result.fy)} CHF.` },
      ] },
      { n: 3, id: 'premiums', title: 'Prämien', steps: [
        { scene: 'premiumYears', focus: [fy],
          text: `<p>${fy} hat die Versicherung Prämien von <strong>${mio(booked.current)} CHF</strong> gebucht, verdient hat sie aber nur <strong>${mio(earned.current)} CHF</strong>. Die Grafik stellt die beiden Grössen für jedes Jahr nebeneinander.</p>
                 <p>Der Unterschied hat einen einfachen Grund: Die Prämie wird eingenommen, sobald eine Police ausgestellt ist. Verdient ist sie erst, wenn die Versicherung das Risiko auch getragen hat, also nach und nach über die Jahre der Deckung.</p>`,
          alt: `Gebuchte und verdiente Prämien pro Jahr; ${fy}: ${mio(booked.current)} CHF gebucht, ${mio(earned.current)} CHF verdient.` },
        { scene: 'vintages', focus: [newVintage.vintage],
          text: `<p>20 Prozent jeder Prämie gelten sofort als verdient, der Rest verteilt sich über die Laufzeit der Police.</p>
                 <p>Die Grafik zeigt, aus welchen Jahrgängen die verdienten Prämien ${fy} stammen. Das Neugeschäft des Jahres steuert erst <strong>${mio(newVintage.current)} CHF</strong> bei, also ${pct(newVintage.current / earnedTotal)}. Der grössere Teil stammt aus Policen, die in früheren Jahren ausgestellt wurden.</p>`,
          alt: `Verdiente Prämien ${fy} nach Ausstellungsjahr der Police; Neugeschäft des Jahres: ${mio(newVintage.current)} CHF.` },
        { scene: 'contracted', focus: [fy + 1],
          text: `<p>Der noch nicht verdiente Teil geht nicht verloren. Er steht als unverdiente Prämie in der Bilanz: Ende ${fy} sind es <strong>${mio(unearned.current, 0)} CHF</strong>, ${num(unearned.current - unearned.prior)} Mio. CHF mehr als ein Jahr zuvor.</p>
                 <p>Die Grafik zeigt, in welchen Jahren diese Prämien zu Ertrag werden. <strong>${mio(D.outlook.contracted_next)} CHF</strong> davon entfallen bereits auf ${fy + 1}.</p>`,
          alt: `Bereits angelegte verdiente Prämien der Jahre ${fy + 1} bis ${D.premiums.contracted[D.premiums.contracted.length - 1].year} aus den Ende ${fy} bestehenden Policen.` },
      ] },
      { n: 4, id: 'claims', title: 'Schäden', steps: [
        { scene: 'flows', focus: [fy],
          text: `<p>${fy} hat die Versicherung Schäden von <strong>${mio(flowFy.paid)} CHF</strong> bezahlt, ${num(flowFy.paid - flowPy.paid)} Mio. CHF mehr als im Vorjahr.</p>
                 <p>Gleichzeitig sind <strong>${mio(flowFy.recovered)} CHF</strong> zurückgeflossen. Rückflüsse sind Beträge, die die Versicherung aus früher entschädigten Fällen nachträglich zurückerhält.</p>`,
          alt: `Schadenzahlungen und Rückflüsse pro Jahr; ${fy}: ${mio(flowFy.paid)} CHF bezahlt, ${mio(flowFy.recovered)} CHF zurückgeflossen.` },
        { scene: 'cases', focus: [topCase.label],
          text: `<p>Ein einziger Fall prägt das Bild: ein Geschäft in ${esc(topCase.label)}, für das <strong>${mio(topCase.paid)} CHF</strong> ausbezahlt wurden. Das sind ${pct(topCase.share)} aller Schadenzahlungen des Jahres.</p>
                 <p>Die Grafik zeigt die grössten Fälle einzeln und fasst die übrigen zusammen. Neu eingetreten sind ${fy} insgesamt ${D.claims.new_cases} Schadenfälle.</p>`,
          alt: `Schadenzahlungen ${fy} nach Fall; der grösste Fall, ${topCase.label}: ${mio(topCase.paid)} CHF.` },
        { scene: 'expense', focus: 1,
          text: `<p>Eine Schadenzahlung ist allerdings noch kein Aufwand. Wer einen Schaden entschädigt, erhält dafür eine Forderung gegenüber dem Schuldner. Aufwand entsteht erst in dem Mass, wie diese Forderung im Wert berichtigt werden muss, und wenn Rückstellungen gebildet werden: für gemeldete Schäden und für die Risiken im Bestand.</p>
                 <p>${fy} trifft beides zusammen: Die Wertberichtigung beträgt <strong>${mio(-exp('Wertberichtigung auf Forderungen aus Schäden').current)} CHF</strong>, und weil der Bestand gewachsen ist, steigen auch die Rückstellungen. In der Grafik steht ${fy} jeweils unten; rote Balken erhöhen den Aufwand.</p>
                 <p class="note">Die Wertberichtigung ${fy} ist der eine kalibrierte Wert dieses Berichts.</p>`,
          alt: `Zusammensetzung des Schadenaufwands ${fy}: Wertberichtigung ${num(exp('Wertberichtigung auf Forderungen aus Schäden').current)}, Rückstellungen für gemeldete Schäden ${num(releases.current)}, Rückstellungen für Risiken im Bestand ${num(exp('Veränderung Rückstellungen für Risiken im Bestand').current)} Mio. CHF.` },
        { scene: 'expense', focus: 0,
          text: `<p>Aussergewöhnlich war nicht ${fy}, sondern das Vorjahr. ${py} wurden grosse Fälle ausbezahlt, für die bereits Rückstellungen bestanden. Diese wurden aufgelöst, was die Rechnung um <strong>${mio(releases.prior)} CHF</strong> entlastete: in der Grafik der blaue Balken.</p>
                 <p>Der Schadenaufwand ${py} betrug deshalb nur ${mio(expenseTotal.prior)} CHF. So gesehen kehrt ${fy} zum Üblichen zurück.</p>`,
          alt: `Zusammensetzung des Schadenaufwands ${py}: Auflösung von Rückstellungen für gemeldete Schäden von ${mio(releases.prior)} CHF.` },
      ] },
      { n: 5, id: 'stock', title: 'Bestand', steps: [
        { scene: 'exposure', focus: [fy],
          text: `<p>Ende ${fy} beläuft sich das Exposure auf <strong>${mrd(stockFy.exposure)} CHF</strong>. Die Obergrenze dafür ist der Verpflichtungsrahmen; in der Grafik ist er als Linie eingezeichnet.</p>
                 <p>Bei einem Rahmen von ${mrd(stockFy.ceiling)} CHF ist er zu <strong>${pct(stockFy.ceiling_share)}</strong> ausgeschöpft, nach ${pct(stockPy.ceiling_share)} ein Jahr zuvor.</p>`,
          alt: `Exposure per Jahresende von ${D.stocks[0].year} bis ${fy} und Verpflichtungsrahmen; ${fy}: ${mrd(stockFy.exposure)} CHF, ${pct(stockFy.ceiling_share)} des Rahmens.` },
        { scene: 'regions', focus: [regionsByChange[0].label, regionsByChange[regionsByChange.length - 1].label],
          text: `<p>Woher kommt das Wachstum? Die Grafik zeigt die Veränderung je Region. Am stärksten legt ${esc(regionsByChange[0].label)} zu (<strong>${signed(regionsByChange[0].change, 0)} Mio. CHF</strong>). In ${esc(regionsByChange[regionsByChange.length - 1].label)}, der grössten Region, geht das Exposure dagegen zurück.</p>
                 <p>Nach Ländern betrachtet wächst es am stärksten in ${andList(up.map((c) => esc(c.label)))}; am deutlichsten sinkt es in ${andList(down.map((c) => esc(c.label)))}.</p>`,
          alt: `Veränderung des Exposures ${fy} nach Region; grösster Zuwachs ${regionsByChange[0].label}, ${signed(regionsByChange[0].change, 0)} Mio. CHF.` },
        { scene: 'industries', focus: [industriesByChange[0].label],
          text: `<p>Nach Branchen entfällt der grösste Zuwachs auf ${esc(industriesByChange[0].label)}: <strong>${signed(industriesByChange[0].change, 0)} Mio. CHF</strong>, mehr als die Hälfte des gesamten Wachstums.</p>`,
          alt: `Veränderung des Exposures ${fy} nach Branche; grösster Zuwachs ${industriesByChange[0].label}, ${signed(industriesByChange[0].change, 0)} Mio. CHF.` },
      ] },
      { n: 6, id: 'balance', title: 'Bilanz', steps: [
        { scene: 'balance', focus: ['Unverdiente Prämien', 'Rückstellungen', 'Forderungen aus Schäden und Restrukturierungen'],
          text: `<p>All das schlägt sich in der Bilanz nieder. Auf der Passivseite nehmen die unverdienten Prämien um <strong>${num(bal('Unverdiente Prämien').current - bal('Unverdiente Prämien').prior)} Mio. CHF</strong> zu und die Rückstellungen um <strong>${num(bal('Rückstellungen').current - bal('Rückstellungen').prior)} Mio. CHF</strong>.</p>
                 <p>Auf der Aktivseite stehen <strong>${num(bal('Forderungen aus Schäden und Restrukturierungen').current - bal('Forderungen aus Schäden und Restrukturierungen').prior)} Mio. CHF</strong> mehr Forderungen aus Schäden: Die Versicherung hat mehr ausbezahlt, als zurückgeflossen ist.</p>`,
          alt: `Bilanz per Ende ${fy}: Aktiven und Passiven von je ${mio(bal('Total Aktiven').current, 0)} CHF, mit den Veränderungen zum Vorjahr.` },
        { scene: 'balance', focus: ['Kapital'],
          text: `<p>Das Kapital wächst um das Jahresergebnis auf <strong>${mio(capital.current, 0)} CHF</strong>.</p>
                 <p>Es ist das Polster für Jahre, in denen die Schäden höher ausfallen als die Prämien.</p>`,
          alt: `Hervorgehoben: Kapital ${mio(capital.current, 0)} CHF, ${signed(capital.change)} Mio. CHF.` },
      ] },
      { n: 7, id: 'outlook', title: `Ausblick ${fy + 1}`, steps: [
        { scene: 'exposure', late: true, focus: [fy + 0.5],
          text: `<p>Seit ${fy + 1} gilt ein neuer Verpflichtungsrahmen von ${mrd(D.meta.ceiling_next)} CHF.</p>
                 <p>Die Ausschöpfung sinkt dadurch auf <strong>${pct(h1.next.ceiling_share)}</strong>, obwohl das Exposure bis zum ${esc(D.meta.report_date)} weiter auf <strong>${mrd(h1.next.exposure)} CHF</strong> gestiegen ist.</p>`,
          alt: `Exposure mit dem Stand per ${D.meta.report_date}: ${mrd(h1.next.exposure)} CHF bei einem Rahmen von ${mrd(D.meta.ceiling_next)} CHF.` },
        { scene: 'halfYear', focus: ['earned', 'contracted'],
          text: `<p>Ein Teil des Jahres ${fy + 1} steht bereits fest: Aus den Policen, die Ende ${fy} bestanden, werden ${fy + 1} Prämien von <strong>${mio(D.outlook.contracted_next)} CHF</strong> verdient, unabhängig vom Neugeschäft.</p>
                 <p>Im ersten Halbjahr hat die Versicherung Prämien von <strong>${mio(h1.next.earned)} CHF</strong> verdient und Schäden von <strong>${mio(h1.next.paid)} CHF</strong> bezahlt. Die Kacheln stellen diese Werte dem ersten Halbjahr ${fy} gegenüber.</p>
                 <p class="note">Das ist keine Prognose: Gezeigt ist, was bis zum ${esc(D.meta.report_date)} gebucht ist.</p>`,
          alt: `Erstes Halbjahr ${fy + 1} im Vergleich zum ersten Halbjahr ${fy}: verdiente Prämien ${mio(h1.next.earned)} CHF, Schadenzahlungen ${mio(h1.next.paid)} CHF.` },
      ] },
    ];

    // Where a chapter's figures stand in the other two versions. The addresses hold on the published site;
    // a page opened from disk has no report next to it and names the places without linking.
    const ONLINE = /^https?:$/.test(location.protocol);
    const doc = (file, label) => (ONLINE ? `<a href="${esc(file)}">${label}</a>` : label);
    const refOf = (c) => {
      const s = D.sections.find((r) => r.id === c.id);
      if (!s) return '';
      const sheets = s.sheets.split(', ');
      return `<p class="ref">Zum Nachschlagen: ${doc(D.meta.files.pdf, 'Bericht (PDF)')}, ${s.pdf_number ? `Kapitel ${esc(s.pdf_number)} ` : ''}«${esc(s.pdf_title)}» ·
        ${doc(D.meta.files.xlsx, 'Arbeitsmappe (Excel)')}, ${sheets.length > 1 ? 'Blätter' : 'Blatt'} ${sheets.map((x) => `«${esc(x)}»`).join(' und ')}</p>`;
    };

    const STEPS = [];
    $('steps').innerHTML = CH.map((c) => `
      <section class="chapter" id="sv-ch-${c.id}" aria-labelledby="sv-h-${c.id}">
        <div class="chapter__head"><p class="chapter__num">Kapitel ${c.n}</p><h2 id="sv-h-${c.id}">${esc(c.title)}</h2></div>
        ${c.steps.map((s, k) => { const i = STEPS.push({ ...s, ch: c }) - 1;
          return `<div class="step" data-i="${i}"><div class="step__text">${s.text}${k === c.steps.length - 1 ? refOf(c) : ''}<p class="sr">Grafik: ${esc(s.alt)}</p></div></div>`; }).join('')}
      </section>`).join('');

    // ---------- method ----------
    const basisRows = (table) => table.filter((r) => r.basis !== 'total').map((r) =>
      `<tr><td>${esc(r.line)}</td><td class="n">${num(r.current)}</td><td>${BASIS[r.basis]}</td></tr>`).join('');
    $('method').innerHTML = `
      <h2 id="sv-h-method">Grundlagen</h2>
      <p>Policen, Exposure, Prämien, Schadenfälle und Zahlungen sind synthetisch und auf die publizierten Kennzahlen der SERV kalibriert. Erfolgsrechnung und Bilanz ${py} entsprechen den publizierten Schlüsselzahlen. Für ${fy} sind nur das Jahresergebnis und das Kapital publiziert; die übrigen Posten sind <em>abgeleitet</em> (folgen aus den synthetischen Daten), <em>modelliert</em> (nach einer festen Regel fortgeschrieben) oder <em>kalibriert</em>.</p>
      <p>Kalibriert ist ein einziger Wert: die Bewertung der Forderungen aus Schäden Ende ${fy}. Sie ist so angesetzt, dass das Jahr mit dem publizierten Ergebnis schliesst. Der Schadenaufwand ${fy} ist damit keine unabhängige Schätzung.</p>
      <details><summary>Erfolgsrechnung und Bilanz ${fy} mit Grundlage (Mio. CHF)</summary>
        <table><thead><tr><th>Posten</th><th class="n">${fy}</th><th>Grundlage</th></tr></thead>
        <tbody>${basisRows(D.income)}${basisRows(D.balance)}</tbody></table></details>
      <p>Dieselben Zahlen stehen im klassischen ${doc(D.meta.files.pdf, 'Jahresbericht (PDF)')} und in der ${doc(D.meta.files.xlsx, 'Arbeitsmappe (Excel)')}: Alle drei Fassungen beruhen auf derselben Auswertung.</p>`;

    // ---------- the graphic ----------
    const chart = $('chart');
    let scene = null, update = null, shownCh = null, gone = 0;
    const svgIn = (w, h) => d3.select(chart).append('svg').attr('width', w).attr('height', h).attr('viewBox', `0 0 ${w} ${h}`);
    const sw = (cls, label, shape = 'sw') => `<span><i class="${shape} ${cls}"></i>${label}</span>`;
    const dimmed = (sel, isOn, dur) => sel.transition().duration(dur).style('opacity', (d, i) => (isOn(d, i) ? 1 : 0.28));
    const asList = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);

    // tooltip: what is under the pointer (hover, or tap on a touch screen)
    const tip = document.createElement('div');
    tip.className = 'tooltip'; tip.hidden = true;
    const hideTip = () => { tip.hidden = true; };
    chart.addEventListener('pointermove', (e) => {
      const t = e.target.closest('[data-tip]');
      if (!t) return hideTip();
      tip.innerHTML = t.dataset.tip; tip.hidden = false;
      const box = chart.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top;
      tip.style.left = Math.max(0, Math.min(box.width - tip.offsetWidth, x + 14)) + 'px';
      tip.style.top = Math.max(0, y - tip.offsetHeight - 12) + 'px';
    });
    chart.addEventListener('pointerleave', hideTip);
    const tipHtml = (title, rows) => `<strong>${esc(title)}</strong>${rows.map(([k, v]) => `<span>${esc(k)}<b>${v}</b></span>`).join('')}`;

    // ----- tiles: a few figures, each with its change -----
    function drawTiles(items) {
      return () => {
        const grid = d3.select(chart).append('div').attr('class', 'tiles');
        const tile = grid.selectAll('div').data(items).join('div').attr('class', 'tile');
        tile.append('p').attr('class', 'tile__label').text((d) => d.label);
        tile.append('p').attr('class', 'tile__value').html((d) => d.value);
        tile.append('p').attr('class', 'tile__change').html((d) => d.change);
        return (s) => tile.classed('is-on', (d) => asList(s.focus).includes(d.id));
      };
    }
// ----- figure: one number filling the graphic, then a mark for the change, then the value of the year before -----
    // items: { id, value, prior (as shown, e.g. '11.4'), unit, better: 'up' | 'down' (which direction is an improvement) }
    // the marks, in a box of m by m: a triangle with slightly rounded corners (pointing up), and a filled circle
    const triangle = (m) => {
      const pts = [[m / 2, 0.06 * m], [m, 0.94 * m], [0, 0.94 * m]], r = 0.1 * m;   // centred in the box, so up and down sit level
      const toward = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [a[0] + (b[0] - a[0]) * r / l, a[1] + (b[1] - a[1]) * r / l]; };
      return pts.map((p, i) => { const a = toward(p, pts[(i + 2) % 3]), b = toward(p, pts[(i + 1) % 3]);
        return `${i ? 'L' : 'M'}${a[0].toFixed(2)},${a[1].toFixed(2)}Q${p[0].toFixed(2)},${p[1].toFixed(2)} ${b[0].toFixed(2)},${b[1].toFixed(2)}`; }).join('') + 'Z';
    };
    const dot = (m) => { const r = 0.36 * m; return `M${m / 2 - r},${m / 2}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0Z`; };
    const markSw = (cls, label, d, down) => `<span><svg class="mk" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path class="${cls}" d="${d}"${down ? ' transform="translate(0,12) scale(1,-1)"' : ''}/></svg>${label}</span>`;
    function drawFigure(items) {
      return (w, h) => {
        const svg = svgIn(w, h).attr('class', 'figure');
        const big = svg.append('text').attr('class', 'figure__value');
        const mark = svg.append('path').attr('class', 'figure__mark');
        const prev = svg.append('text').attr('class', 'figure__prior');
        const DIGIT = 0.69;                               // height of a Fira Sans figure in em
        const digitH = 0.6 * h, m0 = 0.2 * digitH;        // the number takes 60 % of the height; the mark is much smaller
        const place = (d) => {
          big.text(d.value).style('font-size', digitH / DIGIT + 'px');
          const fit = Math.min(1, (w - m0 * 1.35) / big.node().getComputedTextLength());   // too wide: shrink all parts alike
          const fs = fit * digitH / DIGIT, m = fit * m0, below = Math.max(34, 0.1 * h);
          const base = (h - fit * digitH - below) / 2 + fit * digitH;   // number and comparison together sit in the middle
          big.style('font-size', fs + 'px').attr('x', -0.04 * fs).attr('y', base);
          const dir = d.value === d.prior ? 0 : d.change > 0 ? 1 : -1;
          const x = big.node().getComputedTextLength() + 0.35 * m, y = base - m;
          mark.attr('d', dir ? triangle(m) : dot(m))
            .attr('transform', dir < 0 ? `translate(${x},${y + m}) scale(1,-1)` : `translate(${x},${y})`)
            .attr('class', 'figure__mark ' + (!dir ? 'c-grey' : (dir > 0) === (d.better === 'up') ? 'c-blue' : 'c-red'));
          prev.text(`${py}: ${d.prior} ${d.unit}`).attr('x', 0).attr('y', base + below);
        };
        // each figure is a graphic of its own (see sceneKey): it is drawn anew and, when it comes in through the
        // fade, builds up in three beats
        return (s, dur, entering) => {
          const parts = [big, mark, prev];
          parts.forEach((p) => p.interrupt());
          place(items.find((it) => it.id === s.kpi));
          if (entering && DUR) parts.forEach((p, i) => p.style('opacity', 0).transition().delay(i * 0.75 * DUR).duration(DUR).style('opacity', 1));
          else parts.forEach((p) => p.style('opacity', 1));
        };
      };
    }
    const figureItem = (id, row, d, scale, unit, better) => ({ id, unit, better, change: row.change,
      value: num(row.current / scale, d), prior: num(row.prior / scale, d),
      label: row.label.replace(' per 31.12.', '').replace(' (gebucht)', '') });
    const halfTile = (id, label, a, b, d = 1) => ({ id, label, value: `${num(a, d)}<small> Mio. CHF</small>`,
      change: `${signed(a - b, d)} Mio. <span>ggü. 1. Halbjahr ${fy}</span>` });

    // ----- columns per year: one series, two side by side, or stacked; optionally a step line and a late column -----
    function drawColumns({ rows, series, mode = 'group', stepLine, xLabel = (d) => d.x, digits = 1 }) {
      return (w, h) => {
        const m = { t: 22, r: 8, b: 26, l: 44 }, svg = svgIn(w, h);
        const total = (d) => (mode === 'stack' ? d3.sum(series, (s) => d[s.key]) : d3.max(series, (s) => d[s.key]));
        const lo = Math.min(0, d3.min(rows, (d) => d3.min(series, (s) => d[s.key])));
        const hi = Math.max(d3.max(rows, total), stepLine ? d3.max(rows, (d) => d[stepLine.key]) : 0);
        const x = d3.scaleBand().domain(rows.map((d) => d.x)).range([m.l, w - m.r]).padding(0.22);
        const y = d3.scaleLinear().domain([lo, hi]).nice(5).range([h - m.b, m.t]);
        svg.append('g').attr('class', 'grid').selectAll('line').data(y.ticks(5)).join('line')
          .attr('x1', m.l).attr('x2', w - m.r).attr('y1', y).attr('y2', y).classed('is-zero', (d) => d === 0);
        svg.append('g').attr('class', 'axis').selectAll('text').data(y.ticks(5)).join('text')
          .attr('x', m.l - 8).attr('y', y).attr('dy', '0.32em').attr('text-anchor', 'end').text((d) => num(d, 0));
        const col = svg.append('g').selectAll('g').data(rows).join('g').attr('class', 'col').classed('is-late', (d) => d.late);
        const inner = d3.scaleBand().domain(series.map((s) => s.key)).range([0, x.bandwidth()]).padding(mode === 'group' ? 0.08 : 0);
        col.each(function (d) {
          let base = 0;
          const g = d3.select(this).attr('data-tip', tipHtml(xLabel(d), series.map((s) => [s.label, num(d[s.key], digits)])
            .concat(stepLine ? [[stepLine.label, num(d[stepLine.key], digits)]] : [])));
          g.append('rect').attr('class', 'hit').attr('x', x(d.x)).attr('y', m.t).attr('width', x.bandwidth()).attr('height', h - m.b - m.t);
          series.forEach((s) => {
            const v = d[s.key], y0 = mode === 'stack' ? base : 0, y1 = y0 + v;
            g.append('rect').attr('class', s.cls)
              .attr('x', x(d.x) + (mode === 'group' ? inner(s.key) : 0)).attr('width', mode === 'group' ? inner.bandwidth() : x.bandwidth())
              .attr('y', y(Math.max(y0, y1))).attr('height', Math.abs(y(y0) - y(y1)));
            base = y1;
          });
          const top = total(d), below = mode !== 'stack' && series.length === 1 && d[series[0].key] < 0;
          g.append('text').attr('class', 'val').attr('x', x(d.x) + x.bandwidth() / 2)
            .attr('y', below ? y(d[series[0].key]) + 13 : y(top) - 6).attr('text-anchor', 'middle')
            .text(series.length === 1 || mode === 'stack' ? num(top, digits) : '');
        });
        svg.append('g').attr('class', 'axis').selectAll('text').data(rows).join('text').attr('class', 'xl').classed('is-late', (d) => d.late)
          .attr('x', (d) => x(d.x) + x.bandwidth() / 2).attr('y', h - 8).attr('text-anchor', 'middle').text(xLabel);
        let lines = null;
        if (stepLine) {
          const seg = (ds) => ds.map((d) => `M${x(d.x) - x.step() * 0.11},${y(d[stepLine.key])}h${x.step()}`).join('');
          const riser = (ds) => d3.pairs(ds).filter(([a, b]) => a[stepLine.key] !== b[stepLine.key])
            .map(([a, b]) => `M${x(b.x) - x.step() * 0.11},${y(a[stepLine.key])}V${y(b[stepLine.key])}`).join('');
          lines = svg.append('g').selectAll('path').data([rows.filter((d) => !d.late), rows]).join('path')
            .attr('class', 'ceiling').attr('d', (ds) => seg(ds) + riser(ds));
        }
        return (s, dur) => {
          const on = asList(s.focus);
          col.transition().duration(dur).style('opacity', (d) => (d.late && !s.late ? 0 : !on.length || on.includes(d.x) ? 1 : 0.3));
          col.select('.val').style('visibility', (d) => (on.includes(d.x) ? 'visible' : 'hidden'));
          svg.selectAll('.xl').classed('is-on', (d) => on.includes(d.x)).style('opacity', (d) => (d.late && !s.late ? 0 : 1));
          if (lines) lines.transition().duration(dur).style('opacity', (d, i) => ((i === 1) === !!s.late ? 1 : 0));
        };
      };
    }

    // ----- the bridge from last year's result to this year's -----
    function drawBridge(w, h) {
      const m = { t: 26, r: 8, b: 44, l: 40 }, svg = svgIn(w, h);
      let level = result.py;
      const bars = [{ label: `Ergebnis ${py}`, start: 0, end: result.py, kind: 'total' }]
        .concat(D.bridge.map((b) => { const start = level; level += b.change; return { label: b.label, start, end: level, change: b.change, kind: b.change >= 0 ? 'up' : 'down' }; }))
        .concat([{ label: `Ergebnis ${fy}`, start: 0, end: result.fy, kind: 'total' }]);
      const x = d3.scaleBand().domain(d3.range(bars.length)).range([m.l, w - m.r]).padding(0.2);
      const y = d3.scaleLinear().domain([0, d3.max(bars, (b) => Math.max(b.start, b.end))]).nice(5).range([h - m.b, m.t]);
      svg.append('g').attr('class', 'grid').selectAll('line').data(y.ticks(5)).join('line')
        .attr('x1', m.l).attr('x2', w - m.r).attr('y1', y).attr('y2', y).classed('is-zero', (d) => d === 0);
      svg.append('g').attr('class', 'axis').selectAll('text').data(y.ticks(5)).join('text')
        .attr('x', m.l - 8).attr('y', y).attr('dy', '0.32em').attr('text-anchor', 'end').text((d) => num(d, 0));
      const g = svg.append('g').selectAll('g').data(bars).join('g').attr('class', 'col')
        .attr('data-tip', (b) => tipHtml(b.label, [[b.kind === 'total' ? 'Mio. CHF' : 'Veränderung, Mio. CHF', b.kind === 'total' ? num(b.end) : signed(b.change)]]));
      g.append('rect').attr('class', (b) => (b.kind === 'total' ? 'c-ink' : b.kind === 'up' ? 'c-blue' : 'c-red'))
        .attr('x', (b, i) => x(i)).attr('width', x.bandwidth())
        .attr('y', (b) => y(Math.max(b.start, b.end))).attr('height', (b) => Math.max(1.5, Math.abs(y(b.start) - y(b.end))));
      g.filter((b, i) => i < bars.length - 1).append('line').attr('class', 'link')
        .attr('x1', (b, i) => x(i) + x.bandwidth()).attr('x2', (b, i) => x(i) + x.step()).attr('y1', (b) => y(b.end)).attr('y2', (b) => y(b.end));
      g.append('text').attr('class', 'val').attr('x', (b, i) => x(i) + x.bandwidth() / 2).attr('y', (b) => y(Math.max(b.start, b.end)) - 6)
        .attr('text-anchor', 'middle').text((b) => (b.kind === 'total' ? num(b.end) : signed(b.change)));
      // names under the columns, on up to three lines
      const small = x.bandwidth() < 62;
      g.append('text').attr('class', 'xl').attr('text-anchor', 'middle').each(function (b, i) {
        const words = b.label.replace('Personal- und Sachaufwand', 'Personal, Sachaufwand').replace('Finanzerfolg und Übriges', 'Finanzerfolg, Übriges')
          .replace('Zinsertrag aus Geldanlagen', 'Zinsertrag Geldanlagen').replace('Schadenaufwand', 'Schaden- aufwand').split(' ');   // two lines: one long word runs into the next column
        words.forEach((word, k) => d3.select(this).append('tspan').attr('x', x(i) + x.bandwidth() / 2).attr('y', h - m.b + 14 + k * 11)
          .text(word));
      });
      return (s, dur) => {
        const on = asList(s.focus);
        g.transition().duration(dur).style('opacity', (b, i) => (i >= s.show ? 0 : on.includes(i) ? 1 : 0.4))
          .style('pointer-events', (b, i) => (i >= s.show ? 'none' : null));
        // narrow columns have no room for every name: only the one the step is about
        g.select('.xl').style('visibility', (b, i) => (!small || (on.length === 1 && on[0] === i) ? 'visible' : 'hidden'));
      };
    }

    // ----- horizontal bars: ranked amounts, changes left and right of zero, or two years per row -----
    function drawBars({ rows, series, digits = 1, signedValues = false, colour }) {
      return (w, h) => {
        const narrow = w < 520, labelW = Math.min(narrow ? 118 : 210, w * 0.4), m = { t: 6, r: 52, b: 6, l: labelW };
        const svg = svgIn(w, h);
        const lo = Math.min(0, d3.min(rows, (r) => d3.min(r.values))), hi = Math.max(0, d3.max(rows, (r) => d3.max(r.values)));
        const pad = lo < 0 ? 46 : 0;
        const x = d3.scaleLinear().domain([lo, hi]).range([m.l + pad, w - m.r]);
        const y = d3.scaleBand().domain(rows.map((r) => r.label)).range([m.t, Math.min(h - m.b, m.t + rows.length * 64)]).padding(0.26);
        const inner = d3.scaleBand().domain(d3.range(series.length)).range([0, y.bandwidth()]).padding(0.1);
        svg.append('line').attr('class', 'grid-zero').attr('x1', x(0)).attr('x2', x(0)).attr('y1', m.t).attr('y2', y.range()[1]);
        const row = svg.append('g').selectAll('g').data(rows).join('g').attr('class', 'col')
          .attr('data-tip', (r) => tipHtml(r.label, series.map((s, k) => [s.label, signedValues ? signed(r.values[k], digits) : num(r.values[k], digits)])
            .concat(r.detail ? [[r.detail, '']] : [])));
        row.append('rect').attr('class', 'hit').attr('x', 0).attr('width', w).attr('y', (r) => y(r.label)).attr('height', y.bandwidth());
        row.append('text').attr('class', 'name').attr('x', 0).attr('y', (r) => y(r.label) + y.bandwidth() / 2).attr('dy', '0.32em')
          .each(function (r) {   // names on up to two lines
            const words = r.label.split(' '), lines = ['']; const max = Math.floor(labelW / 6.6);
            words.forEach((word) => { const cur = lines[lines.length - 1]; if ((cur + ' ' + word).trim().length > max && cur && lines.length < 2) lines.push(word); else lines[lines.length - 1] = (cur + ' ' + word).trim(); });
            lines.forEach((l, k) => d3.select(this).append('tspan').attr('x', 0).attr('dy', k === 0 ? `${0.32 - (lines.length - 1) * 0.55}em` : '1.1em').text(l));
            d3.select(this).attr('dy', null);
          });
        const bar = row.selectAll('g.bar').data((r) => r.values.map((v, k) => ({ v, k, r }))).join('g').attr('class', 'bar');
        bar.append('rect').attr('class', (d) => (colour ? colour(d) : series[d.k].cls))
          .attr('x', (d) => x(Math.min(0, d.v))).attr('width', (d) => Math.max(1.5, Math.abs(x(d.v) - x(0))))
          .attr('y', (d) => y(d.r.label) + inner(d.k)).attr('height', inner.bandwidth());
        bar.append('text').attr('class', 'val').attr('y', (d) => y(d.r.label) + inner(d.k) + inner.bandwidth() / 2).attr('dy', '0.32em')
          .attr('x', (d) => x(d.v) + (d.v < 0 ? -6 : 6)).attr('text-anchor', (d) => (d.v < 0 ? 'end' : 'start'))
          .text((d) => (signedValues ? signed(d.v, digits) : num(d.v, digits)));
        return (s, dur) => {
          const on = typeof s.focus === 'number' ? [] : asList(s.focus);
          dimmed(row, (r) => !on.length || on.includes(r.label), dur);
          if (typeof s.focus === 'number') dimmed(bar, (d) => d.k === s.focus, dur);
          row.select('.name').classed('is-on', (r) => on.includes(r.label));
        };
      };
    }

    // ----- the balance sheet: assets and liabilities as two columns, with the change of each position -----
    function drawBalance(w, h) {
      const m = { t: 24, r: 4, b: 8, l: 4 }, svg = svgIn(w, h);
      const sides = [
        { title: 'Aktiven', rows: ['Flüssige Mittel und Geldanlagen', 'Forderungen aus Schäden und Restrukturierungen', 'Guthaben aus Umschuldungsabkommen', 'Übrige Aktiven, netto'] },
        { title: 'Passiven', rows: ['Kapital', 'Rückstellungen', 'Unverdiente Prämien'] },
      ];
      const short = { 'Flüssige Mittel und Geldanlagen': 'Flüssige Mittel, Geldanlagen', 'Forderungen aus Schäden und Restrukturierungen': 'Forderungen aus Schäden',
        'Guthaben aus Umschuldungsabkommen': 'Guthaben Umschuldungen', 'Übrige Aktiven, netto': 'Übrige Aktiven' };
      const totalAll = bal('Total Aktiven').current, colW = Math.min(110, w * 0.16), gap = w / 2;
      const y = d3.scaleLinear().domain([0, totalAll]).range([m.t, h - m.b]);
      const minGap = 32;
      const segs = [];
      sides.forEach((side, k) => {
        let at = 0;
        svg.append('text').attr('class', 'name is-on').attr('x', k * gap + m.l).attr('y', 12).text(`${side.title} ${num(totalAll, 0)}`);
        const own = side.rows.map((name) => { const r = bal(name), y0 = y(at), y1 = y(at + r.current); at += r.current;
          return { name, r, k, y0, y1, labelY: (y0 + y1) / 2 }; });
        // labels of thin positions: keep them apart, pushed up from the lower edge
        own.forEach((d, i) => { if (i) d.labelY = Math.max(d.labelY, own[i - 1].labelY + minGap); });
        for (let i = own.length - 1; i >= 0; i--) own[i].labelY = Math.min(own[i].labelY, (i === own.length - 1 ? h - m.b - 14 : own[i + 1].labelY - minGap));
        segs.push(...own);
      });
      const g = svg.append('g').selectAll('g').data(segs).join('g').attr('class', 'col')
        .attr('data-tip', (d) => tipHtml(d.name, [[String(fy), num(d.r.current)], [String(py), num(d.r.prior)], ['Veränderung', signed(d.r.current - d.r.prior)], ['Grundlage', BASIS[d.r.basis]]]));
      g.append('rect').attr('class', (d) => (d.name === 'Kapital' ? 'c-ink seg' : 'c-grey seg')).attr('x', (d) => d.k * gap + m.l).attr('width', colW)
        .attr('y', (d) => d.y0 + 1).attr('height', (d) => Math.max(1.5, d.y1 - d.y0 - 2));
      g.append('path').attr('class', 'link').attr('d', (d) => `M${d.k * gap + m.l + colW + 2},${(d.y0 + d.y1) / 2}L${d.k * gap + m.l + colW + 12},${d.labelY}`);
      const label = g.append('text').attr('class', 'name').attr('x', (d) => d.k * gap + m.l + colW + 16).attr('y', (d) => d.labelY);
      label.append('tspan').attr('dy', '-0.2em').text((d) => short[d.name] || d.name);
      label.append('tspan').attr('class', 'val').attr('x', (d) => d.k * gap + m.l + colW + 16).attr('dy', '1.25em')
        .text((d) => `${num(d.r.current, 0)} (${signed(d.r.current - d.r.prior)})`);
      return (s, dur) => {
        const on = asList(s.focus);
        dimmed(g, (d) => on.includes(d.name), dur);
        label.classed('is-on', (d) => on.includes(d.name));
      };
    }

    // ---------- scenes ----------
    const yearRows = (rows) => rows.map((r) => ({ ...r, x: r.year }));
    const changeBars = (rows) => drawBars({ rows: [...rows].sort((a, b) => b.change - a.change).map((r) => ({ label: r.label, values: [r.change] })),
      series: [{ label: 'Veränderung, Mio. CHF' }], digits: 0, signedValues: true, colour: () => 'c-ink' });
    const exposureRows = yearRows(D.stocks).concat([{ x: fy + 0.5, late: true, engagement: null, commitments: null, exposure: h1.next.exposure, ceiling: h1.next.ceiling }]);
    const SRC = `Synthetische Daten, kalibriert auf publizierte Kennzahlen der SERV.`;
    const FIGURES = [
      figureItem('exposure', exposure, 1, 1000, 'Mrd. CHF', 'up'),
      figureItem('booked', booked, 1, 1, 'Mio. CHF', 'up'),
      figureItem('result', key('Unternehmenserfolg'), 1, 1, 'Mio. CHF', 'up'),
    ];
    const SCENES = {
      figure: { title: (s) => { const d = FIGURES.find((it) => it.id === s.kpi); return `${d.label} ${fy}, ${d.unit}`; },
        key: () => `${markSw('c-blue', 'besser als im Vorjahr', triangle(12))}${markSw('c-red', 'schlechter', triangle(12), true)}${markSw('c-grey', 'unverändert', dot(12))}`,
        note: () => SRC, draw: drawFigure(FIGURES) },
      results: { title: () => 'Unternehmenserfolg pro Jahr, Mio. CHF', key: () => '',
        note: () => `Bis ${py} publizierte Werte der SERV; ${fy} gemäss Medienmitteilung.`,
        draw: drawColumns({ rows: yearRows(D.results), series: [{ key: 'mio', cls: 'c-ink', label: 'Unternehmenserfolg' }] }) },
      bridge: { title: () => `Vom Ergebnis ${py} zum Ergebnis ${fy}, Mio. CHF`,
        key: () => sw('c-blue', 'erhöht das Ergebnis') + sw('c-red', 'senkt das Ergebnis'),
        note: () => `${py} publiziert. ${fy}: Schadenaufwand kalibriert, übrige Posten abgeleitet oder modelliert (siehe Grundlagen).`, draw: drawBridge },
      premiumYears: { title: () => 'Gebuchte und verdiente Prämien pro Jahr, Mio. CHF',
        key: () => sw('c-aqua', 'gebucht (bei Ausstellung)') + sw('c-ink', 'verdient (Erfolgsrechnung)'),
        note: () => `Verdiente Prämien bis ${py} wie publiziert. ${SRC}`,
        draw: drawColumns({ rows: yearRows(D.premiums.by_year), series: [{ key: 'booked', cls: 'c-aqua', label: 'Gebucht' }, { key: 'earned', cls: 'c-ink', label: 'Verdient' }] }) },
      vintages: { title: () => `Verdiente Prämien ${fy} nach Ausstellungsjahr der Police, Mio. CHF`,
        key: () => sw('c-ink', String(fy)) + sw('c-grey', String(py)), note: () => SRC,
        draw: drawBars({ rows: D.premiums.vintages.map((v) => ({ label: v.vintage, values: [v.current, v.prior] })),
          series: [{ cls: 'c-ink', label: String(fy) }, { cls: 'c-grey', label: String(py) }] }) },
      contracted: { title: () => `Prämien, die Ende ${fy} schon gebucht sind und später verdient werden, Mio. CHF`, key: () => '',
        note: () => `Aus Policen, die bis Ende ${fy} ausgestellt wurden. Neugeschäft kommt hinzu. ${SRC}`,
        draw: drawColumns({ rows: yearRows(D.premiums.contracted), series: [{ key: 'mio', cls: 'c-ink', label: 'Angelegte verdiente Prämien' }] }) },
      flows: { title: () => 'Schadenzahlungen und Rückflüsse pro Jahr, Mio. CHF',
        key: () => sw('c-ink', 'Schadenzahlungen') + sw('c-aqua', 'Rückflüsse'),
        note: () => `Bis ${py} wie publiziert; ${fy} Annahme. ${SRC}`,
        draw: drawColumns({ rows: yearRows(D.claims.flows), series: [{ key: 'paid', cls: 'c-ink', label: 'Schadenzahlungen' }, { key: 'recovered', cls: 'c-aqua', label: 'Rückflüsse' }] }) },
      cases: { title: () => `Schadenzahlungen ${fy} nach Fall, Mio. CHF`, key: () => '', note: () => `Fälle sind erfunden. ${SRC}`,
        draw: drawBars({ rows: D.claims.cases.map((c) => ({ label: c.label, detail: c.detail, values: [c.paid] })), series: [{ cls: 'c-ink', label: 'Mio. CHF' }] }) },
      expense: { title: () => 'Wie sich der Schadenaufwand zusammensetzt, Mio. CHF',
        key: () => sw('c-red', 'Aufwand') + sw('c-blue', 'Entlastung') + `<span>oben ${py}, unten ${fy}</span>`,
        note: () => `${py} aus publizierten Werten abgeleitet. ${fy}: Wertberichtigung kalibriert, Rückstellungen modelliert (siehe Grundlagen).`,
        draw: drawBars({ rows: D.expense.map((e) => ({ label: e.line.replace('Veränderung ', '').replace(' aus Schäden', ''), values: [e.prior, e.current] }))
          .concat([{ label: 'Schadenaufwand', values: [-expenseTotal.prior, -expenseTotal.current] }]),
          series: [{ label: String(py) }, { label: String(fy) }], signedValues: true, colour: (d) => (d.v < 0 ? 'c-red' : 'c-blue') }) },
      exposure: { title: (s) => (s.late ? `Exposure und Verpflichtungsrahmen bis ${D.meta.report_date}, Mio. CHF` : 'Exposure per Jahresende und Verpflichtungsrahmen, Mio. CHF'),
        key: () => sw('c-ink', 'Exposure') + sw('ln-ceiling', 'Verpflichtungsrahmen', 'ln'),
        note: () => `Jahresendwerte bis ${py} auf die publizierten Werte kalibriert. ${SRC}`,
        draw: drawColumns({ rows: exposureRows, series: [{ key: 'exposure', cls: 'c-ink', label: 'Exposure' }], digits: 0,
          stepLine: { key: 'ceiling', label: 'Verpflichtungsrahmen' }, xLabel: (d) => (d.late ? `30.06.${String(fy + 1).slice(2)}` : d.x) }) },
      regions: { title: () => `Veränderung des Exposures ${fy} nach Region, Mio. CHF`, key: () => '', note: () => SRC, draw: changeBars(D.regions) },
      industries: { title: () => `Veränderung des Exposures ${fy} nach Branche des Exporteurs, Mio. CHF`, key: () => '', note: () => SRC, draw: changeBars(D.industries) },
      balance: { title: () => `Bilanz per 31. Dezember ${fy}, Mio. CHF (Veränderung zum Vorjahr)`, key: () => '',
        note: () => `${py} publiziert; ${fy} vervollständigt (siehe Grundlagen).`, draw: drawBalance },
      halfYear: { title: () => `Erstes Halbjahr ${fy + 1}`, key: () => '', note: () => `Stand ${D.meta.report_date}. ${SRC}`,
        draw: drawTiles([
          { id: 'contracted', label: `Für ${fy + 1} bereits angelegte Prämien`, value: `${num(D.outlook.contracted_next)}<small> Mio. CHF</small>`, change: `<span>aus Policen bis Ende ${fy}</span>` },
          halfTile('earned', 'Verdiente Prämien', h1.next.earned, h1.fy.earned),
          halfTile('new', 'Neuexposure', h1.next.new_exposure, h1.fy.new_exposure, 0),
          halfTile('paid', 'Schadenzahlungen', h1.next.paid, h1.fy.paid),
          halfTile('recovered', 'Rückflüsse', h1.next.recovered, h1.fy.recovered),
          { id: 'ceiling', label: 'Ausschöpfung des Rahmens', value: `${num(100 * h1.next.ceiling_share, 0)}<small> %</small>`, change: `<span>Ende ${fy}: ${pct(stockFy.ceiling_share)}</span>` },
        ]) },
    };

    // A different graphic: the old one fades out, the new one is drawn and fades in. Steps of the same graphic
    // change inside it (update). The last call wins when steps follow each other quickly.
    const FADE_OUT = 180, FADE_IN = 380;
    const sceneKey = (s) => s.scene + (s.kpi ? ':' + s.kpi : '');   // the three large figures count as three graphics
    let swap = null;
    function show(i, animate) {
      clearTimeout(swap);
      if (root.clientWidth > 860) {                       // wide: the fade follows the scroll position (fade)
        const fresh = scene && sceneKey(STEPS[i]) !== scene;
        render(i, animate && !fresh, animate && fresh);
        return fade();
      }
      if (animate && DUR && scene && sceneKey(STEPS[i]) !== scene) {
        const fadeIn = () => { render(i, false, true); figure.getBoundingClientRect();   // (read: lets the fade start from 0)
          figure.style.transition = `opacity ${FADE_IN}ms ease-out`; figure.style.opacity = 1; };
        if (gone >= topEdge() + figure.offsetHeight - 1) {             // the old graphic has left the screen: nothing to fade out
          figure.style.transition = 'none'; figure.style.opacity = 0;
          return fadeIn();
        }
        figure.style.transition = `opacity ${FADE_OUT}ms ease-in`; figure.style.opacity = 0;
        swap = setTimeout(fadeIn, FADE_OUT);
        return;
      }
      render(i, animate, false);
      figure.style.opacity = 1;
    }
    function render(i, animate, entering) {
      const s = STEPS[i], S = SCENES[s.scene];
      hideTip();
      if (sceneKey(s) !== scene || !update) {
        scene = sceneKey(s);
        chart.innerHTML = '';
        const w = chart.clientWidth, h = chart.clientHeight;
        if (!w || !h) return;
        update = S.draw(w, h);
        chart.appendChild(tip);
        animate = false;
      }
      update(s, animate ? DUR : 0, entering);
      shownCh = s.ch;
      $('kicker').textContent = `Kapitel ${s.ch.n} · ${s.ch.title}`;
      $('title').textContent = S.title(s);
      $('key').innerHTML = S.key(s);
      $('note').textContent = S.note(s);
      clipCards();
      leave();
    }

    // Narrow layout: the cards scroll over the chart but pass under the graphic's head (kicker, title, key)
    const cards = [...root.querySelectorAll('.step__text, .chapter__head')];
    function clipCards() {
      const narrow = root.clientWidth <= 860;
      const edge = narrow ? $('key').getBoundingClientRect().bottom : 0;
      cards.forEach((c) => {
        const cut = narrow ? Math.max(0, edge - c.getBoundingClientRect().top) : 0;
        c.style.clipPath = cut > 0 ? `inset(${cut}px -40px -40px -40px)` : '';
      });
    }
    // Wide layout: at the end of a chapter the graphic leaves with the chapter's last text. Once that text has
    // come level with the graphic's top edge, the graphic moves up with it, the two top edges side by side, until
    // it is off the screen. The next chapter's heading comes in after that (the space is the chapter's top padding).
    // It follows the chapter of the graphic on screen (shownCh), not of the active step: while a graphic fades
    // out it keeps its place, so an old graphic that has scrolled out never jumps back in.
    const figure = $('figure');
    function leave() {
      const k = shownCh && root.clientWidth > 860 ? CH.indexOf(shownCh) : -1;
      gone = 0;
      if (k >= 0 && k < CH.length - 1) {
        const last = STEPS.reduce((at, s, i) => (s.ch === shownCh ? i : at), 0);
        gone = Math.min(topEdge() + figure.offsetHeight, Math.max(0, topEdge() - texts[last].getBoundingClientRect().top));
      }
      figure.style.transform = gone ? `translateY(${-gone}px)` : '';
    }
    // Wide layout: a different graphic fades with the scroll position of the text that brings it. It starts to
    // appear when that text has come three quarters of the way up to the graphic's top edge (startShare) and is
    // fully there when the text is level with that edge. Over the same distance before, the old graphic fades out.
    const texts = [...root.querySelectorAll('.step__text')], graphic = figure.parentNode;
    const topEdge = () => (parseFloat(getComputedStyle(graphic).top) || 0) + figure.offsetTop;   // the graphic's top edge when held in place
    const startY = () => window.innerHeight - 0.75 * (window.innerHeight - topEdge());
    const startShare = () => startY() / window.innerHeight;
    const differs = (i) => i > 0 && i < STEPS.length && sceneKey(STEPS[i]) !== sceneKey(STEPS[i - 1]);
    function fade() {
      if (root.clientWidth <= 860 || active < 0) return;
      const start = startY(), span = Math.max(1, start - topEdge()), y = (i) => texts[i].getBoundingClientRect().top;
      const share = (v) => Math.min(1, Math.max(0, v / span));
      const coming = differs(active) ? share(start - y(active)) : 1;          // this step's graphic, on its way in
      const going = differs(active + 1) ? share(y(active + 1) - start) : 1;   // before the next step's graphic takes over
      figure.style.transition = 'none';
      figure.style.opacity = Math.min(coming, going);
    }

    // "Start", top right: back to the title page; shown once the title page is mostly out of view
    const toTop = $('totop'), masthead = $('top');
    const offerTop = () => toTop.classList.toggle('is-on', masthead.getBoundingClientRect().bottom < window.innerHeight * 0.4);
    toTop.addEventListener('click', (e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: REDUCED ? 'auto' : 'smooth' }); });
    offerTop();
    window.addEventListener('scroll', () => requestAnimationFrame(() => { clipCards(); leave(); fade(); offerTop(); }), { passive: true });
    window.addEventListener('resize', () => requestAnimationFrame(() => { leave(); fade(); }));

    let active = -1;
    // wide: a step takes over where its graphic starts to appear (see fade)
    window.FCC.scrolly({ root, steps: '.step', narrowAt: 860, line: startShare,
      onStep: (i) => { const first = active < 0; active = i; show(i, !first); } });
    // sizes measured before the web font arrived are wrong: draw the current scene again
    if (document.fonts) document.fonts.ready.then(() => { if (active >= 0) { update = null; show(active, false); } });
    let resizeTimer = null, drawn = [chart.clientWidth, chart.clientHeight];
    new ResizeObserver(() => {   // a new size means a new drawing (only then: a redraw may itself move the chart's box by a pixel)
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        const size = [chart.clientWidth, chart.clientHeight];
        if (Math.abs(size[0] - drawn[0]) < 2 && Math.abs(size[1] - drawn[1]) < 2) return;
        drawn = size; update = null;
        if (active >= 0) show(active, false);
      }, 120);
    }).observe(chart);
    window.servStory = { steps: STEPS.length, show: (i) => show(i, false) };   // for tests
  }
})();
