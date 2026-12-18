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
    quizAnswers: 'neraca_quiz_v2',
    quizGroup: 'neraca_quiz_group_v1',
  };

  function safeJsonParse(str, fallback) {
    try { return JSON.parse(str); } catch (e) { return fallback; }
  }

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
    quizAnswers: safeJsonParse(localStorage.getItem(STORAGE_KEYS.quizAnswers) || '{}', {}) || {},
    quizOrder: {},
    quizGroup: localStorage.getItem(STORAGE_KEYS.quizGroup) || 'r1',
    quizShowQuestions: false,
    quizRevealSchema: false,
    readerQuizSchema: false,
    quizMatchDraft: {},
    quizTfDraft: {},
    quizMultiDraft: {},
    quizFillDraft: {},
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
    $$('.drawer-tab-btn').forEach(b => {
      const active = b.dataset.tab === tabId;
      b.classList.toggle('active', active);
      if (active) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    $$('.tab-panel').forEach(p => p.classList.toggle('active', p.id === `tab-${tabId}`));
    if (tabId !== 'reader') stopTTS();
    updateScrollReadLine();
  }

  function getStickyHeaderOffset() {
    const tb = $('.topbar');
    const h = tb ? Math.ceil(tb.getBoundingClientRect().height) : 64;
    return h + 12;
  }

  function scrollToElementTop(el, behavior = 'smooth') {
    if (!el) return;
    const targetY = Math.max(0, window.scrollY + el.getBoundingClientRect().top - getStickyHeaderOffset());
    const resolvedBehavior = Math.abs(targetY - window.scrollY) > 2200 ? 'instant' : behavior;
    window.scrollTo({ top: targetY, behavior: resolvedBehavior });
  }

  function scrollToActiveSubtopic(behavior = 'smooth') {
    const st = DATA.chapters[state.chIdx]?.subtopics[state.stIdx];
    const subCard = st ? $(`.subtopic-card[data-sub-id="${st.id}"]`, $('#readerContent')) : null;
    const target = (state.viewScope === 'chapter' && subCard) ? subCard : ($('#readerArticle') || subCard);
    if (target) scrollToElementTop(target, behavior);
  }

  function goHomeToFrontpage() {
    if (state.focusMode) toggleFocusMode(false);
    if (state.heroCompact) applyHeroCompact(false);
    if (state.activeTab !== 'reader') switchTab('reader');
    const resolvedBehavior = window.scrollY > 2200 ? 'instant' : 'smooth';
    window.scrollTo({ top: 0, behavior: resolvedBehavior });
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
    $('#sidebarTree')?.querySelector('.sidebar-sub-btn.active')?.scrollIntoView({ block: 'nearest' });
    renderReader();
    closeMobileSidebar();
    scrollToActiveSubtopic('smooth');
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
    const isAtEndOfChapter = state.viewScope === 'chapter' || state.stIdx === ch.subtopics.length - 1;
    const endQuizHtml = isAtEndOfChapter ? renderChapterEndQuizSection(ch) : '';
    if (state.viewScope === 'chapter') {
      container.innerHTML = ch.subtopics.map(item => renderSubtopicBlockHtml(ch, item)).join('') + endQuizHtml;
    } else {
      container.innerHTML = renderSubtopicBlockHtml(ch, st) + endQuizHtml;
    }
    if (isAtEndOfChapter) bindReaderQuizEvents(container, ch);

    container.querySelectorAll('.fn-sup-btn').forEach(btn => {
      btn.addEventListener('click', () => openFootnoteModal(parseInt(btn.dataset.fn, 10)));
    });

    container.querySelectorAll('[data-speak-text]').forEach(btn => {
      btn.addEventListener('click', () => {
        speakArabicQueue([{ text: btn.dataset.speakText, blockId: btn.dataset.speakBlock, audioKey: btn.dataset.speakBlock }]);
      });
    });

    container.querySelectorAll('[data-speak-sub]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sid = btn.dataset.speakSub;
        const found = getFlatSubtopics('all').find(x => x.st.id === sid);
        if (found) {
          const queue = [];
          if (found.st.titleAr) queue.push({ text: found.st.titleAr, blockId: null, audioKey: `title-${found.st.id}` });
          found.st.arabicBlocks.forEach((a, bi) => {
            if (a.ar) queue.push({ text: a.ar, blockId: `blk-${found.st.id}-${bi}`, audioKey: `blk-${found.st.id}-${bi}` });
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

  const mobileMq = window.matchMedia('(max-width: 1024px)');
  let lastSidebarTrigger = null;

  function setOutsideDrawerInert(isInert) {
    ['header.topbar', '#heroMasthead', '#tabNav', 'main.main-container', '.app-footer'].forEach(sel => {
      const el = $(sel);
      if (el) el.inert = isInert;
    });
  }

  function syncSidebarMount() {
    const sidebar = $('#readerSidebar');
    const backdrop = $('#sidebarBackdrop');
    const layout = $('.reader-layout');
    const article = $('#readerArticle');
    if (!sidebar || !backdrop || !layout || !article) return;

    if (mobileMq.matches) {
      if (sidebar.parentElement !== document.body) {
        document.body.appendChild(backdrop);
        document.body.appendChild(sidebar);
      }
      sidebar.setAttribute('role', 'dialog');
      if (!sidebar.classList.contains('open')) sidebar.inert = true;
    } else {
      closeMobileSidebar(false);
      sidebar.removeAttribute('role');
      sidebar.removeAttribute('aria-modal');
      sidebar.inert = false;
      if (sidebar.parentElement !== layout) {
        layout.insertBefore(sidebar, article);
        layout.insertBefore(backdrop, article);
      }
    }
  }

  function syncDrawerTriggerStates(isOpen) {
    ['#headerMenuBtn', '#toggleSidebarBtn'].forEach(sel => {
      const btn = $(sel);
      if (btn) btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });
  }

  function openMobileSidebar(triggerEl) {
    const sidebar = $('#readerSidebar');
    const backdrop = $('#sidebarBackdrop');
    const closeBtn = $('#closeSidebarBtn');
    if (!sidebar || !backdrop) return;
    if (triggerEl instanceof Element) lastSidebarTrigger = triggerEl;
    if (mobileMq.matches) syncSidebarMount();
    sidebar.inert = false;
    sidebar.classList.add('open');
    backdrop.classList.remove('hidden');
    if (mobileMq.matches) {
      sidebar.setAttribute('aria-modal', 'true');
      setOutsideDrawerInert(true);
      document.body.classList.add('drawer-open');
    }
    syncDrawerTriggerStates(true);
    if (closeBtn) closeBtn.focus();
  }

  function closeMobileSidebar(restoreFocus = true) {
    const sidebar = $('#readerSidebar');
    const backdrop = $('#sidebarBackdrop');
    if (!sidebar || !backdrop) return;
    const wasOpen = sidebar.classList.contains('open');
    sidebar.classList.remove('open');
    sidebar.removeAttribute('aria-modal');
    backdrop.classList.add('hidden');
    setOutsideDrawerInert(false);
    document.body.classList.remove('drawer-open');
    if (mobileMq.matches) sidebar.inert = true;
    syncDrawerTriggerStates(false);
    const targetBtn = (lastSidebarTrigger && document.contains(lastSidebarTrigger))
      ? lastSidebarTrigger
      : ($('#headerMenuBtn') || $('#toggleSidebarBtn'));
    if (wasOpen && restoreFocus && targetBtn && mobileMq.matches) {
      targetBtn.focus();
    }
  }

  function setupDrawerSwipeGesture() {
    const sidebar = $('#readerSidebar');
    if (!sidebar) return;
    let startX = 0;
    let startY = 0;
    let tracking = false;
    sidebar.addEventListener('touchstart', (e) => {
      if (!mobileMq.matches || !sidebar.classList.contains('open') || e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      tracking = true;
    }, { passive: true });
    sidebar.addEventListener('touchend', (e) => {
      if (!tracking || e.changedTouches.length !== 1) return;
      tracking = false;
      const dx = e.changedTouches[0].clientX - startX;
      const dy = e.changedTouches[0].clientY - startY;
      if (dx < -56 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        closeMobileSidebar(true);
      }
    }, { passive: true });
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
    const stage = $('#lightboxStage');
    if (stage) {
      stage.className = 'lightbox-stage zoom-wide';
      stage.scrollTop = 0;
      stage.scrollLeft = 0;
    }
    $$('#lightboxZoomToggle .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.zoom === 'wide'));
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
            <button type="button" class="ar-speak-btn" data-quote-ar="${escHtml(item.ar)}" data-quote-no="${item.no}">${svgIcon('i-volume', 'ic ic-sm')} Dengar</button>
          </div>
        </div>
        <h4 style="margin:0.2rem 0;color:var(--primary);">${escHtml(item.title)}</h4>
        <div style="font-size:0.8rem;color:var(--text-muted);">${escHtml(item.chapter)}</div>
        <div class="quote-ar-box" dir="rtl" lang="ar">${formatArabicText(item.ar)}</div>
        <div class="quote-ms-box">«${formatMalayText(item.ms)}»</div>
      </div>
    `).join('') || '<p>Tiada mutiara kata ditemui.</p>';

    $('#quotesGrid').querySelectorAll('[data-quote-ar]').forEach(btn => {
      btn.addEventListener('click', () => speakArabicQueue([{
        text: btn.dataset.quoteAr,
        blockId: null,
        audioKey: btn.dataset.quoteNo ? `quote-${btn.dataset.quoteNo}` : null,
      }]));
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
          <button type="button" class="ar-speak-btn" data-glos-ar="${escHtml(g.termAr)}" data-glos-idx="${DATA.glossary.indexOf(g)}">${svgIcon('i-volume', 'ic ic-sm')} Sebut</button>
        </div>
        <div class="glossary-term-ar" dir="rtl" lang="ar">${escHtml(state.showTashkil ? g.termAr : stripTashkil(g.termAr))}</div>
        <div class="glossary-translit">${escHtml(g.translit)} · ${escHtml(g.standard)}</div>
        <p style="margin:0.45rem 0 0;font-size:0.92rem;">${formatMalayText(g.context)}</p>
      </div>
    `).join('') || '<p>Tiada istilah glosari sepadan.</p>';

    $('#glossaryGrid').querySelectorAll('[data-glos-ar]').forEach(btn => {
      btn.addEventListener('click', () => speakArabicQueue([{
        text: btn.dataset.glosAr,
        blockId: null,
        audioKey: btn.dataset.glosIdx !== undefined ? `glos-${btn.dataset.glosIdx}` : null,
      }]));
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
        <div style="margin-top:0.75rem;">
          <a href="./Gagasan_Ummah_Fadhilah_Kuasa_Nasional_dan_PBI.pdf" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:8px;padding:8px 14px;border-radius:10px;background:var(--primary);color:#ffffff;font-weight:700;font-size:0.86rem;text-decoration:none;">📕 Buka Dokumen Am: Gagasan Ummah Fadhilah, KN &amp; PBI (.pdf · 425 KB)</a>
        </div>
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

  /* ================== QUIZ ENGINE (5 JENIS SOALAN, SKOR & SKEMA BERKUNCI) ================== */
  const QUIZ_GROUPS = [
    { id: 'r1', short: 'Risalah I · al-Jihad', label: 'Risalah I: Risālah al-Jihād (Imam Hasan al-Banna)' },
    { id: 'r2_1', short: 'Risalah II · Bhg. 1', label: 'Risalah II (Bhg. 1): Kebangkitan, Identiti & Tarbiah Mujahid' },
    { id: 'r2_2', short: 'Risalah II · Bhg. 2', label: 'Risalah II (Bhg. 2): Kesedaran, Kepimpinan Kolektif & Siyasah' },
    { id: 'r2_3', short: 'Risalah II · Bhg. 3', label: 'Risalah II (Bhg. 3): Fiqh Wasatiah, Keteguhan Jiwa & Kepercayaan Umat' },
  ];

  const formatRichSnippet = formatMalayText;

  function chapterIdToQuizGroup(chId) {
    if (chId === 'ch_r1') return 'r1';
    if (chId === 'ch_r2_1') return 'r2_1';
    if (chId === 'ch_r2_2') return 'r2_2';
    if (chId === 'ch_r2_3') return 'r2_3';
    return 'r1';
  }

  function persistQuizAnswers() {
    try { localStorage.setItem(STORAGE_KEYS.quizAnswers, JSON.stringify(state.quizAnswers)); } catch (e) {}
  }

  function isQuizItemAnswered(item, val) {
    if (!item) return false;
    if (item.type === 'match') {
      return val && Array.isArray(val.slots) && val.slots.length === (item.pairs || []).length && val.slots.every(s => typeof s === 'string' && s.length > 0);
    }
    if (item.type === 'tf') {
      return val && Array.isArray(val.choices) && val.choices.length === (item.statements || []).length && val.choices.every(c => typeof c === 'boolean');
    }
    if (item.type === 'multi') {
      return val && Array.isArray(val.selected) && val.selected.length > 0;
    }
    if (item.type === 'fill') {
      return val && Array.isArray(val.choices) && val.choices.length === (item.blanks || []).length && val.choices.every(c => typeof c === 'number' && c >= 0);
    }
    return typeof val === 'number';
  }

  function isQuizItemCorrect(item, val) {
    if (!isQuizItemAnswered(item, val)) return false;
    if (item.type === 'match') {
      const pairs = Array.isArray(item.pairs) ? item.pairs : [];
      return pairs.length > 0 && pairs.every((p, idx) => val.slots[idx] === p.match);
    }
    if (item.type === 'tf') {
      const stmts = Array.isArray(item.statements) ? item.statements : [];
      return stmts.length > 0 && stmts.every((s, idx) => val.choices[idx] === s.answer);
    }
    if (item.type === 'multi') {
      const ans = Array.isArray(item.answers) ? [...item.answers].sort((a, b) => a - b) : [];
      const sel = Array.isArray(val.selected) ? [...val.selected].sort((a, b) => a - b) : [];
      return ans.length > 0 && sel.length === ans.length && ans.every((v, idx) => sel[idx] === v);
    }
    if (item.type === 'fill') {
      const blanks = Array.isArray(item.blanks) ? item.blanks : [];
      return blanks.length > 0 && blanks.every((b, idx) => val.choices[idx] === b.answer);
    }
    const targetAns = typeof item.answer === 'number' ? item.answer : item.ans;
    return val === targetAns;
  }

  function getIndexedQuizItems(groupId = 'all') {
    const out = [];
    (DATA.quiz || []).forEach((q, qi) => {
      if (groupId !== 'all' && q.chapterGroup !== groupId) return;
      out.push({ ...q, qi });
    });
    return out;
  }

  function computeQuizStats(items) {
    const total = items.length;
    let answered = 0;
    let correct = 0;
    items.forEach(item => {
      const val = state.quizAnswers[item.qi];
      if (isQuizItemAnswered(item, val)) {
        answered++;
        if (isQuizItemCorrect(item, val)) correct++;
      }
    });
    const pct = total ? Math.round((correct / total) * 100) : 0;
    const progressPct = total ? Math.round((answered / total) * 100) : 0;
    return { total, answered, correct, pct, progressPct, grade: computeQuizGrade(pct, answered) };
  }

  function computeQuizGrade(pct, answered) {
    if (!answered) return { label: 'Belum Dimulakan', cls: 'grade-muted' };
    if (pct >= 90) return { label: 'Mumtaz (Cemerlang)', cls: 'grade-emerald' };
    if (pct >= 75) return { label: 'Jayyid Jiddan (Sangat Baik)', cls: 'grade-gold' };
    if (pct >= 60) return { label: 'Jayyid (Baik)', cls: 'grade-blue' };
    return { label: 'Perlu Ulang Kaji', cls: 'grade-rose' };
  }

  function getQuizTypeLabel(item) {
    if (item.type === 'match') return { text: 'Padanan A ↔ B', cls: 'is-match' };
    if (item.type === 'tf') return { text: 'Betul / Salah', cls: 'is-tf' };
    if (item.type === 'multi') return { text: 'MCQ · Multi Jawapan', cls: 'is-multi' };
    if (item.type === 'fill') return { text: 'Isi Tempat Kosong', cls: 'is-fill' };
    return { text: 'MCQ · Jawapan Tunggal', cls: '' };
  }

  function getMatchBankChoices(item) {
    const pairs = Array.isArray(item.pairs) ? item.pairs : [];
    const list = pairs.map(p => p.match);
    if (list.length <= 1) return list;
    let seed = (item.qi + 1) * 2654435761;
    const shuffled = [...list];
    for (let i = shuffled.length - 1; i > 0; i--) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const j = seed % (i + 1);
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    if (shuffled.every((v, idx) => v === list[idx])) {
      shuffled.push(shuffled.shift());
    }
    return shuffled;
  }

  function getMatchDraft(item) {
    const pairs = Array.isArray(item.pairs) ? item.pairs : [];
    const saved = state.quizAnswers[item.qi];
    if (isQuizItemAnswered(item, saved)) {
      return { slots: [...saved.slots], selectedChoice: null, locked: true };
    }
    if (!state.quizMatchDraft[item.qi] || !Array.isArray(state.quizMatchDraft[item.qi].slots)) {
      state.quizMatchDraft[item.qi] = { slots: new Array(pairs.length).fill(null), selectedChoice: null };
    }
    return {
      slots: state.quizMatchDraft[item.qi].slots,
      selectedChoice: state.quizMatchDraft[item.qi].selectedChoice || null,
      locked: false,
    };
  }

  function getTfDraft(item) {
    const stmts = Array.isArray(item.statements) ? item.statements : [];
    const saved = state.quizAnswers[item.qi];
    if (isQuizItemAnswered(item, saved)) {
      return { choices: [...saved.choices], locked: true };
    }
    if (!state.quizTfDraft[item.qi] || !Array.isArray(state.quizTfDraft[item.qi].choices)) {
      state.quizTfDraft[item.qi] = { choices: new Array(stmts.length).fill(null) };
    }
    return { choices: state.quizTfDraft[item.qi].choices, locked: false };
  }

  function getMultiDraft(item) {
    const saved = state.quizAnswers[item.qi];
    if (isQuizItemAnswered(item, saved)) {
      return { selected: [...saved.selected], locked: true };
    }
    if (!state.quizMultiDraft[item.qi] || !Array.isArray(state.quizMultiDraft[item.qi].selected)) {
      state.quizMultiDraft[item.qi] = { selected: [] };
    }
    return { selected: state.quizMultiDraft[item.qi].selected, locked: false };
  }

  function getFillDraft(item) {
    const blanks = Array.isArray(item.blanks) ? item.blanks : [];
    const saved = state.quizAnswers[item.qi];
    if (isQuizItemAnswered(item, saved)) {
      return { choices: [...saved.choices], locked: true };
    }
    if (!state.quizFillDraft[item.qi] || !Array.isArray(state.quizFillDraft[item.qi].choices)) {
      state.quizFillDraft[item.qi] = { choices: new Array(blanks.length).fill(null) };
    }
    return { choices: state.quizFillDraft[item.qi].choices, locked: false };
  }

  function renderMatchQuizCardBody(item, revealSchema) {
    const pairs = Array.isArray(item.pairs) ? item.pairs : [];
    const draft = getMatchDraft(item);
    const answered = draft.locked;
    const currentSlots = draft.slots;
    const selectedChoice = draft.selectedChoice;
    const placedSet = new Set(currentSlots.filter(Boolean));
    const bankChoices = getMatchBankChoices(item).filter(ch => !placedSet.has(ch));
    const filledCount = currentSlots.filter(Boolean).length;

    const bankHtml = answered
      ? '<div class="quiz-bank-done">Padanan telah disemak dan dinilai.</div>'
      : (bankChoices.length
          ? `<div class="quiz-chip-list">
              ${bankChoices.map(ch => {
                const isSel = selectedChoice === ch;
                return `
                  <button type="button"
                    class="quiz-chip ${isSel ? 'is-selected' : ''}"
                    draggable="true"
                    data-match-chip="true"
                    data-qi="${item.qi}"
                    data-choice="${escHtml(ch)}"
                    aria-pressed="${isSel ? 'true' : 'false'}">
                    <span>⋮⋮</span>
                    <span>${formatRichSnippet(ch)}</span>
                  </button>
                `;
              }).join('')}
            </div>`
          : '<div class="quiz-bank-done">Semua jawapan Kotak A telah ditempatkan ke Kotak B. Klik mana-mana jawapan untuk memulangkannya atau tekan <strong>Semak Padanan</strong>.</div>');

    const rowsHtml = pairs.map((pair, pi) => {
      const placed = currentSlots[pi] || null;
      const isRowOk = answered && placed === pair.match;
      const isRowErr = answered && placed !== pair.match;
      const rowCls = isRowOk ? 'is-row-ok' : (isRowErr ? 'is-row-err' : '');
      const slotInner = placed
        ? `<button type="button"
             class="quiz-placed-chip ${isRowOk ? 'is-ok' : (isRowErr ? 'is-err' : '')}"
             ${answered ? 'disabled' : 'draggable="true" title="Klik untuk pulangkan ke Kotak A"'}
             data-match-placed="true"
             data-qi="${item.qi}"
             data-slot="${pi}"
             data-choice="${escHtml(placed)}">
             <span>${formatRichSnippet(placed)}</span>
             ${!answered ? '<span aria-hidden="true">✕</span>' : ''}
           </button>`
        : `<button type="button"
             class="quiz-slot-empty-btn ${selectedChoice ? 'is-awaiting' : ''}"
             ${answered ? 'disabled' : ''}
             data-match-slot-btn="true"
             data-qi="${item.qi}"
             data-slot="${pi}">
             ${selectedChoice ? 'Klik untuk letak jawapan terpilih di sini' : 'Klik pilihan Kotak A dahulu atau seret ke sini'}
           </button>`;

      const rowFix = (isRowErr || (!answered && revealSchema))
        ? `<div class="quiz-match-fix"><strong>Jawapan tepat:</strong> ${formatRichSnippet(pair.match)}</div>`
        : (isRowOk ? '<div class="quiz-match-ok-tag">✓ Padanan Tepat</div>' : '');

      return `
        <div class="quiz-match-row ${rowCls}">
          <div class="quiz-match-prompt">
            <span class="quiz-match-num">${pi + 1}.</span>
            <span>${formatRichSnippet(pair.prompt)}</span>
          </div>
          <div class="quiz-match-slot" data-match-dropzone="true" data-qi="${item.qi}" data-slot="${pi}">
            ${slotInner}
          </div>
          ${rowFix}
        </div>
      `;
    }).join('');

    const actionHtml = !answered
      ? `<div class="quiz-match-actions">
          <button type="button" class="ctrl-btn primary" data-match-submit="${item.qi}" ${filledCount < pairs.length ? 'disabled' : ''}>
            Semak Padanan (${filledCount}/${pairs.length})
          </button>
          <button type="button" class="ctrl-btn" data-match-clear="${item.qi}" ${filledCount === 0 && !selectedChoice ? 'disabled' : ''}>
            Kosongkan
          </button>
        </div>`
      : '';

    const schemaPreview = (!answered && revealSchema)
      ? `<div class="quiz-explain schema-preview">
          <strong>Skema Jawapan Padanan:</strong>
          <ol class="quiz-match-schema-list">
            ${pairs.map(p => `<li><strong>${formatRichSnippet(p.prompt)}</strong> → ${formatRichSnippet(p.match)}</li>`).join('')}
          </ol>
          <div style="margin-top:0.4rem;">${formatRichSnippet(item.explain || '')}</div>
        </div>`
      : '';

    return `
      <div class="quiz-match-board" data-match-qi="${item.qi}">
        <p class="quiz-match-hint">Klik jawapan di <strong>Kotak A</strong> kemudian klik petak padanan di <strong>Kotak B</strong> (atau seret terus ke petak).</p>
        <div class="quiz-match-columns">
          <div class="quiz-match-col quiz-match-bank" data-match-bank="${item.qi}">
            <div class="quiz-match-col-head">Kotak A · Pilihan (${bankChoices.length} tinggal)</div>
            ${bankHtml}
          </div>
          <div class="quiz-match-col quiz-match-targets">
            <div class="quiz-match-col-head">Kotak B · Pernyataan (${filledCount}/${pairs.length} diisi)</div>
            <div class="quiz-match-rows">${rowsHtml}</div>
          </div>
        </div>
        ${actionHtml}
        ${schemaPreview}
      </div>
    `;
  }

  function renderTfQuizCardBody(item, revealSchema) {
    const stmts = Array.isArray(item.statements) ? item.statements : [];
    const draft = getTfDraft(item);
    const answered = draft.locked;
    const currentChoices = draft.choices;
    const filledCount = currentChoices.filter(c => typeof c === 'boolean').length;

    const rowsHtml = stmts.map((st, ri) => {
      const picked = currentChoices[ri];
      const targetAns = Boolean(st.answer);
      const isRowOk = answered && picked === targetAns;
      const isRowErr = answered && picked !== targetAns;
      const rowCls = isRowOk ? 'is-row-ok' : (isRowErr ? 'is-row-err' : '');

      const mkBtn = (val, label, icon) => {
        const isPicked = picked === val;
        let stateCls = '';
        if (answered) {
          if (val === targetAns) stateCls = 'is-correct';
          else if (isPicked) stateCls = 'is-wrong';
        } else if (isPicked) {
          stateCls = 'is-picked';
        }
        return `
          <button type="button"
            class="quiz-tf-btn ${val ? 'is-true-opt' : 'is-false-opt'} ${stateCls}"
            data-tf-pick="true"
            data-qi="${item.qi}"
            data-row="${ri}"
            data-val="${val ? 'true' : 'false'}"
            aria-pressed="${isPicked ? 'true' : 'false'}"
            ${answered ? 'disabled' : ''}>
            <span aria-hidden="true">${icon}</span>
            <span>${label}</span>
          </button>
        `;
      };

      const verdictHtml = (isRowErr || (!answered && revealSchema))
        ? `<div class="quiz-match-fix"><strong>Jawapan tepat:</strong> ${targetAns ? 'BETUL' : 'SALAH'}</div>`
        : (isRowOk ? `<div class="quiz-match-ok-tag">✓ Tepat (${targetAns ? 'Betul' : 'Salah'})</div>` : '');

      return `
        <div class="quiz-tf-row ${rowCls}">
          <div class="quiz-tf-statement">
            <span class="quiz-match-num">${ri + 1}.</span>
            <span>${formatRichSnippet(st.text)}</span>
          </div>
          <div class="quiz-tf-controls">
            <div class="quiz-tf-btns" role="group" aria-label="Pilihan Betul atau Salah pernyataan ${ri + 1}">
              ${mkBtn(true, 'BETUL', '✓')}
              ${mkBtn(false, 'SALAH', '✗')}
            </div>
            ${verdictHtml}
          </div>
        </div>
      `;
    }).join('');

    const actionHtml = !answered
      ? `<div class="quiz-match-actions">
          <button type="button" class="ctrl-btn primary" data-tf-submit="${item.qi}" ${filledCount < stmts.length ? 'disabled' : ''}>
            Semak Jawapan (${filledCount}/${stmts.length})
          </button>
          <button type="button" class="ctrl-btn" data-tf-clear="${item.qi}" ${filledCount === 0 ? 'disabled' : ''}>
            Kosongkan
          </button>
        </div>`
      : '';

    const schemaPreview = (!answered && revealSchema)
      ? `<div class="quiz-explain schema-preview">
          <strong>Skema Betul / Salah:</strong>
          <ol class="quiz-match-schema-list">
            ${stmts.map(s => `<li><strong>${s.answer ? 'BETUL' : 'SALAH'}</strong> — ${formatRichSnippet(s.text)}</li>`).join('')}
          </ol>
          <div style="margin-top:0.4rem;">${formatRichSnippet(item.explain || '')}</div>
        </div>`
      : '';

    return `
      <div class="quiz-tf-board" data-tf-qi="${item.qi}">
        <p class="quiz-match-hint">Pilih <strong>BETUL</strong> atau <strong>SALAH</strong> bagi setiap pernyataan berikut, kemudian tekan <strong>Semak Jawapan</strong>.</p>
        <div class="quiz-tf-list">${rowsHtml}</div>
        ${actionHtml}
        ${schemaPreview}
      </div>
    `;
  }

  function renderMultiQuizCardBody(item, revealSchema) {
    const opts = Array.isArray(item.options) ? item.options : [];
    const ansSet = new Set(Array.isArray(item.answers) ? item.answers : []);
    const draft = getMultiDraft(item);
    const answered = draft.locked;
    const pickedSet = new Set(draft.selected);

    const optsHtml = opts.map((opt, oi) => {
      const isPicked = pickedSet.has(oi);
      const isTarget = ansSet.has(oi);
      let cls = '';
      if (answered) {
        if (isTarget && isPicked) cls = 'is-correct';
        else if (isTarget && !isPicked) cls = 'is-missed';
        else if (!isTarget && isPicked) cls = 'is-wrong';
      } else if (isPicked) {
        cls = 'is-picked-multi';
      }
      const iconChar = isPicked ? '☑' : '☐';
      return `
        <button type="button" class="quiz-opt-btn is-multi-opt ${cls}" data-multi-opt="true" data-qi="${item.qi}" data-oi="${oi}" aria-pressed="${isPicked ? 'true' : 'false'}" ${answered ? 'disabled' : ''}>
          <span class="quiz-multi-check" aria-hidden="true">${iconChar}</span>
          <span class="quiz-letter">${String.fromCharCode(65 + oi)}.</span>
          <span>${formatRichSnippet(opt)}</span>
        </button>
      `;
    }).join('');

    const actionHtml = !answered
      ? `<div class="quiz-match-actions">
          <button type="button" class="ctrl-btn primary" data-multi-submit="${item.qi}" ${pickedSet.size === 0 ? 'disabled' : ''}>
            Semak Pilihan (${pickedSet.size} dipilih)
          </button>
          <button type="button" class="ctrl-btn" data-multi-clear="${item.qi}" ${pickedSet.size === 0 ? 'disabled' : ''}>
            Kosongkan
          </button>
        </div>`
      : '';

    const ansLetters = [...ansSet].sort((a, b) => a - b).map(i => String.fromCharCode(65 + i)).join(', ');
    const schemaPreview = (!answered && revealSchema)
      ? `<div class="quiz-explain schema-preview"><strong>Skema Jawapan (${ansLetters}):</strong> ${formatRichSnippet(item.explain || '')}</div>`
      : '';

    return `
      <div class="quiz-multi-board">
        <p class="quiz-multi-hint">Tanda <strong>semua</strong> pilihan jawapan yang betul (lebih daripada satu), kemudian tekan <strong>Semak Pilihan</strong>.</p>
        <div class="quiz-options">${optsHtml}</div>
        ${actionHtml}
        ${schemaPreview}
      </div>
    `;
  }

  function renderFillQuizCardBody(item, revealSchema) {
    const blanks = Array.isArray(item.blanks) ? item.blanks : [];
    const draft = getFillDraft(item);
    const answered = draft.locked;
    const choices = draft.choices;
    const filledCount = choices.filter(c => typeof c === 'number' && c >= 0).length;

    let passageHtml = escHtml(item.template || '');
    passageHtml = passageHtml.replace(/\{\{(\d+)\}\}/g, (_, numStr) => {
      const bi = parseInt(numStr, 10);
      const b = blanks[bi];
      if (!b) return '_____';
      const picked = choices[bi];
      const hasPicked = typeof picked === 'number' && picked >= 0;
      const isOk = answered && picked === b.answer;
      const isErr = answered && picked !== b.answer;
      const cls = answered ? (isOk ? 'is-correct' : 'is-wrong') : (hasPicked ? 'is-filled' : '');
      const optTags = (b.options || []).map((optText, oi) =>
        `<option value="${oi}" ${picked === oi ? 'selected' : ''}>${escHtml(optText)}</option>`
      ).join('');
      const fixHint = (isErr || (!answered && revealSchema))
        ? `<span class="quiz-fill-fix">✓ <strong>${escHtml((b.options || [])[b.answer] || '')}</strong></span>`
        : '';
      return `<span class="quiz-fill-slot-wrap">
        <select class="quiz-fill-select ${cls}" data-fill-select="true" data-qi="${item.qi}" data-blank="${bi}" aria-label="Tempat kosong ${bi + 1}" ${answered ? 'disabled' : ''}>
          <option value="-1" ${!hasPicked ? 'selected' : ''}>— pilih jawapan —</option>
          ${optTags}
        </select>${fixHint}
      </span>`;
    });

    const actionHtml = !answered
      ? `<div class="quiz-match-actions">
          <button type="button" class="ctrl-btn primary" data-fill-submit="${item.qi}" ${filledCount < blanks.length ? 'disabled' : ''}>
            Semak Isian (${filledCount}/${blanks.length})
          </button>
          <button type="button" class="ctrl-btn" data-fill-clear="${item.qi}" ${filledCount === 0 ? 'disabled' : ''}>
            Kosongkan
          </button>
        </div>`
      : '';

    const schemaPreview = (!answered && revealSchema)
      ? `<div class="quiz-explain schema-preview"><strong>Skema Isi Tempat Kosong:</strong> ${blanks.map((b, bi) => `(${bi + 1}) <strong>${escHtml((b.options || [])[b.answer] || '')}</strong>`).join(' · ')} — ${formatRichSnippet(item.explain || '')}</div>`
      : '';

    return `
      <div class="quiz-fill-board" data-fill-qi="${item.qi}">
        <p class="quiz-multi-hint">Pilih jawapan paling tepat pada setiap petak kosong dalam pernyataan berikut, kemudian tekan <strong>Semak Isian</strong>.</p>
        <div class="quiz-fill-passage">${passageHtml}</div>
        ${actionHtml}
        ${schemaPreview}
      </div>
    `;
  }

  function renderQuizCardHtml(item, displayNo, revealSchema) {
    const val = state.quizAnswers[item.qi];
    const answered = isQuizItemAnswered(item, val);
    const typeMeta = getQuizTypeLabel(item);
    const badgeHtml = `<span class="quiz-type-badge ${typeMeta.cls}">${typeMeta.text}</span>`;

    let bodyHtml = '';
    if (item.type === 'match') bodyHtml = renderMatchQuizCardBody(item, revealSchema);
    else if (item.type === 'tf') bodyHtml = renderTfQuizCardBody(item, revealSchema);
    else if (item.type === 'multi') bodyHtml = renderMultiQuizCardBody(item, revealSchema);
    else if (item.type === 'fill') bodyHtml = renderFillQuizCardBody(item, revealSchema);
    else {
      const opts = item.options || item.opts || [];
      const targetAns = typeof item.answer === 'number' ? item.answer : item.ans;
      bodyHtml = `
        <div class="quiz-options">
          ${opts.map((opt, oi) => {
            let cls = 'quiz-opt-btn';
            if (answered) {
              if (oi === targetAns) cls += ' is-correct';
              else if (oi === val) cls += ' is-wrong';
            }
            return `
              <button type="button" class="${cls}" data-qi="${item.qi}" data-oi="${oi}" ${answered ? 'disabled' : ''}>
                <span class="quiz-letter">${String.fromCharCode(65 + oi)}.</span>
                <span>${formatRichSnippet(opt)}</span>
              </button>
            `;
          }).join('')}
        </div>
        ${!answered && revealSchema
          ? `<div class="quiz-explain schema-preview"><strong>Skema Jawapan (${String.fromCharCode(65 + targetAns)}):</strong> ${formatRichSnippet(item.explain || item.exp || '')}</div>`
          : ''}
      `;
    }

    return `
      <article class="quiz-card">
        <div class="quiz-card-meta">
          <div class="risalah-pill" style="margin:0;">Soalan ${displayNo} · Ruj. ${escHtml(item.subRef || '')}</div>
          ${badgeHtml}
        </div>
        <h3 class="quiz-q-text">${formatRichSnippet(item.q)}</h3>
        ${bodyHtml}
        ${answered ? `<div class="quiz-explain"><strong>Penjelasan Skema:</strong> ${formatRichSnippet(item.explain || item.exp || '')}</div>` : ''}
      </article>
    `;
  }

  function renderQuizSchemaSheetHtml(items, stats, titleLabel) {
    return `
      <div class="quiz-schema-sheet" role="region" aria-label="Skema Jawapan Lengkap">
        <div class="quiz-schema-sheet-head">
          <h4>Skema Jawapan Rasmi — ${escHtml(titleLabel)}</h4>
          <span class="quiz-score-pill">${stats.correct} / ${stats.total} Betul (${stats.pct}% · ${escHtml(stats.grade.label)})</span>
        </div>
        <div class="quiz-schema-grid">
          ${items.map((item, idx) => {
            const val = state.quizAnswers[item.qi];
            const ok = isQuizItemCorrect(item, val);
            if (item.type === 'match') {
              const pairs = Array.isArray(item.pairs) ? item.pairs : [];
              const summary = pairs.map((p, pi) => `${pi + 1}) ${p.prompt} → ${p.match}`).join(' | ');
              return `
                <div class="quiz-schema-row ${ok ? 'is-ok' : 'is-err'}">
                  <div class="qsr-top">
                    <span>S${idx + 1} · Ruj. ${escHtml(item.subRef || '')}</span>
                    <span>${ok ? '✓ Tepat' : '✗ Kurang Tepat'} · Padanan</span>
                  </div>
                  <div class="qsr-ans">${escHtml(summary)}</div>
                  <div class="qsr-exp">${formatRichSnippet(item.explain || '')}</div>
                </div>
              `;
            }
            if (item.type === 'tf') {
              const stmts = Array.isArray(item.statements) ? item.statements : [];
              const summary = stmts.map((s, si) => `${si + 1}) ${s.answer ? 'BETUL' : 'SALAH'}`).join(' · ');
              return `
                <div class="quiz-schema-row ${ok ? 'is-ok' : 'is-err'}">
                  <div class="qsr-top">
                    <span>S${idx + 1} · Ruj. ${escHtml(item.subRef || '')}</span>
                    <span>${ok ? '✓ Tepat' : '✗ Kurang Tepat'} · Betul/Salah</span>
                  </div>
                  <div class="qsr-ans">${escHtml(summary)}</div>
                  <div class="qsr-exp">${formatRichSnippet(item.explain || '')}</div>
                </div>
              `;
            }
            if (item.type === 'multi') {
              const opts = Array.isArray(item.options) ? item.options : [];
              const ansList = Array.isArray(item.answers) ? [...item.answers].sort((a, b) => a - b) : [];
              const letters = ansList.map(i => `${String.fromCharCode(65 + i)}) ${opts[i] || ''}`).join(' ; ');
              return `
                <div class="quiz-schema-row ${ok ? 'is-ok' : 'is-err'}">
                  <div class="qsr-top">
                    <span>S${idx + 1} · Ruj. ${escHtml(item.subRef || '')}</span>
                    <span>${ok ? '✓ Tepat' : '✗ Kurang Tepat'} · Multi</span>
                  </div>
                  <div class="qsr-ans">${escHtml(letters)}</div>
                  <div class="qsr-exp">${formatRichSnippet(item.explain || '')}</div>
                </div>
              `;
            }
            if (item.type === 'fill') {
              const blanks = Array.isArray(item.blanks) ? item.blanks : [];
              const ansText = blanks.map((b, bi) => `(${bi + 1}) ${(b.options || [])[b.answer] || ''}`).join(' ; ');
              return `
                <div class="quiz-schema-row ${ok ? 'is-ok' : 'is-err'}">
                  <div class="qsr-top">
                    <span>S${idx + 1} · Ruj. ${escHtml(item.subRef || '')}</span>
                    <span>${ok ? '✓ Tepat' : '✗ Kurang Tepat'} · Isian</span>
                  </div>
                  <div class="qsr-ans">${escHtml(ansText)}</div>
                  <div class="qsr-exp">${formatRichSnippet(item.explain || '')}</div>
                </div>
              `;
            }
            const opts = item.options || item.opts || [];
            const targetAns = typeof item.answer === 'number' ? item.answer : item.ans;
            return `
              <div class="quiz-schema-row ${ok ? 'is-ok' : 'is-err'}">
                <div class="qsr-top">
                  <span>S${idx + 1} · Ruj. ${escHtml(item.subRef || '')}</span>
                  <span>${ok ? '✓ Tepat' : '✗ Salah'} (${String.fromCharCode(65 + targetAns)})</span>
                </div>
                <div class="qsr-ans">${formatRichSnippet(opts[targetAns] || '')}</div>
                <div class="qsr-exp">${formatRichSnippet(item.explain || item.exp || '')}</div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  function openQuizLockPopup(items, stats, setTitle, scrollSelector) {
    const body = $('#quizLockModalBody');
    const modal = $('#quizLockModal');
    if (!body || !modal) return;
    const remaining = Math.max(0, stats.total - stats.answered);
    const firstUnanswered = items.find(it => !isQuizItemAnswered(it, state.quizAnswers[it.qi]));
    const firstUnIdx = firstUnanswered ? items.indexOf(firstUnanswered) + 1 : 1;

    body.innerHTML = `
      <div class="quiz-lock-box">
        <p class="quiz-lock-lead">Lengkapkan kesemua ${stats.total} soalan dalam <em>${escHtml(setTitle)}</em> terlebih dahulu untuk membuka Skema Jawapan.</p>
        <p class="quiz-lock-sub">
          Untuk menjaga mutu ulang kaji kendiri, Skema Jawapan dikunci sehingga setiap soalan dijawab.
          Anda kini telah menjawab <strong>${stats.answered} daripada ${stats.total}</strong> soalan — berbaki <strong>${remaining} soalan lagi</strong>.
        </p>
        <div class="quiz-lock-prog">
          Kemajuan Semasa: <strong>${stats.progressPct}%</strong> · Bermula daripada <strong>Soalan ${firstUnIdx}</strong>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:0.5rem;flex-wrap:wrap;">
          ${scrollSelector ? '<button type="button" class="ctrl-btn primary" id="jumpFirstUnansweredBtn">Teruskan Menjawab</button>' : ''}
          <button type="button" class="ctrl-btn" id="dismissQuizLockBtn">Faham &amp; Tutup</button>
        </div>
      </div>
    `;
    modal.querySelector('#dismissQuizLockBtn')?.addEventListener('click', () => closeDialog(modal));
    modal.querySelector('#jumpFirstUnansweredBtn')?.addEventListener('click', () => {
      closeDialog(modal);
      const targetEl = $(scrollSelector);
      if (targetEl) {
        const cardEl = targetEl.querySelectorAll('.quiz-card')[firstUnIdx - 1];
        scrollToElementTop(cardEl || targetEl, 'smooth');
      }
    });
    openDialog(modal);
  }

  function bindQuizInteractiveEvents(rootEl, rerenderFn) {
    if (!rootEl) return;
    const getQuizItem = (qi) => ((DATA.quiz || [])[qi] ? { ...(DATA.quiz || [])[qi], qi } : null);

    rootEl.querySelectorAll('.quiz-opt-btn:not(.is-multi-opt)').forEach(btn => {
      btn.addEventListener('click', () => {
        const qi = parseInt(btn.dataset.qi, 10);
        const oi = parseInt(btn.dataset.oi, 10);
        state.quizAnswers[qi] = oi;
        persistQuizAnswers();
        rerenderFn();
      });
    });

    rootEl.querySelectorAll('[data-multi-opt]').forEach(btn => {
      btn.addEventListener('click', () => {
        const qi = parseInt(btn.dataset.qi, 10);
        const oi = parseInt(btn.dataset.oi, 10);
        const item = getQuizItem(qi);
        if (!item || isQuizItemAnswered(item, state.quizAnswers[qi])) return;
        const draft = getMultiDraft(item);
        const idx = draft.selected.indexOf(oi);
        if (idx >= 0) draft.selected.splice(idx, 1);
        else draft.selected.push(oi);
        state.quizMultiDraft[qi] = { selected: draft.selected };
        rerenderFn();
      });
    });

    rootEl.querySelectorAll('[data-multi-submit]').forEach(btn => {
      btn.addEventListener('click', () => {
        const qi = parseInt(btn.dataset.multiSubmit, 10);
        const item = getQuizItem(qi);
        if (!item) return;
        const draft = getMultiDraft(item);
        if (!draft.selected.length) return;
        state.quizAnswers[qi] = { selected: [...draft.selected].sort((a, b) => a - b) };
        delete state.quizMultiDraft[qi];
        persistQuizAnswers();
        rerenderFn();
      });
    });

    rootEl.querySelectorAll('[data-multi-clear]').forEach(btn => {
      btn.addEventListener('click', () => {
        delete state.quizMultiDraft[parseInt(btn.dataset.multiClear, 10)];
        rerenderFn();
      });
    });

    rootEl.querySelectorAll('[data-fill-select]').forEach(sel => {
      sel.addEventListener('change', () => {
        const qi = parseInt(sel.dataset.qi, 10);
        const bi = parseInt(sel.dataset.blank, 10);
        const item = getQuizItem(qi);
        if (!item || isQuizItemAnswered(item, state.quizAnswers[qi])) return;
        const draft = getFillDraft(item);
        const valNum = parseInt(sel.value, 10);
        draft.choices[bi] = valNum >= 0 ? valNum : null;
        state.quizFillDraft[qi] = { choices: draft.choices };
        rerenderFn();
      });
    });

    rootEl.querySelectorAll('[data-fill-submit]').forEach(btn => {
      btn.addEventListener('click', () => {
        const qi = parseInt(btn.dataset.fillSubmit, 10);
        const item = getQuizItem(qi);
        if (!item) return;
        const draft = getFillDraft(item);
        if (draft.choices.some(c => typeof c !== 'number' || c < 0)) return;
        state.quizAnswers[qi] = { choices: [...draft.choices] };
        delete state.quizFillDraft[qi];
        persistQuizAnswers();
        rerenderFn();
      });
    });

    rootEl.querySelectorAll('[data-fill-clear]').forEach(btn => {
      btn.addEventListener('click', () => {
        delete state.quizFillDraft[parseInt(btn.dataset.fillClear, 10)];
        rerenderFn();
      });
    });

    const placeChoiceIntoSlot = (qi, slotIdx, choiceText, fromSlot = null) => {
      const item = getQuizItem(qi);
      if (!item || isQuizItemAnswered(item, state.quizAnswers[qi])) return;
      const draft = getMatchDraft(item);
      const slots = [...draft.slots];
      if (fromSlot !== null && fromSlot !== slotIdx) {
        const existingTarget = slots[slotIdx] || null;
        slots[slotIdx] = choiceText;
        slots[fromSlot] = existingTarget;
      } else {
        const prevIdx = slots.indexOf(choiceText);
        if (prevIdx >= 0) slots[prevIdx] = null;
        slots[slotIdx] = choiceText;
      }
      state.quizMatchDraft[qi] = { slots, selectedChoice: null };
      rerenderFn();
    };

    rootEl.querySelectorAll('[data-match-chip]').forEach(btn => {
      btn.addEventListener('click', () => {
        const qi = parseInt(btn.dataset.qi, 10);
        const item = getQuizItem(qi);
        if (!item || isQuizItemAnswered(item, state.quizAnswers[qi])) return;
        const draft = getMatchDraft(item);
        const ch = btn.dataset.choice;
        state.quizMatchDraft[qi] = {
          slots: draft.slots,
          selectedChoice: draft.selectedChoice === ch ? null : ch,
        };
        rerenderFn();
      });
      btn.addEventListener('dragstart', e => {
        const qi = parseInt(btn.dataset.qi, 10);
        const payload = JSON.stringify({ qi, choice: btn.dataset.choice, fromSlot: null });
        e.dataTransfer?.setData('text/plain', payload);
      });
    });

    rootEl.querySelectorAll('[data-match-slot-btn]').forEach(btn => {
      btn.addEventListener('click', () => {
        const qi = parseInt(btn.dataset.qi, 10);
        const slotIdx = parseInt(btn.dataset.slot, 10);
        const item = getQuizItem(qi);
        if (!item || isQuizItemAnswered(item, state.quizAnswers[qi])) return;
        const draft = getMatchDraft(item);
        if (draft.selectedChoice) {
          placeChoiceIntoSlot(qi, slotIdx, draft.selectedChoice, null);
        } else {
          const bankEl = rootEl.querySelector(`[data-match-bank="${qi}"]`);
          if (bankEl) {
            bankEl.classList.add('is-nudge');
            setTimeout(() => bankEl.classList.remove('is-nudge'), 650);
          }
        }
      });
    });

    rootEl.querySelectorAll('[data-match-placed]').forEach(btn => {
      btn.addEventListener('click', () => {
        const qi = parseInt(btn.dataset.qi, 10);
        const slotIdx = parseInt(btn.dataset.slot, 10);
        const item = getQuizItem(qi);
        if (!item || isQuizItemAnswered(item, state.quizAnswers[qi])) return;
        const draft = getMatchDraft(item);
        if (draft.selectedChoice) {
          placeChoiceIntoSlot(qi, slotIdx, draft.selectedChoice, null);
        } else {
          const slots = [...draft.slots];
          slots[slotIdx] = null;
          state.quizMatchDraft[qi] = { slots, selectedChoice: null };
          rerenderFn();
        }
      });
      btn.addEventListener('dragstart', e => {
        const qi = parseInt(btn.dataset.qi, 10);
        const slotIdx = parseInt(btn.dataset.slot, 10);
        const payload = JSON.stringify({ qi, choice: btn.dataset.choice, fromSlot: slotIdx });
        e.dataTransfer?.setData('text/plain', payload);
      });
    });

    rootEl.querySelectorAll('[data-match-dropzone]').forEach(zone => {
      zone.addEventListener('dragover', e => {
        e.preventDefault();
        zone.classList.add('is-drag-over');
      });
      zone.addEventListener('dragleave', () => zone.classList.remove('is-drag-over'));
      zone.addEventListener('drop', e => {
        e.preventDefault();
        zone.classList.remove('is-drag-over');
        try {
          const data = JSON.parse(e.dataTransfer?.getData('text/plain') || '{}');
          const qi = parseInt(zone.dataset.qi, 10);
          const slotIdx = parseInt(zone.dataset.slot, 10);
          if (data.qi === qi && typeof data.choice === 'string') {
            placeChoiceIntoSlot(qi, slotIdx, data.choice, typeof data.fromSlot === 'number' ? data.fromSlot : null);
          }
        } catch (err) {}
      });
    });

    rootEl.querySelectorAll('[data-match-submit]').forEach(btn => {
      btn.addEventListener('click', () => {
        const qi = parseInt(btn.dataset.matchSubmit, 10);
        const item = getQuizItem(qi);
        if (!item) return;
        const draft = getMatchDraft(item);
        if (draft.slots.some(s => !s)) return;
        state.quizAnswers[qi] = { slots: [...draft.slots] };
        delete state.quizMatchDraft[qi];
        persistQuizAnswers();
        rerenderFn();
      });
    });

    rootEl.querySelectorAll('[data-match-clear]').forEach(btn => {
      btn.addEventListener('click', () => {
        delete state.quizMatchDraft[parseInt(btn.dataset.matchClear, 10)];
        rerenderFn();
      });
    });

    rootEl.querySelectorAll('[data-tf-pick]').forEach(btn => {
      btn.addEventListener('click', () => {
        const qi = parseInt(btn.dataset.qi, 10);
        const rowIdx = parseInt(btn.dataset.row, 10);
        const valBool = btn.dataset.val === 'true';
        const item = getQuizItem(qi);
        if (!item || isQuizItemAnswered(item, state.quizAnswers[qi])) return;
        const draft = getTfDraft(item);
        draft.choices[rowIdx] = valBool;
        state.quizTfDraft[qi] = { choices: draft.choices };
        rerenderFn();
      });
    });

    rootEl.querySelectorAll('[data-tf-submit]').forEach(btn => {
      btn.addEventListener('click', () => {
        const qi = parseInt(btn.dataset.tfSubmit, 10);
        const item = getQuizItem(qi);
        if (!item) return;
        const draft = getTfDraft(item);
        if (draft.choices.some(c => typeof c !== 'boolean')) return;
        state.quizAnswers[qi] = { choices: [...draft.choices] };
        delete state.quizTfDraft[qi];
        persistQuizAnswers();
        rerenderFn();
      });
    });

    rootEl.querySelectorAll('[data-tf-clear]').forEach(btn => {
      btn.addEventListener('click', () => {
        delete state.quizTfDraft[parseInt(btn.dataset.tfClear, 10)];
        rerenderFn();
      });
    });
  }

  function renderChapterEndQuizSection(ch) {
    const groupId = chapterIdToQuizGroup(ch.id);
    const groupMeta = QUIZ_GROUPS.find(g => g.id === groupId);
    if (!groupMeta) return '';
    const items = getIndexedQuizItems(groupId);
    if (!items.length) return '';
    const stats = computeQuizStats(items);
    const isComplete = stats.total > 0 && stats.answered >= stats.total;
    if (!isComplete && state.readerQuizSchema) state.readerQuizSchema = false;

    const schemaSheet = isComplete && state.readerQuizSchema
      ? renderQuizSchemaSheetHtml(items, stats, groupMeta.label)
      : '';

    return `
      <section class="chapter-end-quiz-box" aria-label="Kuiz Kefahaman Akhir Bahagian">
        <div class="chapter-end-quiz-head">
          <div>
            <div class="risalah-pill" style="margin-bottom:0.25rem;">UJIAN PENGUKUHAN AKHIR BAHAGIAN · 5 JENIS SOALAN</div>
            <h3>${escHtml(groupMeta.label)}</h3>
            <p>Dijawab: <strong>${stats.answered} / ${stats.total}</strong> · Markah: <strong>${stats.correct} / ${stats.total} (${stats.pct}%)</strong> · Gred: <strong>${escHtml(stats.grade.label)}</strong></p>
          </div>
          <div class="quiz-score-box">
            <span class="quiz-score-pill">${stats.correct} / ${stats.total} (${stats.pct}%)</span>
            <button type="button" class="ctrl-btn ${isComplete ? (state.readerQuizSchema ? 'primary' : '') : 'is-locked'}" data-rquiz-schema="true" aria-disabled="${isComplete ? 'false' : 'true'}">${isComplete ? (state.readerQuizSchema ? 'Tutup Skema' : 'Skema Jawapan') : `${svgIcon('i-lock', 'ic ic-sm')} Skema (${stats.answered}/${stats.total})`}</button>
            <button type="button" class="ctrl-btn" data-rquiz-reset="${groupId}">Ulang Bahagian Ini</button>
            <button type="button" class="ctrl-btn primary" data-rquiz-open="${groupId}">Buka di Tab Kuiz</button>
          </div>
        </div>
        ${schemaSheet}
        <div class="quiz-container">
          ${items.map((item, idx) => renderQuizCardHtml(item, idx + 1, isComplete && state.readerQuizSchema)).join('')}
        </div>
      </section>
    `;
  }

  function bindReaderQuizEvents(container, ch) {
    const groupId = chapterIdToQuizGroup(ch.id);
    const groupMeta = QUIZ_GROUPS.find(g => g.id === groupId);
    if (!groupMeta) return;
    const items = getIndexedQuizItems(groupId);
    const stats = computeQuizStats(items);
    const isComplete = stats.total > 0 && stats.answered >= stats.total;

    container.querySelector('[data-rquiz-schema]')?.addEventListener('click', () => {
      if (!isComplete) {
        openQuizLockPopup(items, stats, groupMeta.label, '.chapter-end-quiz-box .quiz-container');
        return;
      }
      state.readerQuizSchema = !state.readerQuizSchema;
      renderReader();
      renderQuiz();
    });

    container.querySelector('[data-rquiz-reset]')?.addEventListener('click', () => {
      items.forEach(it => {
        delete state.quizAnswers[it.qi];
        delete state.quizMatchDraft[it.qi];
        delete state.quizTfDraft[it.qi];
        delete state.quizMultiDraft[it.qi];
        delete state.quizFillDraft[it.qi];
      });
      state.readerQuizSchema = false;
      persistQuizAnswers();
      renderReader();
      renderQuiz();
    });

    container.querySelector('[data-rquiz-open]')?.addEventListener('click', () => {
      state.quizGroup = groupId;
      state.quizShowQuestions = true;
      localStorage.setItem(STORAGE_KEYS.quizGroup, groupId);
      switchTab('quiz');
      renderQuiz();
      scrollToElementTop($('#tab-quiz'), 'smooth');
    });

    bindQuizInteractiveEvents(container.querySelector('.chapter-end-quiz-box'), () => {
      const keepY = window.scrollY;
      renderReader();
      renderQuiz();
      window.scrollTo({ top: keepY, behavior: 'instant' });
    });
  }

  function renderQuiz() {
    const allItems = getIndexedQuizItems('all');
    const allStats = computeQuizStats(allItems);
    const scorePill = $('#quizScoreText');
    if (scorePill) {
      scorePill.textContent = `Keseluruhan: ${allStats.correct} / ${allStats.total} (${allStats.pct}%)`;
    }

    const dash = $('#quizDashboard');
    if (dash) {
      dash.innerHTML = QUIZ_GROUPS.map(g => {
        const gItems = getIndexedQuizItems(g.id);
        const st = computeQuizStats(gItems);
        const isActive = state.quizShowQuestions && state.quizGroup === g.id;
        return `
          <button type="button" class="quiz-dash-card ${isActive ? 'active' : ''}" data-dash-group="${g.id}">
            <div class="qdc-top">
              <span class="qdc-tag">${escHtml(g.short)}</span>
              <span class="qdc-pct">${st.pct}%</span>
            </div>
            <div class="qdc-title">${escHtml(g.label)}</div>
            <div class="qdc-meta">
              <span>${st.correct} / ${st.total} betul</span>
              <span>Dijawab: ${st.answered}/${st.total}</span>
            </div>
            <div class="qdc-bar"><div class="qdc-bar-fill" style="width:${st.progressPct}%"></div></div>
          </button>
        `;
      }).join('') + `
        <button type="button" class="quiz-dash-card ${state.quizShowQuestions && state.quizGroup === 'all' ? 'active' : ''}" data-dash-group="all">
          <div class="qdc-top">
            <span class="qdc-tag">Semua Bahagian</span>
            <span class="qdc-pct">${allStats.pct}%</span>
          </div>
          <div class="qdc-title">Ujian Menyeluruh Dwirisalah (${allStats.total} Soalan · 5 Jenis)</div>
          <div class="qdc-meta">
            <span>${allStats.correct} / ${allStats.total} betul</span>
            <span>Dijawab: ${allStats.answered}/${allStats.total}</span>
          </div>
          <div class="qdc-bar"><div class="qdc-bar-fill" style="width:${allStats.progressPct}%"></div></div>
        </button>
      `;

      dash.querySelectorAll('[data-dash-group]').forEach(btn => {
        btn.addEventListener('click', () => {
          state.quizGroup = btn.dataset.dashGroup;
          state.quizShowQuestions = true;
          state.quizRevealSchema = false;
          localStorage.setItem(STORAGE_KEYS.quizGroup, state.quizGroup);
          renderQuiz();
        });
      });
    }

    const activeMetaObj = QUIZ_GROUPS.find(g => g.id === state.quizGroup) || {
      id: 'all',
      label: `Semua 4 Bahagian Dwirisalah (${allStats.total} Soalan · 5 Jenis)`,
    };
    const items = getIndexedQuizItems(state.quizGroup);
    const stats = computeQuizStats(items);
    const isComplete = stats.total > 0 && stats.answered >= stats.total;
    if (!isComplete && state.quizRevealSchema) state.quizRevealSchema = false;

    const schemaBtn = $('#quizSchemaToggleBtn');
    if (schemaBtn) {
      if (!state.quizShowQuestions) {
        schemaBtn.classList.add('is-locked');
        schemaBtn.setAttribute('aria-disabled', 'true');
        schemaBtn.setAttribute('aria-pressed', 'false');
        schemaBtn.innerHTML = `${svgIcon('i-lock', 'ic ic-sm')} Skema Jawapan`;
      } else if (!isComplete) {
        schemaBtn.classList.add('is-locked');
        schemaBtn.classList.remove('primary');
        schemaBtn.setAttribute('aria-disabled', 'true');
        schemaBtn.setAttribute('aria-pressed', 'false');
        schemaBtn.innerHTML = `${svgIcon('i-lock', 'ic ic-sm')} Skema Jawapan (${stats.answered}/${stats.total})`;
      } else {
        schemaBtn.classList.remove('is-locked');
        schemaBtn.classList.toggle('primary', state.quizRevealSchema);
        schemaBtn.setAttribute('aria-disabled', 'false');
        schemaBtn.setAttribute('aria-pressed', state.quizRevealSchema ? 'true' : 'false');
        schemaBtn.textContent = state.quizRevealSchema ? 'Tutup Skema Jawapan' : 'Buka Skema Jawapan';
      }
    }

    const activeMetaEl = $('#quizActiveMeta');
    if (activeMetaEl) {
      if (!state.quizShowQuestions) {
        activeMetaEl.innerHTML = '';
      } else {
        activeMetaEl.innerHTML = `
          <div class="quiz-active-summary">
            <div class="qas-left">
              <h3>${escHtml(activeMetaObj.label)}</h3>
              <p>Kemajuan: <strong>${stats.answered} / ${stats.total}</strong> soalan dijawab (${stats.progressPct}%) · Skor betul: <strong>${stats.correct} / ${stats.total}</strong></p>
            </div>
            <div class="qas-metrics">
              <div class="qas-pct-box">
                <strong>${stats.pct}%</strong>
                <span>${stats.correct}/${stats.total} betul</span>
              </div>
              <span class="qas-grade ${stats.grade.cls}">${escHtml(stats.grade.label)}</span>
              <button type="button" class="ctrl-btn" id="resetActiveQuizGroupBtn">Ulang Set Ini</button>
            </div>
          </div>
        `;
        activeMetaEl.querySelector('#resetActiveQuizGroupBtn')?.addEventListener('click', () => {
          items.forEach(it => {
            delete state.quizAnswers[it.qi];
            delete state.quizMatchDraft[it.qi];
            delete state.quizTfDraft[it.qi];
            delete state.quizMultiDraft[it.qi];
            delete state.quizFillDraft[it.qi];
          });
          state.quizRevealSchema = false;
          persistQuizAnswers();
          renderQuiz();
          if (state.viewScope === 'chapter' || state.stIdx === DATA.chapters[state.chIdx].subtopics.length - 1) renderReader();
        });
      }
    }

    const box = $('#quizContainer');
    if (!box) return;
    if (!state.quizShowQuestions) {
      box.innerHTML = '<p class="quiz-empty-hint">Pilih salah satu bahagian pada kad papan skor di atas untuk mula menjawab 5 jenis soalan kuiz (MCQ Tunggal, Multi Jawapan, Padanan A–B, Betul/Salah &amp; Isi Tempat Kosong).</p>';
      return;
    }

    const schemaSheet = isComplete && state.quizRevealSchema
      ? renderQuizSchemaSheetHtml(items, stats, activeMetaObj.label)
      : '';

    box.innerHTML = `
      ${schemaSheet}
      ${items.map((item, idx) => renderQuizCardHtml(item, idx + 1, isComplete && state.quizRevealSchema)).join('')}
    `;

    bindQuizInteractiveEvents(box, () => {
      const keepY = window.scrollY;
      renderQuiz();
      if (state.viewScope === 'chapter' || state.stIdx === DATA.chapters[state.chIdx].subtopics.length - 1) renderReader();
      window.scrollTo({ top: keepY, behavior: 'instant' });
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

  const R2_AUDIO_BASE = 'https://pub-b787df2470f24616a37ee7897414a45b.r2.dev/13-neraca-jihad';
  let r2AudioKeys = new Set();
  const ttsAudio = new Audio();
  ttsAudio.preload = 'auto';

  async function loadR2AudioManifest() {
    try {
      const resp = await fetch(`${R2_AUDIO_BASE}/manifest.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!resp.ok) return;
      const payload = await resp.json();
      if (payload && Array.isArray(payload.keys)) {
        r2AudioKeys = new Set(payload.keys);
        populateArabicVoices();
      }
    } catch (_) {}
  }

  function updateVoiceQualityHint(voice) {
    if (state.ttsActive || !$('#ttsStatusText')) return;
    if (r2AudioKeys.size > 0) {
      $('#ttsStatusText').textContent = `Audio R2 Neural aktif (${r2AudioKeys.size} segmen sedia)`;
      return;
    }
    const isOnline = voice && /online|natural/i.test(voice.name || '');
    $('#ttsStatusText').textContent = isOnline
      ? 'Suara Neural Studio aktif — kualiti Fusha paling jelas'
      : 'Suara sistem/pelayar aktif (disyorkan Chrome, Firefox atau Edge untuk suara Arab lancar)';
  }

  function populateArabicVoices() {
    if (!('speechSynthesis' in window)) {
      if (r2AudioKeys.size > 0 && $('#arVoiceSelect')) {
        $('#arVoiceSelect').innerHTML = '<option value="">Audio Awan R2 (Hamed ar-SA)</option>';
        updateVoiceQualityHint(null);
      } else {
        $('#arVoiceBar').classList.add('hidden');
      }
      return;
    }
    const voices = window.speechSynthesis.getVoices() || [];
    const arVoices = voices.filter(v => /^ar/i.test((v.lang || '').replace('_', '-')) || /arabic|arab|hamed|zariyah|shakir|naayf|tariq|maged|salma/i.test(v.name || ''));
    const sel = $('#arVoiceSelect');

    if (arVoices.length === 0) {
      sel.innerHTML = r2AudioKeys.size > 0
        ? '<option value="">Audio Awan R2 (Hamed ar-SA)</option>'
        : '<option value="">Suara Arab Lalai Pelayar (ar-SA)</option>';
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
      || voices.find(v => /^ar/i.test((v.lang || '').replace('_', '-')))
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
      if (p.length <= 155) {
        out.push(p);
      } else {
        const words = p.split(' ');
        let buf = '';
        for (const w of words) {
          if ((buf + ' ' + w).length > 150) {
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

  /* ================== MUSIC PLAYER: FETIH 1453 SOUNDTRACK + GEMA DAMAI SYNTH ================== */
  const MUSIC_TRACKS = {
    fetih: {
      type: 'audio',
      src: './audio/fetih-1453-soundtrack.mp3',
      title: 'Soundtrack: Fetih 1453 · Sultan Muhammad Al-Fateh',
      sub: 'Can Atilla (Penuh 4m 46s · Luar Talian) · Mengiringi telaah fiqh al-jihād & raḥmah',
    },
    damai: {
      type: 'synth',
      title: 'Alunan Music Box: Gema «Damai Yang Hilang» (Gubahan Asli)',
      sub: 'Nada D Minor → F Major (66 BPM) · Menenangkan jiwa tatkala menelaah fiqh al-jihād & raḥmah',
    },
    baqarah: {
      type: 'audio',
      src: './audio/surah-al-baqarah-25m.mp3',
      title: 'Bacaan Al-Qur’an: Surah al-Baqarah (25 Minit)',
      sub: 'Syeikh Mishary Rashid al-Afasy (00:00–25:00 · Luar Talian) · Penenang jiwa & tadabbur haraki',
    },
  };

  const musicBox = {
    ctx: null,
    audioEl: null,
    audioSrc: '',
    masterGain: null,
    duckGain: null,
    dryGain: null,
    wetGain: null,
    playing: false,
    timerId: null,
    nextBeatTime: 0,
    curStep: 0, // 8th-note steps (0..127 across 16 bars of 4/4)
    trackId: MUSIC_TRACKS[localStorage.getItem('neraca_music_track_v1')] ? localStorage.getItem('neraca_music_track_v1') : 'fetih',
    volume: parseFloat(localStorage.getItem('neraca_music_vol_v1') || '0.45'),
  };

  // 16-bar meditative chord & cantabile music-box pattern at 66 BPM (8th-note grid = 128 steps)
  // Key: D minor (contemplative longing) -> F major (hopeful rahmah) -> gentle D minor turnaround
  const DAMAI_BARS = [
    // Bahagian A: Kerinduan akan Damai (Dm9 -> BbMaj7 -> Gm7 -> Asus4/A7)
    { pad: 50, bass: [50, 57, 62, 65], mel: [77, null, 76, 74, 72, null, 69, null] }, // Bar 1: F5 E5 D5 C5 A4
    { pad: 46, bass: [46, 53, 58, 62], mel: [70, 72, 74, null, 72, 70, 69, null] }, // Bar 2: Bb4 C5 D5 C5 Bb4 A4
    { pad: 43, bass: [43, 50, 55, 58], mel: [67, null, 69, 70, 74, null, 72, 70] }, // Bar 3: G4 A4 Bb4 D5 C5 Bb4
    { pad: 45, bass: [45, 52, 57, 61], mel: [69, null, 67, 65, 64, null, null, null] }, // Bar 4: A4 G4 F4 E4
    { pad: 50, bass: [50, 57, 62, 65], mel: [74, null, 77, 79, 81, null, 77, null] }, // Bar 5: D5 F5 G5 A5 F5
    { pad: 48, bass: [48, 55, 60, 64], mel: [76, null, 77, 79, 76, null, 74, null] }, // Bar 6: E5 F5 G5 E5 D5
    { pad: 46, bass: [46, 53, 58, 62], mel: [70, null, 74, 76, 77, null, 74, 72] }, // Bar 7: Bb4 D5 E5 F5 D5 C5
    { pad: 45, bass: [45, 52, 57, 61], mel: [69, null, 73, null, 74, null, 76, null] }, // Bar 8: A4 C#5 D5 E5
    // Bahagian B: Rahmah & Ketenangan yang Kembali (FMaj7 -> C/E -> Dm7 -> Bb/C -> FMaj7 -> Gm7 -> C11 -> Dm9)
    { pad: 53, bass: [53, 60, 65, 69], mel: [77, null, 81, null, 79, 77, 76, null] }, // Bar 9: F5 A5 G5 F5 E5
    { pad: 52, bass: [52, 55, 60, 64], mel: [72, null, 76, 79, 77, null, 76, null] }, // Bar 10: C5 E5 G5 F5 E5
    { pad: 50, bass: [50, 57, 62, 65], mel: [74, null, 77, 76, 74, null, 72, null] }, // Bar 11: D5 F5 E5 D5 C5
    { pad: 46, bass: [46, 53, 58, 60], mel: [70, 72, 74, null, 72, null, 69, null] }, // Bar 12: Bb4 C5 D5 C5 A4
    { pad: 53, bass: [53, 60, 65, 69], mel: [77, null, 79, 81, 84, null, 81, null] }, // Bar 13: F5 G5 A5 C6 A5
    { pad: 43, bass: [43, 50, 55, 58], mel: [79, null, 77, 76, 74, null, 72, null] }, // Bar 14: G5 F5 E5 D5 C5
    { pad: 48, bass: [48, 55, 60, 65], mel: [70, null, 74, 72, 69, null, 67, null] }, // Bar 15: Bb4 D5 C5 A4 G4
    { pad: 50, bass: [50, 57, 62, 64], mel: [69, null, 72, null, 74, null, null, null] }, // Bar 16: A4 C5 D5 (rest)
  ];

  function midiToHz(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function createHallImpulse(ctx, seconds = 2.2) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const decay = Math.pow(1 - i / len, 2.7);
        data[i] = (Math.random() * 2 - 1) * decay * 0.45;
      }
    }
    return buf;
  }

  function ensureMusicGraph() {
    if (musicBox.ctx) return musicBox.ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    const ctx = new AudioCtx();

    const warmthFilter = ctx.createBiquadFilter();
    warmthFilter.type = 'lowpass';
    warmthFilter.frequency.value = 3400;
    warmthFilter.Q.value = 0.6;

    const dryGain = ctx.createGain();
    dryGain.gain.value = 0.72;
    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.34;

    const convolver = ctx.createConvolver();
    convolver.buffer = createHallImpulse(ctx, 2.3);

    const masterGain = ctx.createGain();
    masterGain.gain.value = musicBox.volume * 0.55;
    const duckGain = ctx.createGain();
    duckGain.gain.value = state.ttsActive ? 0.16 : 1.0;

    warmthFilter.connect(dryGain);
    warmthFilter.connect(convolver);
    convolver.connect(wetGain);
    dryGain.connect(masterGain);
    wetGain.connect(masterGain);
    masterGain.connect(duckGain);
    duckGain.connect(ctx.destination);

    musicBox.ctx = ctx;
    musicBox.warmthFilter = warmthFilter;
    musicBox.masterGain = masterGain;
    musicBox.duckGain = duckGain;
    musicBox.dryGain = dryGain;
    musicBox.wetGain = wetGain;
    return ctx;
  }

  function playMusicTine(midi, when, dur = 1.6, vel = 0.22, isBass = false) {
    const ctx = musicBox.ctx;
    if (!ctx || !musicBox.warmthFilter) return;
    const freq = midiToHz(midi);

    // Warm fundamental sine
    const osc1 = ctx.createOscillator();
    const g1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, when);
    g1.gain.setValueAtTime(0.0001, when);
    g1.gain.linearRampToValueAtTime(vel, when + 0.01);
    g1.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc1.connect(g1);
    g1.connect(musicBox.warmthFilter);
    osc1.start(when);
    osc1.stop(when + dur + 0.04);

    // Subtle celesta music-box octave harmonic
    if (!isBass) {
      const osc2 = ctx.createOscillator();
      const g2 = ctx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freq * 2, when);
      g2.gain.setValueAtTime(0.0001, when);
      g2.gain.linearRampToValueAtTime(vel * 0.15, when + 0.006);
      g2.gain.exponentialRampToValueAtTime(0.0001, when + Math.min(dur * 0.45, 0.55));
      osc2.connect(g2);
      g2.connect(musicBox.warmthFilter);
      osc2.start(when);
      osc2.stop(when + Math.min(dur * 0.45, 0.55) + 0.04);
    }
  }

  function playWarmPad(midi, when, dur = 3.6) {
    const ctx = musicBox.ctx;
    if (!ctx || !musicBox.warmthFilter) return;
    const freq = midiToHz(midi);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, when);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(0.042, when + 0.85);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(g);
    g.connect(musicBox.warmthFilter);
    osc.start(when);
    osc.stop(when + dur + 0.05);
  }

  function scheduleMusicSteps() {
    const ctx = musicBox.ctx;
    if (!ctx || !musicBox.playing) return;
    const eighthSec = 60 / 66 / 2; // ~0.4545s per 8th note at 66 BPM
    while (musicBox.nextBeatTime < ctx.currentTime + 0.4) {
      const barIdx = Math.floor(musicBox.curStep / 8) % DAMAI_BARS.length;
      const subStep = musicBox.curStep % 8;
      const bar = DAMAI_BARS[barIdx];
      const t = musicBox.nextBeatTime;

      if (subStep === 0) {
        playWarmPad(bar.pad, t, eighthSec * 8.2);
      }
      if (subStep % 2 === 0) {
        const bassNote = bar.bass[(subStep / 2) % bar.bass.length];
        if (bassNote) playMusicTine(bassNote, t, 1.8, 0.11, true);
      }
      const melNote = bar.mel[subStep];
      if (melNote) {
        playMusicTine(melNote, t, 1.95, 0.21, false);
      }

      musicBox.nextBeatTime += eighthSec;
      musicBox.curStep = (musicBox.curStep + 1) % (DAMAI_BARS.length * 8);
    }
  }

  function getEffectiveAudioVolume() {
    const base = Math.max(0, Math.min(1, musicBox.volume));
    return state.ttsActive ? base * 0.16 : base;
  }

  function setMusicDuck(ducked) {
    if (musicBox.audioEl) {
      musicBox.audioEl.volume = Math.max(0, Math.min(1, musicBox.volume * (ducked ? 0.16 : 1.0)));
    }
    if (!musicBox.ctx || !musicBox.duckGain) return;
    const now = musicBox.ctx.currentTime;
    musicBox.duckGain.gain.cancelScheduledValues(now);
    musicBox.duckGain.gain.setValueAtTime(musicBox.duckGain.gain.value, now);
    musicBox.duckGain.gain.linearRampToValueAtTime(ducked ? 0.16 : 1.0, now + (ducked ? 0.35 : 0.9));
  }

  function syncMusicUI() {
    const track = MUSIC_TRACKS[musicBox.trackId] || MUSIC_TRACKS.fetih;
    const btn = $('#musicBoxBtn');
    const ppBtn = $('#musicPlayPauseBtn');
    const strip = $('#musicBoxStrip');
    const titleEl = $('#musicTrackTitle');
    const subEl = $('#musicTrackSub');
    const selEl = $('#musicTrackSelect');
    if (titleEl) titleEl.textContent = track.title;
    if (subEl) subEl.textContent = track.sub;
    if (selEl && selEl.value !== musicBox.trackId) selEl.value = musicBox.trackId;
    if (btn) btn.classList.toggle('is-playing', musicBox.playing);
    if (ppBtn) {
      ppBtn.innerHTML = musicBox.playing
        ? `${svgIcon('i-pause')} Jeda`
        : `${svgIcon('i-music')} Mainkan`;
    }
    if (strip && musicBox.playing) strip.classList.remove('hidden');
  }

  function startMusicBox() {
    const track = MUSIC_TRACKS[musicBox.trackId] || MUSIC_TRACKS.fetih;
    if (musicBox.timerId) {
      clearInterval(musicBox.timerId);
      musicBox.timerId = null;
    }
    if (track.type === 'audio') {
      if (!musicBox.audioEl) {
        musicBox.audioEl = new Audio();
        musicBox.audioEl.loop = true;
        musicBox.audioEl.preload = 'none';
      }
      if (musicBox.audioSrc !== track.src) {
        musicBox.audioEl.pause();
        musicBox.audioEl.src = track.src;
        musicBox.audioSrc = track.src;
      }
      musicBox.audioEl.volume = getEffectiveAudioVolume();
      musicBox.playing = true;
      syncMusicUI();
      const targetSrc = track.src;
      const playPromise = musicBox.audioEl.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err) => {
          if (err && err.name === 'AbortError') return;
          if (musicBox.audioSrc !== targetSrc) return;
          musicBox.playing = false;
          syncMusicUI();
        });
      }
      return;
    }

    if (musicBox.audioEl) musicBox.audioEl.pause();
    const ctx = ensureMusicGraph();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume();
    musicBox.playing = true;
    musicBox.nextBeatTime = ctx.currentTime + 0.08;
    musicBox.timerId = setInterval(scheduleMusicSteps, 100);
    scheduleMusicSteps();
    syncMusicUI();
  }

  function pauseMusicBox(hideStrip = false) {
    musicBox.playing = false;
    if (musicBox.audioEl) {
      musicBox.audioEl.pause();
    }
    if (musicBox.timerId) {
      clearInterval(musicBox.timerId);
      musicBox.timerId = null;
    }
    if (hideStrip && $('#musicBoxStrip')) {
      $('#musicBoxStrip').classList.add('hidden');
    }
    syncMusicUI();
  }

  function stopR2Audio() {
    ttsAudio.onended = null;
    ttsAudio.onerror = null;
    try {
      ttsAudio.pause();
      if (ttsAudio.getAttribute('src')) {
        ttsAudio.removeAttribute('src');
        ttsAudio.load();
      }
    } catch (_) {}
  }

  function stopTTS() {
    state.ttsQueue = [];
    state.ttsActive = false;
    clearSpeakingHighlight();
    stopR2Audio();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    $('#ttsStopBtn')?.classList.add('hidden');
    setMusicDuck(false);
    updateVoiceQualityHint(getActiveVoice());
  }

  function speakNextInQueue() {
    clearSpeakingHighlight();
    if (!state.ttsQueue.length) {
      stopTTS();
      return;
    }
    const item = state.ttsQueue.shift();
    if (item.audioUrl) {
      if (item.blockId) {
        const el = document.getElementById(item.blockId);
        if (el) {
          el.classList.add('speaking-active');
          el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }
      if ($('#ttsStatusText')) {
        $('#ttsStatusText').textContent = `Sedang membaca R2 Neural (${state.ttsQueue.length + 1} segmen)...`;
      }
      stopR2Audio();
      ttsAudio.src = item.audioUrl;
      ttsAudio.playbackRate = state.ttsRate || 0.95;
      ttsAudio.onended = () => { if (state.ttsActive) speakNextInQueue(); };
      ttsAudio.onerror = () => {
        if (!state.ttsActive) return;
        const voice = getActiveVoice();
        const isOnlineNeural = !!(voice && /online|natural/i.test(voice.name || ''));
        const chunks = item.fallbackText ? splitSpeechChunks(item.fallbackText, isOnlineNeural) : [];
        if (chunks.length && 'speechSynthesis' in window) {
          const rest = state.ttsQueue;
          state.ttsQueue = chunks.map(c => ({ text: c, blockId: item.blockId || null })).concat(rest);
          speakNextInQueue();
          return;
        }
        stopTTS();
        if ($('#ttsStatusText')) $('#ttsStatusText').textContent = 'Gagal memuat audio R2 — semak sambungan internet.';
      };
      const p = ttsAudio.play();
      if (p && typeof p.catch === 'function') p.catch(() => { if (ttsAudio.onerror) ttsAudio.onerror(); });
      return;
    }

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
    utt.lang = (voice && voice.lang) ? voice.lang : 'ar-SA';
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
    utt.onerror = (ev) => { const ec = ev && ev.error ? String(ev.error) : ''; const wasOn = state.ttsActive; stopTTS(); if (wasOn && ec !== 'canceled' && ec !== 'interrupted') { if ($('#ttsStatusText')) $('#ttsStatusText').textContent = 'Suara Arab gagal/disekat — guna Chrome, Firefox atau Edge (elak Samsung/Mi Browser) & pasang pek Arabic di Tetapan telefon.'; } };
    window.speechSynthesis.speak(utt);
  }

  function speakArabicQueue(items) {
    const canR2 = item => Boolean(item && item.audioKey && r2AudioKeys.has(item.audioKey));
    const hasAnyR2 = (items || []).some(canR2);
    if (!hasAnyR2 && !('speechSynthesis' in window)) {
      alert('Pelayar anda tidak menyokong ciri pembacaan suara (Web Speech API).');
      return;
    }

    stopTTS();
    const voice = getActiveVoice();
    const isOnlineNeural = !!(voice && /online|natural/i.test(voice.name || ''));
    const expanded = [];
    for (const item of items) {
      if (!item || !item.text) continue;
      if (canR2(item)) {
        expanded.push({
          audioUrl: `${R2_AUDIO_BASE}/${encodeURIComponent(item.audioKey)}.mp3`,
          blockId: item.blockId || null,
          fallbackText: item.text,
        });
      } else {
        for (const chunk of splitSpeechChunks(item.text, isOnlineNeural)) {
          expanded.push({ text: chunk, blockId: item.blockId || null });
        }
      }
    }
    state.ttsQueue = expanded;
    if (!state.ttsQueue.length) return;
    state.ttsActive = true;
    setMusicDuck(true);
    $('#ttsStopBtn').classList.remove('hidden');
    $('#ttsStatusText').textContent = `Sedang membaca (${state.ttsQueue.length} segmen Arab)...`;
    speakNextInQueue();
  }

  /* ================== EVENT BINDINGS & INIT ================== */
  function bindEvents() {
    $$('.theme-btn').forEach(b => b.addEventListener('click', () => applyTheme(b.dataset.theme)));
    $('#musicBoxBtn').addEventListener('click', () => {
      if (musicBox.playing) pauseMusicBox(false);
      else startMusicBox();
    });
    $('#musicPlayPauseBtn').addEventListener('click', () => {
      if (musicBox.playing) pauseMusicBox(false);
      else startMusicBox();
    });
    $('#musicCloseBtn').addEventListener('click', () => pauseMusicBox(true));
    if ($('#musicTrackSelect')) {
      $('#musicTrackSelect').value = musicBox.trackId;
      $('#musicTrackSelect').addEventListener('change', (e) => {
        musicBox.trackId = MUSIC_TRACKS[e.target.value] ? e.target.value : 'fetih';
        localStorage.setItem('neraca_music_track_v1', musicBox.trackId);
        if (musicBox.playing) {
          startMusicBox();
        } else {
          syncMusicUI();
        }
      });
    }
    if ($('#musicVolSlider')) {
      $('#musicVolSlider').value = String(musicBox.volume);
      $('#musicVolSlider').addEventListener('input', (e) => {
        musicBox.volume = parseFloat(e.target.value);
        localStorage.setItem('neraca_music_vol_v1', String(musicBox.volume));
        if (musicBox.audioEl) {
          musicBox.audioEl.volume = getEffectiveAudioVolume();
        }
        if (musicBox.masterGain && musicBox.ctx) {
          musicBox.masterGain.gain.setTargetAtTime(musicBox.volume * 0.55, musicBox.ctx.currentTime, 0.06);
        }
      });
    }
    syncMusicUI();
    $('#fontDecBtn').addEventListener('click', () => applyFontSize(state.readerFontPx - 1));
    $('#fontIncBtn').addEventListener('click', () => applyFontSize(state.readerFontPx + 1));
    $('#printBtn').addEventListener('click', () => window.print());
    $('#focusModeBtn').addEventListener('click', () => toggleFocusMode());
    $('#toggleHeroCompactBtn').addEventListener('click', () => applyHeroCompact(!state.heroCompact));
    $('#footerHomeBtn')?.addEventListener('click', goHomeToFrontpage);
    $$('[data-home-frontpage]').forEach(btn => btn.addEventListener('click', goHomeToFrontpage));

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
      if (st.titleAr) queue.push({ text: st.titleAr, blockId: null, audioKey: `title-${st.id}` });
      st.arabicBlocks.forEach((a, bi) => {
        if (a.ar) queue.push({ text: a.ar, blockId: `blk-${st.id}-${bi}`, audioKey: `blk-${st.id}-${bi}` });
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
        if (ttsAudio && !ttsAudio.paused) ttsAudio.playbackRate = state.ttsRate || 0.95;
      });
    });

    $('#headerMenuBtn')?.addEventListener('click', () => {
      const btn = $('#headerMenuBtn');
      if ($('#readerSidebar')?.classList.contains('open')) closeMobileSidebar(true);
      else openMobileSidebar(btn);
    });
    $('#toggleSidebarBtn')?.addEventListener('click', () => openMobileSidebar($('#toggleSidebarBtn')));
    $('#closeSidebarBtn')?.addEventListener('click', () => closeMobileSidebar(true));
    $('#sidebarBackdrop')?.addEventListener('click', () => closeMobileSidebar(true));
    $$('.drawer-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        if (!tab) return;
        closeMobileSidebar(false);
        switchTab(tab);
        const mainEl = $('main.main-container');
        if (mainEl) scrollToElementTop(mainEl);
      });
    });
    if (mobileMq.addEventListener) mobileMq.addEventListener('change', syncSidebarMount);
    else if (mobileMq.addListener) mobileMq.addListener(syncSidebarMount);
    setupDrawerSwipeGesture();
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

    const TRANSLIT_CONSONANTS = [
      ['ا / أ / إ', '— (awal) / ’', 'Aḥmad, Islām, al-Qur’ān, al-i‘tidā’'],
      ['ب', 'b', 'bāb, bay‘ah, al-Bannā'],
      ['ت', 't', 'tarbiyah, tawḥīd, ta’līf'],
      ['ث', 'th', 'thawābit, al-tsabāt, ḥadīth'],
      ['ج', 'j', 'jihād, jamā‘ah, al-jāmi‘ah'],
      ['ح', 'ḥ', 'Ḥasan, raḥmah, iḥsān, muḥāfaẓah'],
      ['خ', 'kh', 'khalīfah, akhlāq, khāṣṣah'],
      ['د', 'd', 'da‘wah, al-dīn, al-hudā'],
      ['ذ', 'dh', 'dhimmah, al-dhikr, al-‘adhr'],
      ['ر', 'r', 'al-Rashid, raḥmah, risālah'],
      ['ز', 'z', 'mawāzīn, zamān, zakāh'],
      ['س', 's', 'al-salām, siyāsah, sakīnah'],
      ['ش', 'sy', 'syarī‘ah, syūrā, syahīd'],
      ['ص', 'ṣ', 'maṣlaḥah, ṣabr, al-muṣālaḥah'],
      ['ض', 'ḍ', 'farḍ ‘ayn, farḍ kifāyah, ḍarar'],
      ['ط', 'ṭ', 'wasaṭiyyah, ṭā‘ah, al-ṭarīq'],
      ['ظ', 'ẓ', 'niẓām, ẓāhir, ẓulm'],
      ['ع', '‘', 'al-‘adl, al-da‘wah, ‘ibādah'],
      ['غ', 'gh', 'ghuluw, ghāyah, maghfirah'],
      ['ف', 'f', 'fiqh, fard, faḍīlah'],
      ['ق', 'q', 'qiyādah, al-Qur’ān, ḥaqq'],
      ['ك', 'k', 'kitāb, kifāyah, ḥikmah'],
      ['ل', 'l', 'li-llāh, al-‘adl, wilāyah'],
      ['م', 'm', 'mawāzīn, ummah, mu‘āhadah'],
      ['ن', 'n', 'al-naṣr, nafs, niẓām'],
      ['هـ', 'h', 'hudnah, hijrah, himmah'],
      ['و', 'w', 'wasaṭiyyah, waḥy, walā’'],
      ['ي', 'y', 'jihādiyyah, rabbāniyyah, al-yaqīn'],
      ['ة', 'h / t', 'risālah (waqaf) · risālat al-jihād (iḍāfah)'],
      ['ء', '’', 'fuqahā’, ‘ulamā’, al-barā’ah'],
    ];

    function renderTranslitModal() {
      const body = $('#translitModalBody');
      if (!body) return;
      const half = Math.ceil(TRANSLIT_CONSONANTS.length / 2);
      const colA = TRANSLIT_CONSONANTS.slice(0, half);
      const colB = TRANSLIT_CONSONANTS.slice(half);
      const renderRows = (rows) => rows.map(([ar, rumi, ex]) => `
        <tr>
          <td class="translit-ar-glyph" dir="rtl" lang="ar">${escHtml(ar)}</td>
          <td><span class="translit-rumi-code">${escHtml(rumi)}</span></td>
          <td><em>${escHtml(ex)}</em></td>
        </tr>
      `).join('');

      body.innerHTML = `
        <div class="translit-intro">
          <h2>Piawaian Transliterasi Arab–Rumi <em>Neraca-Neraca Jihad (Al-Mawāzīn al-Jihādiyyah)</em></h2>
          <p>Aplikasi ini menggunakan sistem transliterasi ilmiah <strong>Akademik Nusantara / JAKIM–DBP</strong> (berasaskan jadual Library of Congress dengan penyesuaian konsonan Melayu seperti <strong>sy</strong> bagi <em>ش</em>), agar sebutan istilah <em>Risālah al-Jihād</em> dan <em>Al-Mawāzīn al-Jihādiyyah</em> kekal tepat serta seragam merentas seluruh fasal.</p>
        </div>
        <section class="translit-section" aria-label="Jadual Huruf Konsonan Arab">
          <h3 class="translit-section-title"><svg class="ic sm" aria-hidden="true"><use href="#i-glossary"/></svg> 1. Jadual Padanan Konsonan Arab – Rumi (30 Huruf &amp; Tanda)</h3>
          <div class="translit-two-col">
            <div class="translit-table-wrap"><table class="translit-table"><thead><tr><th>Huruf</th><th>Rumi</th><th>Contoh dalam Aplikasi</th></tr></thead><tbody>${renderRows(colA)}</tbody></table></div>
            <div class="translit-table-wrap"><table class="translit-table"><thead><tr><th>Huruf</th><th>Rumi</th><th>Contoh dalam Aplikasi</th></tr></thead><tbody>${renderRows(colB)}</tbody></table></div>
          </div>
        </section>
        <section class="translit-section" aria-label="Vokal, Mad, Diftong dan Syaddah">
          <h3 class="translit-section-title"><svg class="ic sm" aria-hidden="true"><use href="#i-book"/></svg> 2. Vokal Pendek, Vokal Panjang (Mad), Diftong &amp; Syaddah</h3>
          <div class="translit-table-wrap">
            <table class="translit-table">
              <thead><tr><th>Kategori</th><th>Tanda / Gabungan</th><th>Padanan Rumi</th><th>Contoh Penggunaan</th></tr></thead>
              <tbody>
                <tr><td>Vokal Pendek</td><td><span class="translit-ar-glyph" dir="rtl" lang="ar">فَتْحَة · كَسْرَة · ضَمَّة</span></td><td><span class="translit-rumi-code">a · i · u</span></td><td><em>fiqh, ‘ilm, ṣulḥ</em></td></tr>
                <tr><td>Vokal Panjang (Mad)</td><td><span class="translit-ar-glyph" dir="rtl" lang="ar">ا / ى · ي · و</span></td><td><span class="translit-rumi-code">ā · ī · ū</span></td><td><em>risālah, mawāzīn, syūrā</em></td></tr>
                <tr><td>Diftong</td><td><span class="translit-ar-glyph" dir="rtl" lang="ar">ـَوْ · ـَيْ</span></td><td><span class="translit-rumi-code">aw · ay</span></td><td><em>dawlah, farḍ ‘ayn, al-qawm</em></td></tr>
                <tr><td>Syaddah / Tasydīd</td><td>Huruf berganda</td><td><span class="translit-rumi-code">bb, mm, -iyy / -iyyah</span></td><td><em>Muḥammad, ummah, jihādiyyah</em></td></tr>
              </tbody>
            </table>
          </div>
        </section>
        <section class="translit-section" aria-label="Kaedah Penulisan Khas Aplikasi">
          <h3 class="translit-section-title"><svg class="ic sm" aria-hidden="true"><use href="#i-file"/></svg> 3. Kaedah Penulisan &amp; Penyelarasan Bahasa Melayu</h3>
          <ul class="translit-rules-list">
            <li><strong>Kata Sandang (<em>Alif-Lām</em> / الـ):</strong> Ditulis secara seragam dengan <strong>al-</strong> tanpa asimilasi huruf syamsiah demi menjaga ketepatan akar kata Arab — cth: <em>al-Rashid</em>, <em>al-Jihād</em>, <em>al-Mawāzīn</em>, <em>al-Raḥmah</em>.</li>
            <li><strong>Pembezaan <em>‘Ayn</em> (‘) dan <em>Hamzah</em> (’):</strong> Konsonan <strong>ع</strong> diwakili tanda koma terbalik atas membuka (<strong>‘</strong>, cth: <em>da‘wah</em>, <em>syar‘ī</em>), manakala hamzah tengah/akhir <strong>ء</strong> diwakili apostrof menutup (<strong>’</strong>, cth: <em>fuqahā’</em>, <em>‘ulamā’</em>).</li>
            <li><strong>Kata Pinjaman Serapan DBP vs Istilah Teknikal:</strong> Kata pinjaman Arab yang telah dibakukan dalam ejaan DBP (seperti <em>al-Quran</em>, <em>hadis</em>, <em>solat</em>, <em>jihad</em>, <em>dakwah</em>, <em>tarbiah</em>, <em>syariah</em>) dikekalkan selesa dibaca dalam prosa Melayu, manakala judul karya, nama tokoh dan istilah khusus Arab menggunakan transliterasi penuh.</li>
            <li><strong>Ayat al-Quran &amp; Teks Arab Asal:</strong> Dipaparkan dalam Rasm Uthmani bersama teks Arab bertasykil penuh yang boleh ditogol dan dibaca secara audio (TTS).</li>
          </ul>
        </section>
      `;
    }

    function openTranslitModal() {
      renderTranslitModal();
      openDialog($('#translitModal'));
    }
    $('#openTranslitBtn')?.addEventListener('click', openTranslitModal);
    $('#closeTranslitModal')?.addEventListener('click', () => closeDialog($('#translitModal')));
    $('#footerCloseTranslitModal')?.addEventListener('click', () => closeDialog($('#translitModal')));
    $('#closeBookmarksModal').addEventListener('click', () => closeDialog($('#bookmarksModal')));
    $('#closeFnModal').addEventListener('click', () => closeDialog($('#fnModal')));
    $('#closeLightboxModal').addEventListener('click', () => closeDialog($('#lightboxModal')));
    $$('#lightboxZoomToggle .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.zoom;
        $$('#lightboxZoomToggle .seg-btn').forEach(x => x.classList.toggle('active', x === btn));
        const stage = $('#lightboxStage');
        if (stage) {
          stage.className = `lightbox-stage zoom-${mode}`;
          stage.scrollTop = 0;
          stage.scrollLeft = 0;
        }
      });
    });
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
      state.quizMatchDraft = {};
      state.quizTfDraft = {};
      state.quizMultiDraft = {};
      state.quizFillDraft = {};
      state.quizRevealSchema = false;
      state.readerQuizSchema = false;
      persistQuizAnswers();
      renderQuiz();
      renderReader();
    });
    $('#closeQuizLockModal')?.addEventListener('click', () => closeDialog($('#quizLockModal')));
    $('#quizSchemaToggleBtn')?.addEventListener('click', () => {
      if (!state.quizShowQuestions) {
        const allItems = getIndexedQuizItems('all');
        openQuizLockPopup(allItems, computeQuizStats(allItems), 'Keseluruhan Kuiz', '');
        return;
      }
      const items = getIndexedQuizItems(state.quizGroup);
      const stats = computeQuizStats(items);
      const isComplete = stats.total > 0 && stats.answered >= stats.total;
      if (!isComplete) {
        const activeMetaObj = QUIZ_GROUPS.find(g => g.id === state.quizGroup) || { label: 'Semua Bahagian' };
        openQuizLockPopup(items, stats, activeMetaObj.label, '#quizContainer');
        return;
      }
      state.quizRevealSchema = !state.quizRevealSchema;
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

  let toastHideTimer = null;

  function showToast(msg) {
    const toast = $('#toastNotice');
    const msgEl = $('#toastMsg');
    if (!toast || !msgEl) return;
    msgEl.textContent = msg;
    toast.classList.add('show');
    clearTimeout(toastHideTimer);
    toastHideTimer = setTimeout(() => {
      toast.classList.remove('show');
    }, 2800);
  }

  function enableCopyProtection() {
    const isEditableTarget = (target) =>
      target instanceof Element &&
      Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));

    const protectedMsg = 'Kandungan dilindungi. Sila baca secara terus dalam aplikasi 📖';

    ['copy', 'cut', 'contextmenu', 'dragstart'].forEach((evt) => {
      document.addEventListener(evt, (e) => {
        if (isEditableTarget(e.target)) return;
        if (evt === 'dragstart' && e.target instanceof Element && e.target.closest('[draggable="true"]')) return;
        e.preventDefault();
        if (evt === 'copy' || evt === 'cut' || evt === 'contextmenu') {
          showToast(protectedMsg);
        }
      });
    });

    document.addEventListener('selectstart', (e) => {
      if (isEditableTarget(e.target)) return;
      e.preventDefault();
    });

    document.addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = String(e.key || '').toLowerCase();
      if (['c', 'x', 'a', 's', 'u'].includes(key)) {
        if ((key === 'c' || key === 'x' || key === 'a') && isEditableTarget(e.target)) {
          return;
        }
        e.preventDefault();
        showToast(protectedMsg);
      }
    });
  }

  function init() {
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').then(reg => reg.update()).catch(() => {});
    }
    enableCopyProtection();
    installDialogLightDismissFallback();
    restoreControlStates();
    syncSidebarMount();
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

    loadR2AudioManifest();
    if ('speechSynthesis' in window) {
      populateArabicVoices();
      window.speechSynthesis.onvoiceschanged = populateArabicVoices;
      setTimeout(populateArabicVoices, 350);
      setTimeout(populateArabicVoices, 1200);
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
