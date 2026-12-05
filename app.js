(function () {
  'use strict';

  const DATA = window.NERACA_DATA;
  if (!DATA) {
    console.error('NERACA_DATA tidak ditemui!');
    return;
  }

  const STORAGE_KEYS = {
    theme: 'neraca_theme_v1',
    fontSize: 'neraca_font_v1',
    readSubs: 'neraca_read_subs_v1',
    bookmarks: 'neraca_bookmarks_v1',
    lastPos: 'neraca_last_pos_v1',
    tashkil: 'neraca_tashkil_v1',
    langMode: 'neraca_lang_mode_v1',
    viewScope: 'neraca_view_scope_v1',
    risalahFilter: 'neraca_risalah_filter_v1',
    arVoice: 'neraca_ar_voice_v1',
    arRate: 'neraca_ar_rate_v1',
    heroCompact: 'neraca_hero_compact_v2',
  };

  const state = {
    activeTab: 'reader',
    risalahFilter: localStorage.getItem(STORAGE_KEYS.risalahFilter) || 'all',
    chIdx: 0,
    stIdx: 0,
    langMode: localStorage.getItem(STORAGE_KEYS.langMode) || 'parallel',
    viewScope: localStorage.getItem(STORAGE_KEYS.viewScope) || 'single',
    showTashkil: localStorage.getItem(STORAGE_KEYS.tashkil) !== 'false',
    theme: localStorage.getItem(STORAGE_KEYS.theme) || 'light',
    readerFontPx: parseInt(localStorage.getItem(STORAGE_KEYS.fontSize) || '17', 10),
    heroCompact: localStorage.getItem(STORAGE_KEYS.heroCompact) === 'true',
    focusMode: false,
    readSubs: new Set(JSON.parse(localStorage.getItem(STORAGE_KEYS.readSubs) || '[]')),
    bookmarks: new Set(JSON.parse(localStorage.getItem(STORAGE_KEYS.bookmarks) || '[]')),
    quizAnswers: {},
    infographicCat: 'all',
    lightboxTarget: null,
    selectedVoiceURI: localStorage.getItem(STORAGE_KEYS.arVoice) || '',
    ttsRate: parseFloat(localStorage.getItem(STORAGE_KEYS.arRate) || '0.95'),
    ttsQueue: [],
    ttsActive: false,
  };

  try {
    const savedPos = JSON.parse(localStorage.getItem(STORAGE_KEYS.lastPos) || 'null');
    if (savedPos && DATA.chapters[savedPos.chIdx]?.subtopics[savedPos.stIdx]) {
      state.chIdx = savedPos.chIdx;
      state.stIdx = savedPos.stIdx;
    }
  } catch (e) {}

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  const svgIcon = (id, cls = 'ic') =>
    `<svg class="${cls}" aria-hidden="true"><use href="#${id}"/></svg>`;

  function escHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function stripTashkil(ar) {
    return String(ar || '').replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '');
  }

  function normalizeSearchText(str) {
    return stripTashkil(String(str || ''))
      .replace(/[\u0640«»﴿﴾۝]/g, '')
      .replace(/[أإآ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .toLowerCase()
      .trim();
  }

  function formatMalayText(text) {
    let html = escHtml(text);
    html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    html = html.replace(/\[(\d+)\]/g, (_, n) =>
      `<button type="button" class="fn-sup-btn" data-fn="${n}" title="Lihat Nota Kaki [${n}]">[${n}]</button>`
    );
    return html;
  }

  function formatArabicText(ar) {
    const display = state.showTashkil ? ar : stripTashkil(ar);
    let html = escHtml(display);
    html = html.replace(/(﴿[^﴾]+﴾)/g, '<span class="quran-verse">$1</span>');
    return html;
  }

  function getFlatSubtopics(filterRisalah = state.risalahFilter) {
    const list = [];
    DATA.chapters.forEach((ch, ci) => {
      if (filterRisalah !== 'all' && ch.risalah !== filterRisalah) return;
      ch.subtopics.forEach((st, si) => {
        list.push({ chIdx: ci, stIdx: si, ch, st });
      });
    });
    return list;
  }

  function ensureValidReaderPosition() {
    const curCh = DATA.chapters[state.chIdx];
    if (!curCh || (state.risalahFilter !== 'all' && curCh.risalah !== state.risalahFilter)) {
      const flat = getFlatSubtopics(state.risalahFilter);
      if (flat.length > 0) {
        state.chIdx = flat[0].chIdx;
        state.stIdx = flat[0].stIdx;
      }
    }
  }

  /* ================== NATIVE DIALOGS + CLOSED-BY FALLBACK ================== */
  function openDialog(dlg) {
    if (!dlg || dlg.open) return;
    dlg.showModal();
  }

  function closeDialog(dlg) {
    if (dlg && dlg.open) dlg.close();
  }

  function installDialogLightDismissFallback() {
    if ('closedBy' in HTMLDialogElement.prototype) return;
    const outside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const dialog of $$('dialog[closedby="any"]')) {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e, dialog); });
      dialog.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e, dialog)) dialog.close(); });
    }
  }

  /* ================== THEME, MASTHEAD, FOCUS & PROGRESS ================== */
  function applyTheme(theme) {
    state.theme = theme;
    document.body.setAttribute('data-theme', theme);
    localStorage.setItem(STORAGE_KEYS.theme, theme);
    $$('.theme-btn').forEach(b => b.classList.toggle('active', b.dataset.theme === theme));
  }

  function applyFontSize(px) {
    state.readerFontPx = Math.max(14, Math.min(24, px));
    localStorage.setItem(STORAGE_KEYS.fontSize, String(state.readerFontPx));
    document.documentElement.style.setProperty('--reader-font', `${state.readerFontPx}px`);
    document.documentElement.style.setProperty('--ar-font', `${state.readerFontPx + 6.5}px`);
  }

  function applyHeroCompact(compact) {
    state.heroCompact = Boolean(compact);
    localStorage.setItem(STORAGE_KEYS.heroCompact, String(state.heroCompact));
    $('#heroMasthead').classList.toggle('is-compact', state.heroCompact);
    $('#toggleHeroCompactBtn').textContent = state.heroCompact ? 'Papar Pengenalan' : 'Tutup Pengenalan';
  }

  function toggleFocusMode(force) {
    state.focusMode = typeof force === 'boolean' ? force : !state.focusMode;
    document.body.classList.toggle('focus-mode', state.focusMode);
    $('#focusModeBtn').classList.toggle('active', state.focusMode);
    if (state.focusMode && state.activeTab !== 'reader') {
      switchTab('reader');
    }
  }

  function updateScrollReadLine() {
    const doc = document.documentElement;
    const max = doc.scrollHeight - window.innerHeight;
    const pct = max > 0 ? Math.min(100, Math.max(0, (window.scrollY / max) * 100)) : 0;
    $('#scrollReadLine').style.width = `${pct.toFixed(1)}%`;
  }

  function updateProgressUI() {
    const total = DATA.meta.totalSubtopics || 31;
    const done = state.readSubs.size;
    const pct = Math.round((done / total) * 100);
    $('#progressText').textContent = `${done} / ${total} Fasal (${pct}%)`;
    $('#progressFill').style.width = `${pct}%`;
    $('#bookmarkBadge').textContent = String(state.bookmarks.size);
    const activeSub = DATA.chapters[state.chIdx]?.subtopics[state.stIdx];
    if (activeSub && $('#heroActiveTitle')) {
      $('#heroActiveTitle').textContent = `${activeSub.num}  ${activeSub.title}`;
    }
  }

  function switchTab(tabId) {
    state.activeTab = tabId;
    $$('.tab-btn').forEach(b => {
      const active = b.dataset.tab === tabId;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    $$('.tab-panel').forEach(p => p.classList.toggle('active', p.id === `tab-${tabId}`));
    if (tabId !== 'reader') stopTTS();
    updateScrollReadLine();
  }

  function jumpToSubtopic(chIdx, stIdx) {
    const ch = DATA.chapters[chIdx];
    if (!ch || !ch.subtopics[stIdx]) return;
    if (state.risalahFilter !== 'all' && ch.risalah !== state.risalahFilter) {
      state.risalahFilter = 'all';
      localStorage.setItem(STORAGE_KEYS.risalahFilter, 'all');
      $$('.ris-btn').forEach(b => b.classList.toggle('active', b.dataset.risalah === 'all'));
    }
    state.chIdx = chIdx;
    state.stIdx = stIdx;
    localStorage.setItem(STORAGE_KEYS.lastPos, JSON.stringify({ chIdx, stIdx }));
    switchTab('reader');
    renderSidebar();
    renderReader();
    closeMobileSidebar();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ================== READER & SIDEBAR ================== */
  function renderSidebar() {
    const q = normalizeSearchText($('#sidebarSearch').value);
    const tree = $('#sidebarTree');
    const htmlParts = [];

    DATA.chapters.forEach((ch, ci) => {
      if (state.risalahFilter !== 'all' && ch.risalah !== state.risalahFilter) return;
      const matchingSubs = ch.subtopics
        .map((st, si) => ({ st, si }))
        .filter(({ st }) => {
          if (!q) return true;
          return (
            normalizeSearchText(st.title).includes(q) ||
            normalizeSearchText(st.titleAr).includes(q) ||
            normalizeSearchText(st.num).includes(q)
          );
        });
      if (matchingSubs.length === 0) return;

      htmlParts.push(`
        <div class="sidebar-chap-group">
          <button type="button" class="sidebar-chap-btn" data-jump-ch="${ci}">
            <span>${escHtml(ch.title)}</span>
            <span>(${matchingSubs.length})</span>
          </button>
          <div class="sidebar-sub-list">
            ${matchingSubs.map(({ st, si }) => {
              const isAct = ci === state.chIdx && si === state.stIdx;
              const isRead = state.readSubs.has(st.id);
              const isBm = state.bookmarks.has(st.id);
              return `
                <button type="button" class="sidebar-sub-btn ${isAct ? 'active' : ''}" data-ch="${ci}" data-st="${si}">
                  <span><span class="sub-num-tag">${escHtml(st.num)}</span> ${escHtml(st.title)}</span>
                  <span class="sub-icons">
                    ${isBm ? svgIcon('i-bookmark', 'ic ic-sm') : ''}
                    ${isRead ? svgIcon('i-check', 'ic ic-sm') : ''}
                  </span>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      `);
    });

    tree.innerHTML = htmlParts.join('') || '<p style="font-size:0.85rem;color:var(--text-muted);">Tiada fasal sepadan.</p>';
    tree.querySelectorAll('.sidebar-sub-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        jumpToSubtopic(parseInt(btn.dataset.ch, 10), parseInt(btn.dataset.st, 10));
      });
    });
    tree.querySelectorAll('.sidebar-chap-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        jumpToSubtopic(parseInt(btn.dataset.jumpCh, 10), 0);
      });
    });
  }

  function renderSubtopicBlockHtml(ch, st) {
    const blocksHtml = st.blocks.map((b, bi) => {
      const ab = st.arabicBlocks[bi] || { type: b.type, ar: '' };
      const isHead = b.type === 'h3';
      const isQuote = b.type === 'quote';
      const rowCls = [
        'block-row',
        state.langMode === 'parallel' ? 'parallel-grid' : '',
        isQuote ? 'is-quote' : '',
        isHead ? 'is-heading' : '',
      ].filter(Boolean).join(' ');
      const blockDomId = `blk-${st.id}-${bi}`;

      const bmHtml = state.langMode !== 'arabic'
        ? `<div class="bm-col ${isHead ? 'is-h3' : ''} ${isQuote ? 'is-quote' : ''}">${formatMalayText(b.text)}</div>`
        : '';

      const arHtml = state.langMode !== 'malay'
        ? `<div class="ar-col ${isHead ? 'is-h3' : ''} ${isQuote ? 'is-quote' : ''}" dir="rtl" lang="ar">
             <div>${formatArabicText(ab.ar)}</div>
             <button type="button" class="ar-speak-btn" data-speak-text="${escHtml(ab.ar)}" data-speak-block="${blockDomId}" title="Dengar sebutan Arab blok ini">
               ${svgIcon('i-volume', 'ic ic-sm')} Dengar
             </button>
           </div>`
        : '';

      return `<div class="${rowCls}" id="${blockDomId}">${bmHtml}${arHtml}</div>`;
    }).join('');

    const titleArHtml = state.showTashkil ? escHtml(st.titleAr) : escHtml(stripTashkil(st.titleAr));
    const fnCount = (st.footnoteNums || []).length;
    const readMins = Math.max(1, Math.round(st.wordCount / 180));

    return `
      <section class="subtopic-card" data-sub-id="${escHtml(st.id)}">
        <div class="subtopic-head">
          <span class="risalah-pill">${escHtml(ch.risalahLabel)} · Fasal ${escHtml(st.num)}</span>
          <h2 class="subtopic-title-bm">${escHtml(st.num)}  ${escHtml(st.title)}</h2>
          ${st.titleAr ? `<p class="subtopic-title-ar" dir="rtl" lang="ar">${titleArHtml}</p>` : ''}
          <div class="subtopic-meta">
            <span>${st.wordCount.toLocaleString()} perkataan · ~${readMins} minit bacaan</span>
            <span>${fnCount} nota kaki takhrij</span>
            <button type="button" class="ar-speak-btn" data-speak-sub="${escHtml(st.id)}">
              ${svgIcon('i-volume', 'ic ic-sm')} Baca Fasal Ini (Arab)
            </button>
          </div>
        </div>
        <div class="subtopic-blocks">${blocksHtml}</div>
      </section>
    `;
  }

  function renderReader() {
    ensureValidReaderPosition();
    const ch = DATA.chapters[state.chIdx];
    const st = ch.subtopics[state.stIdx];
    localStorage.setItem(STORAGE_KEYS.lastPos, JSON.stringify({ chIdx: state.chIdx, stIdx: state.stIdx }));

    const container = $('#readerContent');
    if (state.viewScope === 'chapter') {
      container.innerHTML = ch.subtopics.map(item => renderSubtopicBlockHtml(ch, item)).join('');
    } else {
      container.innerHTML = renderSubtopicBlockHtml(ch, st);
    }

    container.querySelectorAll('.fn-sup-btn').forEach(btn => {
      btn.addEventListener('click', () => openFootnoteModal(parseInt(btn.dataset.fn, 10)));
    });

    container.querySelectorAll('[data-speak-text]').forEach(btn => {
      btn.addEventListener('click', () => {
        speakArabicQueue([{ text: btn.dataset.speakText, blockId: btn.dataset.speakBlock }]);
      });
    });

    container.querySelectorAll('[data-speak-sub]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sid = btn.dataset.speakSub;
        const found = getFlatSubtopics('all').find(x => x.st.id === sid);
        if (found) {
          const queue = [];
          if (found.st.titleAr) queue.push({ text: found.st.titleAr, blockId: null });
          found.st.arabicBlocks.forEach((a, bi) => {
            if (a.ar) queue.push({ text: a.ar, blockId: `blk-${found.st.id}-${bi}` });
          });
          speakArabicQueue(queue);
        }
      });
    });

    const flat = getFlatSubtopics(state.risalahFilter);
    const curPos = flat.findIndex(x => x.chIdx === state.chIdx && x.stIdx === state.stIdx);
    const prevBtn = $('#prevSubBtn');
    const nextBtn = $('#nextSubBtn');
    prevBtn.disabled = curPos <= 0;
    nextBtn.disabled = curPos < 0 || curPos >= flat.length - 1;
    prevBtn.onclick = () => curPos > 0 && jumpToSubtopic(flat[curPos - 1].chIdx, flat[curPos - 1].stIdx);
    nextBtn.onclick = () => curPos < flat.length - 1 && jumpToSubtopic(flat[curPos + 1].chIdx, flat[curPos + 1].stIdx);

    const isRead = state.readSubs.has(st.id);
    const readBtn = $('#markReadBtn');
    readBtn.innerHTML = `${svgIcon('i-check')} ${isRead ? 'Sudah Dibaca' : 'Tandakan Selesai'}`;
    readBtn.classList.toggle('active', isRead);

    const isBm = state.bookmarks.has(st.id);
    const bmBtn = $('#bookmarkSubBtn');
    bmBtn.innerHTML = `${svgIcon('i-bookmark')} ${isBm ? 'Ditandakan' : 'Tanda'}`;
    bmBtn.classList.toggle('active', isBm);

    updateProgressUI();
    updateScrollReadLine();
  }

  function closeMobileSidebar() {
    $('#readerSidebar').classList.remove('open');
    $('#sidebarBackdrop').classList.add('hidden');
  }

  /* ================== SUMMARY TAB ================== */
  function initSummaryFilter() {
    const sel = $('#summaryFilterSelect');
    const opts = [
      `<option value="all-subtopics" selected>Semua 31 Ringkasan Subtopik Mandiri (Lalai)</option>`,
      `<option value="exec">Ringkasan Eksekutif &amp; 5 Teras Penolakan Keganasan</option>`,
    ];
    DATA.chapters.forEach((ch, ci) => {
      opts.push(`<option value="ch-${ci}">${escHtml(ch.title)} (${ch.subtopics.length} fasal)</option>`);
    });
    sel.innerHTML = opts.join('');
    sel.addEventListener('change', renderSummary);
  }

  function renderSummary() {
    const mode = $('#summaryFilterSelect').value || 'all-subtopics';
    const box = $('#summaryContainer');

    if (mode === 'exec') {
      box.innerHTML = `
        <div class="card">
          <h3 style="margin-top:0;color:var(--primary);">Ringkasan Eksekutif Himpunan Dwirisalah</h3>
          ${DATA.executiveSummary.map(p => `<p>${formatMalayText(p)}</p>`).join('')}
        </div>
        <div class="pillars-grid">
          ${DATA.executivePillars.map(pil => `
            <div class="pillar-card">
              <h4>${escHtml(pil.title)}</h4>
              <p>${formatMalayText(pil.desc)}</p>
            </div>
          `).join('')}
        </div>
      `;
      return;
    }

    const cards = [];
    DATA.chapters.forEach((ch, ci) => {
      if (mode.startsWith('ch-') && mode !== `ch-${ci}`) return;
      cards.push(`<h3 class="sub-section-title" style="margin-top:1.25rem;">${escHtml(ch.title)}</h3>`);
      ch.subtopics.forEach((st, si) => {
        cards.push(`
          <div class="card">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.8rem;flex-wrap:wrap;">
              <div>
                <span class="risalah-pill">${escHtml(ch.risalahLabel)} · ${escHtml(st.num)}</span>
                <h4 style="margin:0.2rem 0;color:var(--primary);font-size:1.08rem;">${escHtml(st.num)}  ${escHtml(st.title)}</h4>
                <p style="font-family:'Amiri',serif;font-size:1.2rem;color:var(--gold);margin:0;" dir="rtl" lang="ar">${escHtml(st.titleAr)}</p>
              </div>
              <button type="button" class="ctrl-btn" data-sum-ch="${ci}" data-sum-st="${si}">${svgIcon('i-book')} Buka Fasal</button>
            </div>
            <p style="margin:0.75rem 0 0.55rem;">${formatMalayText(st.summary)}</p>
            <ul style="margin:0;padding-left:1.2rem;color:var(--text-muted);font-size:0.92rem;">
              ${(st.keyPoints || []).map(kp => `<li>${formatMalayText(kp)}</li>`).join('')}
            </ul>
          </div>
        `);
      });
    });

    box.innerHTML = cards.join('');
    box.querySelectorAll('[data-sum-ch]').forEach(btn => {
      btn.addEventListener('click', () => {
        jumpToSubtopic(parseInt(btn.dataset.sumCh, 10), parseInt(btn.dataset.sumSt, 10));
      });
    });
  }

  /* ================== INFOGRAPHICS TAB ================== */
  function renderInfographics() {
    const cat = state.infographicCat;
    const posters = DATA.infographics.posters.filter(p => cat === 'all' || cat === 'sintesis' || p.cat === cat);
    const modules = DATA.infographics.modules.filter(m => cat === 'all' || m.cat === cat);

    $('#postersGrid').innerHTML = posters.map(p => `
      <div class="poster-card">
        <img src="${escHtml(p.src)}" alt="${escHtml(p.title)}" class="poster-thumb" loading="lazy" data-poster-id="${escHtml(p.id)}" />
        <div class="poster-body">
          <span class="risalah-pill">Poster ${escHtml(p.no)} · ${escHtml(p.sourceRef)}</span>
          <h4>${escHtml(p.title)}</h4>
          <p>${escHtml(p.subtitle)}</p>
          <div class="poster-actions">
            <button type="button" class="ctrl-btn primary" data-zoom-poster="${escHtml(p.id)}">${svgIcon('i-maximize')} Zum Penuh</button>
            <button type="button" class="ctrl-btn" data-jump-ch="${p.chIdx}" data-jump-st="${p.stIdx}">${svgIcon('i-book')} Fasal Rujukan</button>
          </div>
        </div>
      </div>
    `).join('');

    $('#modulesGrid').innerHTML = modules.map(m => `
      <div class="card">
        <span class="risalah-pill">Modul ${escHtml(m.no)} · ${escHtml(m.badge)}</span>
        <h4 style="margin:0.25rem 0;color:var(--primary);">${escHtml(m.title)}</h4>
        <p style="font-size:0.86rem;color:var(--text-muted);margin:0 0 0.45rem;">${escHtml(m.sourceLabel)} — ${escHtml(m.desc)}</p>
        <div class="module-steps">
          ${m.steps.map(stp => `
            <div class="module-step">
              <span class="step-num">${escHtml(stp.num)}</span>
              <div>
                <strong style="font-size:0.9rem;color:var(--primary);">${escHtml(stp.title)} (${escHtml(stp.subRef)})</strong>
                <div style="font-size:0.86rem;">${formatMalayText(stp.text)}</div>
              </div>
            </div>
          `).join('')}
        </div>
        <div style="margin-top:0.85rem;">
          <button type="button" class="ctrl-btn" data-jump-ch="${m.chIdx}" data-jump-st="${m.stIdx}">${svgIcon('i-book')} Teroka Sumber</button>
        </div>
      </div>
    `).join('');

    $$('[data-zoom-poster], .poster-thumb').forEach(el => {
      el.addEventListener('click', () => {
        const pid = el.dataset.zoomPoster || el.dataset.posterId;
        const poster = DATA.infographics.posters.find(x => x.id === pid);
        if (poster) openLightbox(poster);
      });
    });

    $('#tab-infographic').querySelectorAll('[data-jump-ch]').forEach(btn => {
      btn.addEventListener('click', () => {
        jumpToSubtopic(parseInt(btn.dataset.jumpCh, 10), parseInt(btn.dataset.jumpSt, 10));
      });
    });
  }

  function openLightbox(poster) {
    state.lightboxTarget = poster;
    $('#lightboxTitle').textContent = `Infografik ${poster.no}: ${poster.title}`;
    $('#lightboxImg').src = poster.src;
    $('#lightboxImg').alt = poster.title;
    $('#lightboxCaption').textContent = `${poster.subtitle} (${poster.sourceRef})`;
    openDialog($('#lightboxModal'));
  }

  /* ================== QUOTES TAB (WITH QUICK COPY) ================== */
  function renderQuotes() {
    const q = normalizeSearchText($('#quoteSearchInput').value);
    const ris = $('#quoteRisalahFilter').value;
    const filtered = DATA.quotes.filter(item => {
      if (ris !== 'all' && item.risalah !== ris) return false;
      if (!q) return true;
      return (
        normalizeSearchText(item.title).includes(q) ||
        normalizeSearchText(item.ms).includes(q) ||
        normalizeSearchText(item.ar).includes(q) ||
        normalizeSearchText(item.chapter).includes(q)
      );
    });

    $('#quotesGrid').innerHTML = filtered.map(item => `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;flex-wrap:wrap;margin-bottom:0.35rem;">
          <span class="risalah-pill">Mutiara #${String(item.no).padStart(2, '0')} · ${escHtml(item.risalah)}</span>
          <div style="display:inline-flex;gap:0.35rem;">
            <button type="button" class="ar-speak-btn" data-copy-quote="${item.no}" title="Salin petikan dwibahasa">${svgIcon('i-copy', 'ic ic-sm')} Salin</button>
            <button type="button" class="ar-speak-btn" data-quote-ar="${escHtml(item.ar)}">${svgIcon('i-volume', 'ic ic-sm')} Dengar</button>
          </div>
        </div>
        <h4 style="margin:0.2rem 0;color:var(--primary);">${escHtml(item.title)}</h4>
        <div style="font-size:0.8rem;color:var(--text-muted);">${escHtml(item.chapter)}</div>
        <div class="quote-ar-box" dir="rtl" lang="ar">${formatArabicText(item.ar)}</div>
        <div class="quote-ms-box">«${formatMalayText(item.ms)}»</div>
      </div>
    `).join('') || '<p>Tiada mutiara kata ditemui.</p>';

    $('#quotesGrid').querySelectorAll('[data-quote-ar]').forEach(btn => {
      btn.addEventListener('click', () => speakArabicQueue([{ text: btn.dataset.quoteAr, blockId: null }]));
    });
    $('#quotesGrid').querySelectorAll('[data-copy-quote]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const qItem = DATA.quotes.find(x => String(x.no) === btn.dataset.copyQuote);
        if (!qItem) return;
        const payload = `${qItem.title}\n\n${qItem.ar}\n\n«${qItem.ms}»\n— ${qItem.risalah} (${qItem.chapter}) | Neraca-Neraca Jihad (@Nagieb.SY)`;
        try {
          await navigator.clipboard.writeText(payload);
          btn.innerHTML = `${svgIcon('i-check', 'ic ic-sm')} Disalin!`;
          setTimeout(() => { btn.innerHTML = `${svgIcon('i-copy', 'ic ic-sm')} Salin`; }, 1800);
        } catch (e) {}
      });
    });
  }

  /* ================== GLOSSARY TAB ================== */
  function renderGlossary() {
    const q = normalizeSearchText($('#glossarySearchInput').value);
    const filtered = DATA.glossary.filter(g => {
      if (!q) return true;
      return (
        normalizeSearchText(g.termAr).includes(q) ||
        normalizeSearchText(g.translit).includes(q) ||
        normalizeSearchText(g.standard).includes(q) ||
        normalizeSearchText(g.context).includes(q)
      );
    });

    $('#glossaryGrid').innerHTML = filtered.map(g => `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
          <span class="risalah-pill">${escHtml(g.risalah || 'Risalah I & II')}</span>
          <button type="button" class="ar-speak-btn" data-glos-ar="${escHtml(g.termAr)}">${svgIcon('i-volume', 'ic ic-sm')} Sebut</button>
        </div>
        <div class="glossary-term-ar" dir="rtl" lang="ar">${escHtml(state.showTashkil ? g.termAr : stripTashkil(g.termAr))}</div>
        <div class="glossary-translit">${escHtml(g.translit)} · ${escHtml(g.standard)}</div>
        <p style="margin:0.45rem 0 0;font-size:0.92rem;">${formatMalayText(g.context)}</p>
      </div>
    `).join('') || '<p>Tiada istilah glosari sepadan.</p>';

    $('#glossaryGrid').querySelectorAll('[data-glos-ar]').forEach(btn => {
      btn.addEventListener('click', () => speakArabicQueue([{ text: btn.dataset.glosAr, blockId: null }]));
    });
  }

  function ensureList(val) {
    if (Array.isArray(val)) return val;
    if (typeof val === 'string' && val.trim()) return [val.trim()];
    return [];
  }

  /* ================== UF & PBI TAB ================== */
  function renderUfPbi() {
    const uf = DATA.sumbanganUfPbi;
    const indList = ensureList(uf.actionKeys?.individu);
    const kolList = ensureList(uf.actionKeys?.kolektif);
    $('#ufPbiContainer').innerHTML = `
      <div class="card">
        <span class="risalah-pill">Kerangka Strategik Tamadun Islam</span>
        <h3 style="margin:0.3rem 0;color:var(--primary);">${escHtml(uf.subtitle)}</h3>
        <p>${formatMalayText(uf.positioning)}</p>
      </div>

      <h3 class="sub-section-title">1. Lima (5) Teras Sumbangan Pemikiran Strategik</h3>
      <div class="pillars-grid">
        ${uf.fivePillars.map(pil => `
          <div class="pillar-card">
            <span class="risalah-pill">${escHtml(pil.chapterRef)}</span>
            <h4>${escHtml(pil.title)}</h4>
            <ul style="margin:0.4rem 0 0;padding-left:1.15rem;font-size:0.9rem;">
              ${pil.points.map(pt => `<li>${formatMalayText(pt)}</li>`).join('')}
            </ul>
          </div>
        `).join('')}
      </div>

      <div class="card" style="margin-top:1.3rem;">
        <h3 style="margin-top:0;color:var(--primary);">2. Pemetaan Lapan (8) Tonggak Kuasa Nasional</h3>
        <div class="data-table-wrap">
          <table class="data-table">
            <thead><tr><th>No.</th><th>Tonggak Kuasa Nasional</th><th>Peranan &amp; Sumbangan Dwirisalah</th></tr></thead>
            <tbody>
              ${uf.eightKuasaNasional.map(item => `
                <tr>
                  <td><strong>${item.no}</strong></td>
                  <td><strong>${escHtml(item.tonggak)}</strong></td>
                  <td>${formatMalayText(item.peranan)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <h3 class="sub-section-title" style="margin-top:1.3rem;">3. Ciri Ummah Fadhilah Terhasil</h3>
      <div class="pillars-grid">
        ${uf.ummahFadhilah.map(item => `
          <div class="card" style="margin-bottom:0;">
            <h4 style="margin:0 0 0.35rem;color:var(--primary);">${escHtml(item.title)}</h4>
            <p style="margin:0;font-size:0.92rem;">${formatMalayText(item.desc)}</p>
          </div>
        `).join('')}
      </div>

      <div class="card" style="margin-top:1.3rem;">
        <h3 style="margin-top:0;color:var(--primary);">4. Dua Belas (12) Anjakan Pemetaan PBI</h3>
        <div class="data-table-wrap">
          <table class="data-table">
            <thead><tr><th>No.</th><th>Anjakan PBI</th><th>Huraian Strategik</th></tr></thead>
            <tbody>
              ${uf.pbiShifts.map(item => `
                <tr>
                  <td><strong>${item.no}</strong></td>
                  <td><strong>${escHtml(item.title)}</strong></td>
                  <td>${formatMalayText(item.desc)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="downloads-card" style="margin-top:1.3rem;">
        <h3 style="margin-top:0;color:var(--primary);">5. Slogan &amp; Pelan Tindakan Praktis</h3>
        <p style="font-weight:700;font-size:1.03rem;color:var(--gold);">${escHtml(uf.actionKeys.slogan)}</p>
        <div class="pillars-grid">
          <div class="card" style="margin-bottom:0;">
            <h4 style="margin-top:0;color:var(--primary);">Tindakan Individu</h4>
            <ul style="margin:0;padding-left:1.2rem;font-size:0.92rem;">
              ${indList.map(x => `<li>${formatMalayText(x)}</li>`).join('')}
            </ul>
          </div>
          <div class="card" style="margin-bottom:0;">
            <h4 style="margin-top:0;color:var(--primary);">Tindakan Kolektif</h4>
            <ul style="margin:0;padding-left:1.2rem;font-size:0.92rem;">
              ${kolList.map(x => `<li>${formatMalayText(x)}</li>`).join('')}
            </ul>
          </div>
        </div>
      </div>
    `;
  }

  /* ================== QUIZ TAB ================== */
  function renderQuiz() {
    const box = $('#quizContainer');
    let score = 0;
    Object.entries(state.quizAnswers).forEach(([qi, picked]) => {
      if (DATA.quiz[qi]?.ans === picked) score += 1;
    });
    const answeredCount = Object.keys(state.quizAnswers).length;
    $('#quizScoreText').textContent = `Skor: ${score} / ${DATA.quiz.length} (${answeredCount} dijawab)`;

    box.innerHTML = DATA.quiz.map((item, qi) => {
      const picked = state.quizAnswers[qi];
      const answered = typeof picked === 'number';
      return `
        <div class="quiz-q-card">
          <strong style="color:var(--primary);">Soalan ${qi + 1}.</strong> ${formatMalayText(item.q)}
          <div class="quiz-opts">
            ${item.opts.map((opt, oi) => {
              let cls = 'quiz-opt-btn';
              if (answered) {
                if (oi === item.ans) cls += ' correct';
                else if (oi === picked) cls += ' wrong';
              }
              return `<button type="button" class="${cls}" data-q="${qi}" data-o="${oi}" ${answered ? 'disabled' : ''}>${String.fromCharCode(65 + oi)}. ${formatMalayText(opt)}</button>`;
            }).join('')}
          </div>
          ${answered ? `<div class="quiz-exp"><strong>Penjelasan:</strong> ${formatMalayText(item.exp)}</div>` : ''}
        </div>
      `;
    }).join('');

    box.querySelectorAll('.quiz-opt-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.quizAnswers[parseInt(btn.dataset.q, 10)] = parseInt(btn.dataset.o, 10);
        renderQuiz();
      });
    });
  }

  /* ================== FOOTNOTES TAB & MODAL ================== */
  function renderFootnotes() {
    const q = normalizeSearchText($('#fnSearchInput').value);
    const ris = $('#fnFilterSelect').value;
    const filtered = DATA.footnotes.filter(fn => {
      if (ris === 'risalah1' && !fn.chapterId.startsWith('ch_r1')) return false;
      if (ris === 'risalah2' && fn.chapterId.startsWith('ch_r1')) return false;
      if (!q) return true;
      return (
        normalizeSearchText(fn.text).includes(q) ||
        normalizeSearchText(fn.section).includes(q) ||
        String(fn.num) === q
      );
    });

    $('#footnotesList').innerHTML = filtered.map(fn => `
      <div class="fn-item">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.35rem;">
          <div>
            <span class="fn-num-badge">[${fn.num}]</span>
            <strong style="font-size:0.9rem;color:var(--primary);margin-left:0.35rem;">${escHtml(fn.risalah)}</strong>
            <span style="font-size:0.84rem;color:var(--text-muted);"> · ${escHtml(fn.section)}</span>
          </div>
          <span class="risalah-pill">${escHtml(fn.origin || 'penterjemah')}</span>
        </div>
        <div style="font-size:0.94rem;">${formatMalayText(fn.text)}</div>
      </div>
    `).join('') || '<p>Tiada nota kaki sepadan.</p>';
  }

  function openFootnoteModal(num) {
    const fn = DATA.footnotes.find(f => f.num === num);
    if (!fn) return;
    $('#fnModalTitle').innerHTML = `${svgIcon('i-file')} Nota Kaki [${fn.num}] · ${escHtml(fn.risalah)}`;
    $('#fnModalBody').innerHTML = `
      <p style="margin-top:0;font-size:0.86rem;color:var(--text-muted);"><strong>Rujukan Fasal:</strong> ${escHtml(fn.section)}</p>
      <p style="font-size:1rem;line-height:1.72;">${formatMalayText(fn.text)}</p>
    `;
    openDialog($('#fnModal'));
  }

  /* ================== GLOBAL SEARCH & BOOKMARKS ================== */
  function runGlobalSearch() {
    const raw = $('#globalSearchInput').value.trim();
    const q = normalizeSearchText(raw);
    const listEl = $('#searchResultsList');
    const metaEl = $('#searchResultsCount');

    if (q.length < 2) {
      metaEl.textContent = 'Masukkan sekurang-kurangnya 2 aksara untuk mencari seluruh 31 fasal, nota kaki, mutiara kata, dan glosari.';
      listEl.innerHTML = '';
      return;
    }

    const hits = [];
    DATA.chapters.forEach((ch, ci) => {
      ch.subtopics.forEach((st, si) => {
        for (let bi = 0; bi < st.blocks.length; bi++) {
          const bm = st.blocks[bi].text;
          const ar = st.arabicBlocks[bi]?.ar || '';
          if (normalizeSearchText(bm).includes(q) || normalizeSearchText(ar).includes(q)) {
            hits.push({
              kind: 'Fasal',
              label: `${ch.risalahLabel} · ${st.num} ${st.title}`,
              snippet: bm.slice(0, 210) + (bm.length > 210 ? '…' : ''),
              chIdx: ci,
              stIdx: si,
            });
            break;
          }
        }
      });
    });

    DATA.footnotes.forEach(fn => {
      if (normalizeSearchText(fn.text).includes(q)) {
        hits.push({
          kind: `Nota [${fn.num}]`,
          label: `${fn.risalah} · ${fn.section}`,
          snippet: fn.text.slice(0, 210) + (fn.text.length > 210 ? '…' : ''),
          fnNum: fn.num,
        });
      }
    });

    DATA.glossary.forEach(g => {
      if (normalizeSearchText(g.termAr + ' ' + g.translit + ' ' + g.standard + ' ' + g.context).includes(q)) {
        hits.push({
          kind: 'Glosari',
          label: `${g.translit} (${g.standard})`,
          snippet: g.context,
          tab: 'glossary',
        });
      }
    });

    metaEl.textContent = `Ditemui ${hits.length} padanan bagi "${raw}".`;
    listEl.innerHTML = hits.slice(0, 50).map((h, i) => `
      <div class="search-result-item" data-hit-idx="${i}">
        <span class="risalah-pill">${escHtml(h.kind)}</span>
        <strong style="display:block;color:var(--primary);margin:0.2rem 0;">${escHtml(h.label)}</strong>
        <div style="font-size:0.86rem;color:var(--text-muted);">${escHtml(h.snippet)}</div>
      </div>
    `).join('');

    listEl.querySelectorAll('.search-result-item').forEach(el => {
      el.addEventListener('click', () => {
        const h = hits[parseInt(el.dataset.hitIdx, 10)];
        closeDialog($('#searchModal'));
        if (typeof h.chIdx === 'number') {
          jumpToSubtopic(h.chIdx, h.stIdx);
        } else if (h.fnNum) {
          openFootnoteModal(h.fnNum);
        } else if (h.tab) {
          switchTab(h.tab);
        }
      });
    });
  }

  function renderBookmarksModal() {
    const box = $('#bookmarksList');
    if (state.bookmarks.size === 0) {
      box.innerHTML = '<p style="color:var(--text-muted);">Belum ada fasal ditandakan. Klik butang «Tanda» ketika membaca.</p>';
      return;
    }
    const items = getFlatSubtopics('all').filter(x => state.bookmarks.has(x.st.id));
    box.innerHTML = items.map(x => `
      <div class="search-result-item" style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
        <div data-bm-ch="${x.chIdx}" data-bm-st="${x.stIdx}" style="flex:1;cursor:pointer;">
          <span class="risalah-pill">${escHtml(x.ch.risalahLabel)}</span>
          <strong style="display:block;color:var(--primary);">${escHtml(x.st.num)}  ${escHtml(x.st.title)}</strong>
        </div>
        <button type="button" class="ctrl-btn" data-bm-del="${escHtml(x.st.id)}">${svgIcon('i-close', 'ic ic-sm')} Buang</button>
      </div>
    `).join('');

    box.querySelectorAll('[data-bm-ch]').forEach(el => {
      el.addEventListener('click', () => {
        closeDialog($('#bookmarksModal'));
        jumpToSubtopic(parseInt(el.dataset.bmCh, 10), parseInt(el.dataset.bmSt, 10));
      });
    });
    box.querySelectorAll('[data-bm-del]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.bookmarks.delete(btn.dataset.bmDel);
        localStorage.setItem(STORAGE_KEYS.bookmarks, JSON.stringify([...state.bookmarks]));
        updateProgressUI();
        renderSidebar();
        renderReader();
        renderBookmarksModal();
      });
    });
  }

  /* ================== ARABIC WEB SPEECH TTS + ACTIVE HIGHLIGHT ================== */
  function getVoiceScore(v) {
    const name = (v.name || '').toLowerCase();
    const lang = (v.lang || '').toLowerCase().replace('_', '-');
    const isOnline = /online|natural/.test(name);
    if (/hamed/.test(name) && isOnline) return 1;
    if (/zariyah|salma|shakir|bassel|hamdan|omar|layla/.test(name) && isOnline) return 2;
    if (isOnline) return 3;
    if (/maged|tarik|laila/.test(name)) return 4;
    if (/google/.test(name)) return 5;
    if (/hamed/.test(name)) return 6;
    if (/naayf|zariyah|salma|shakir/.test(name)) return 7;
    if (lang === 'ar-sa') return 8;
    return 9;
  }

  function updateVoiceQualityHint(voice) {
    if (state.ttsActive || !$('#ttsStatusText')) return;
    const isOnline = voice && /online|natural/i.test(voice.name || '');
    $('#ttsStatusText').textContent = isOnline
      ? 'Suara Neural Studio aktif — kualiti Fusha paling jelas'
      : 'Suara sistem/pelayar aktif (guna Microsoft Edge untuk suara Neural Hamed/Zariyah)';
  }

  function populateArabicVoices() {
    if (!('speechSynthesis' in window)) {
      $('#arVoiceBar').classList.add('hidden');
      return;
    }
    const voices = window.speechSynthesis.getVoices() || [];
    const arVoices = voices.filter(v => /^ar/i.test(v.lang));
    const sel = $('#arVoiceSelect');

    if (arVoices.length === 0) {
      sel.innerHTML = '<option value="">Suara Arab Lalai Pelayar (ar-SA)</option>';
      updateVoiceQualityHint(null);
      return;
    }

    arVoices.sort((a, b) => getVoiceScore(a) - getVoiceScore(b));

    sel.innerHTML = arVoices.map(v => {
      const cleanName = v.name.replace(/Microsoft |Online \(Natural\) - /g, '');
      const tag = /online|natural/i.test(v.name) ? ' · Neural' : '';
      return `<option value="${escHtml(v.voiceURI)}">${escHtml(cleanName)}${tag} (${escHtml(v.lang)})</option>`;
    }).join('');

    if (state.selectedVoiceURI && arVoices.some(v => v.voiceURI === state.selectedVoiceURI)) {
      sel.value = state.selectedVoiceURI;
    } else if (arVoices[0]) {
      state.selectedVoiceURI = arVoices[0].voiceURI;
      sel.value = state.selectedVoiceURI;
    }
    const activeVoice = arVoices.find(v => v.voiceURI === sel.value) || arVoices[0];
    updateVoiceQualityHint(activeVoice);
  }

  function getActiveVoice() {
    if (!('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    return voices.find(v => v.voiceURI === state.selectedVoiceURI)
      || voices.find(v => /^ar/i.test(v.lang))
      || null;
  }

  function isBasmalahText(text) {
    const plain = stripTashkil(String(text || '')).replace(/[^\u0621-\u064A\s]/g, '').trim();
    return plain === 'بسم الله الرحمن الرحيم' || plain === 'بسم الله الرحمان الرحيم';
  }

  function cleanTtsArabic(raw, isOnlineNeural = false) {
    let s = String(raw || '')
      .replace(/[\u0640\u06D6-\u06ED\u06DD﴿﴾۝«»*•\[\]()]/g, ' ') // buang tatweel, tanda waqf, kurungan & simbol
      .replace(/\u0671/g, '\u0627')                                 // Alif Waslah (ٱ) -> Alif (ا)
      .replace(/إِلَ?\u0670ه/g, 'إِلَاه')                           // pastikan mad jelas pada ilah
      .replace(/\u0649\u0670/g, '\u0649')                           // عَلَىٰ -> عَلَى, إِلَىٰ -> إِلَى, حَتَّىٰ -> حَتَّى
      .replace(/([\u064B-\u0650])\u0651/g, '\u0651$1')              // seragamkan susunan syaddah + baris sebelum rawatan khanjariyyah
      .replace(/\u0627\u0644\u0631\u0651\u064E\u062D\u0652\u0645\u064E?\u0670\u0646([\u064E\u064F\u0650]?)/g, isOnlineNeural ? 'الرَّحْمَن$1' : 'الرَّحْمَان$1')
      .replace(/\u064E?\u0670/g, '\u064E')                          // هٰذَا -> هَذَا, ذٰلِكَ -> ذَلِكَ
      .replace(/\u0627\u064B/g, '\u064B\u0627')                      // seragamkan tanwin fathah sebelum alif (اً -> ًا)
      .replace(/\.{2,}|—|–/g, '، ')                                 // tukar elipsis & sengkang panjang ke jeda koma halus
      .replace(/([،؛:؟!.])([^\s])/g, '$1 $2')                       // pastikan jarak selepas tanda baca
      .replace(/\s+/g, ' ')
      .trim();

    if (isBasmalahText(s)) {
      // Hentian waqaf neutral dan penuh adab pada hujung Basmalah ("ar-Raḥīm.") tanpa U+0670
      s = isOnlineNeural
        ? 'بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمْ.'
        : 'بِسْمِ اللَّهِ الرَّحْمَانِ الرَّحِيمْ.';
    }

    if (!isOnlineNeural) {
      // Untuk Chrome (Google العربية) & Brave (Naayf): baca ta' marbutah (ة) berbaris di tengah ayat (waṣl) sebagai ت
      // supaya "وَالصَّلَاةُ وَالسَّلَامُ" dibaca "waṣ-ṣalātu was-salām", bukan "waṣ-ṣalāhu"
      s = s
        .replace(/\u0629\u064B(?=\s+[\u0621-\u064A])/g, '\u062A\u064B\u0627')
        .replace(/\u0629([\u064E\u064F\u0650\u064C\u064D])(?=\s+[\u0621-\u064A])/g, '\u062A$1');
    }
    return s;
  }

  function splitSpeechChunks(text, isOnlineNeural = false) {
    const cleaned = cleanTtsArabic(text, isOnlineNeural);
    if (!cleaned) return [];
    const parts = cleaned.split(/(?<=[.!?؟،؛:])\s+/);
    const out = [];
    for (const p of parts) {
      if (p.length <= 210) {
        out.push(p);
      } else {
        const words = p.split(' ');
        let buf = '';
        for (const w of words) {
          if ((buf + ' ' + w).length > 200) {
            if (buf) out.push(buf.trim());
            buf = w;
          } else {
            buf = buf ? `${buf} ${w}` : w;
          }
        }
        if (buf) out.push(buf.trim());
      }
    }
    return out;
  }

  function clearSpeakingHighlight() {
    $$('.block-row.speaking-active').forEach(el => el.classList.remove('speaking-active'));
  }

  function stopTTS() {
    state.ttsQueue = [];
    state.ttsActive = false;
    clearSpeakingHighlight();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    $('#ttsStopBtn')?.classList.add('hidden');
    updateVoiceQualityHint(getActiveVoice());
  }

  function speakNextInQueue() {
    clearSpeakingHighlight();
    if (!state.ttsQueue.length) {
      stopTTS();
      return;
    }
    const item = state.ttsQueue.shift();
    const voice = getActiveVoice();
    const isOnlineNeural = !!(voice && /online|natural/i.test(voice.name || ''));
    const text = cleanTtsArabic(item.text, isOnlineNeural);
    if (!text) {
      speakNextInQueue();
      return;
    }
    if (item.blockId) {
      const el = document.getElementById(item.blockId);
      if (el) {
        el.classList.add('speaking-active');
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
    const utt = new SpeechSynthesisUtterance(text);
    utt.lang = 'ar-SA';
    const basmalahBlock = isBasmalahText(text);
    utt.rate = basmalahBlock ? Math.min(state.ttsRate, 0.88) : state.ttsRate;
    if (voice) utt.voice = voice;
    utt.onend = () => {
      if (!state.ttsActive) return;
      if (basmalahBlock && state.ttsQueue.length > 0) {
        setTimeout(() => { if (state.ttsActive) speakNextInQueue(); }, 220);
      } else {
        speakNextInQueue();
      }
    };
    utt.onerror = () => stopTTS();
    window.speechSynthesis.speak(utt);
  }

  function speakArabicQueue(items) {
    if (!('speechSynthesis' in window)) {
      alert('Pelayar anda tidak menyokong ciri pembacaan suara (Web Speech API).');
      return;
    }
    stopTTS();
    const voice = getActiveVoice();
    const isOnlineNeural = !!(voice && /online|natural/i.test(voice.name || ''));
    const expanded = [];
    for (const item of items) {
      if (!item || !item.text) continue;
      for (const chunk of splitSpeechChunks(item.text, isOnlineNeural)) {
        expanded.push({ text: chunk, blockId: item.blockId || null });
      }
    }
    state.ttsQueue = expanded;
    if (!state.ttsQueue.length) return;
    state.ttsActive = true;
    $('#ttsStopBtn').classList.remove('hidden');
    $('#ttsStatusText').textContent = `Sedang membaca (${state.ttsQueue.length} segmen Arab)...`;
    speakNextInQueue();
  }

  /* ================== EVENT BINDINGS & INIT ================== */
  function bindEvents() {
    $$('.theme-btn').forEach(b => b.addEventListener('click', () => applyTheme(b.dataset.theme)));
    $('#fontDecBtn').addEventListener('click', () => applyFontSize(state.readerFontPx - 1));
    $('#fontIncBtn').addEventListener('click', () => applyFontSize(state.readerFontPx + 1));
    $('#printBtn').addEventListener('click', () => window.print());
    $('#focusModeBtn').addEventListener('click', () => toggleFocusMode());
    $('#toggleHeroCompactBtn').addEventListener('click', () => applyHeroCompact(!state.heroCompact));

    $$('[data-quick-risalah]').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.quickRisalah;
        const targetBtn = $(`#risalahSwitcher .ris-btn[data-risalah="${target}"]`);
        if (targetBtn) targetBtn.click();
        switchTab('reader');
      });
    });

    $$('#tabNav .tab-btn').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));

    $$('#risalahSwitcher .ris-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.risalahFilter = btn.dataset.risalah;
        localStorage.setItem(STORAGE_KEYS.risalahFilter, state.risalahFilter);
        $$('#risalahSwitcher .ris-btn').forEach(x => x.classList.toggle('active', x === btn));
        ensureValidReaderPosition();
        renderSidebar();
        renderReader();
      });
    });

    $$('#viewScopeToggle .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.viewScope = btn.dataset.scope;
        localStorage.setItem(STORAGE_KEYS.viewScope, state.viewScope);
        $$('#viewScopeToggle .seg-btn').forEach(x => x.classList.toggle('active', x === btn));
        renderReader();
      });
    });

    $$('#langModeToggle .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.langMode = btn.dataset.lang;
        localStorage.setItem(STORAGE_KEYS.langMode, state.langMode);
        $$('#langModeToggle .seg-btn').forEach(x => x.classList.toggle('active', x === btn));
        renderReader();
      });
    });

    $('#tashkilBtn').addEventListener('click', () => {
      state.showTashkil = !state.showTashkil;
      localStorage.setItem(STORAGE_KEYS.tashkil, String(state.showTashkil));
      $('#tashkilBtn').textContent = state.showTashkil ? 'Tasykil: HIDUP' : 'Uji Bacaan (Tanpa Baris)';
      $('#tashkilBtn').classList.toggle('active', state.showTashkil);
      renderReader();
      renderGlossary();
      renderQuotes();
    });

    $('#ttsChapterBtn').addEventListener('click', () => {
      const st = DATA.chapters[state.chIdx].subtopics[state.stIdx];
      const queue = [];
      if (st.titleAr) queue.push({ text: st.titleAr, blockId: null });
      st.arabicBlocks.forEach((a, bi) => {
        if (a.ar) queue.push({ text: a.ar, blockId: `blk-${st.id}-${bi}` });
      });
      speakArabicQueue(queue);
    });
    $('#ttsStopBtn').addEventListener('click', stopTTS);
    $('#arVoiceSelect').addEventListener('change', (e) => {
      state.selectedVoiceURI = e.target.value;
      localStorage.setItem(STORAGE_KEYS.arVoice, state.selectedVoiceURI);
      const voices = window.speechSynthesis.getVoices() || [];
      const activeVoice = voices.find(v => v.voiceURI === state.selectedVoiceURI);
      updateVoiceQualityHint(activeVoice);
    });
    $$('.speed-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.ttsRate = parseFloat(btn.dataset.rate);
        localStorage.setItem(STORAGE_KEYS.arRate, String(state.ttsRate));
        $$('.speed-btn').forEach(x => x.classList.toggle('active', x === btn));
      });
    });

    $('#toggleSidebarBtn').addEventListener('click', () => {
      $('#readerSidebar').classList.add('open');
      $('#sidebarBackdrop').classList.remove('hidden');
    });
    $('#closeSidebarBtn').addEventListener('click', closeMobileSidebar);
    $('#sidebarBackdrop').addEventListener('click', closeMobileSidebar);
    $('#sidebarSearch').addEventListener('input', renderSidebar);

    $('#markReadBtn').addEventListener('click', () => {
      const st = DATA.chapters[state.chIdx].subtopics[state.stIdx];
      if (state.readSubs.has(st.id)) state.readSubs.delete(st.id);
      else state.readSubs.add(st.id);
      localStorage.setItem(STORAGE_KEYS.readSubs, JSON.stringify([...state.readSubs]));
      renderSidebar();
      renderReader();
    });

    $('#bookmarkSubBtn').addEventListener('click', () => {
      const st = DATA.chapters[state.chIdx].subtopics[state.stIdx];
      if (state.bookmarks.has(st.id)) state.bookmarks.delete(st.id);
      else state.bookmarks.add(st.id);
      localStorage.setItem(STORAGE_KEYS.bookmarks, JSON.stringify([...state.bookmarks]));
      renderSidebar();
      renderReader();
    });

    // Native <dialog> Modals
    $('#openSearchBtn').addEventListener('click', () => {
      openDialog($('#searchModal'));
      setTimeout(() => $('#globalSearchInput').focus(), 40);
    });
    $('#closeSearchModal').addEventListener('click', () => closeDialog($('#searchModal')));
    $('#globalSearchInput').addEventListener('input', runGlobalSearch);

    $('#openBookmarksBtn').addEventListener('click', () => {
      renderBookmarksModal();
      openDialog($('#bookmarksModal'));
    });
    $('#closeBookmarksModal').addEventListener('click', () => closeDialog($('#bookmarksModal')));
    $('#closeFnModal').addEventListener('click', () => closeDialog($('#fnModal')));
    $('#closeLightboxModal').addEventListener('click', () => closeDialog($('#lightboxModal')));
    $('#lightboxJumpBtn').addEventListener('click', () => {
      closeDialog($('#lightboxModal'));
      if (state.lightboxTarget) {
        jumpToSubtopic(state.lightboxTarget.chIdx, state.lightboxTarget.stIdx);
      }
    });

    $$('#infographicFilter .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.infographicCat = btn.dataset.cat;
        $$('#infographicFilter .seg-btn').forEach(x => x.classList.toggle('active', x === btn));
        renderInfographics();
      });
    });
    $('#quoteSearchInput').addEventListener('input', renderQuotes);
    $('#quoteRisalahFilter').addEventListener('change', renderQuotes);
    $('#glossarySearchInput').addEventListener('input', renderGlossary);
    $('#fnSearchInput').addEventListener('input', renderFootnotes);
    $('#fnFilterSelect').addEventListener('change', renderFootnotes);
    $('#quizResetBtn').addEventListener('click', () => {
      state.quizAnswers = {};
      renderQuiz();
    });

    window.addEventListener('scroll', updateScrollReadLine, { passive: true });

    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openDialog($('#searchModal'));
        setTimeout(() => $('#globalSearchInput').focus(), 40);
        return;
      }
      if (e.key === 'Escape') {
        if (state.focusMode) toggleFocusMode(false);
        closeMobileSidebar();
        return;
      }
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ($$('dialog[open]').length > 0) return;
      if (e.key.toLowerCase() === 'f') {
        toggleFocusMode();
        return;
      }
      if (state.activeTab === 'reader') {
        if (e.key === 'ArrowLeft') $('#prevSubBtn').click();
        else if (e.key === 'ArrowRight') $('#nextSubBtn').click();
      }
    });
  }

  function restoreControlStates() {
    applyTheme(state.theme);
    applyFontSize(state.readerFontPx);
    applyHeroCompact(state.heroCompact);
    $$('#risalahSwitcher .ris-btn').forEach(b => b.classList.toggle('active', b.dataset.risalah === state.risalahFilter));
    $$('#viewScopeToggle .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.scope === state.viewScope));
    $$('#langModeToggle .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.lang === state.langMode));
    $('#tashkilBtn').textContent = state.showTashkil ? 'Tasykil: HIDUP' : 'Uji Bacaan (Tanpa Baris)';
    $('#tashkilBtn').classList.toggle('active', state.showTashkil);
    $$('.speed-btn').forEach(b => b.classList.toggle('active', parseFloat(b.dataset.rate) === state.ttsRate));
  }

  function init() {
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').then(reg => reg.update()).catch(() => {});
    }
    installDialogLightDismissFallback();
    restoreControlStates();
    bindEvents();
    const steps = [
      initSummaryFilter,
      renderSidebar,
      renderReader,
      renderSummary,
      renderInfographics,
      renderQuotes,
      renderGlossary,
      renderUfPbi,
      renderQuiz,
      renderFootnotes,
    ];
    steps.forEach(fn => {
      try { fn(); } catch (err) { console.error('Render error in', fn.name, err); }
    });

    if ('speechSynthesis' in window) {
      populateArabicVoices();
      window.speechSynthesis.onvoiceschanged = populateArabicVoices;
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
