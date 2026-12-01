(() => {
    'use strict';

    const MAX = window.CLIPCLOUD.max;
    const POLL_MS = 3000;

    let messages = window.CLIPCLOUD.messages || [];
    let newestId = messages.length ? messages[0].id : null;

    const $ = id => document.getElementById(id);
    const latestEl = $('latest');
    const historyEl = $('historyList');
    const counterEl = $('counter');
    const input = $('messageInput');
    const form = $('sendForm');
    const sendButton = $('sendButton');
    const sendError = $('sendError');
    const charCount = $('charCount');
    const pasteButton = $('pasteButton');

    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

    /* ---------------- soort inhoud ---------------- */

    function kindOf(text) {
        const t = text.trim();
        if (/^https?:\/\/\S+$/i.test(t)) return 'link';
        if (!/\s/.test(t) && t.length <= 40 && /\d/.test(t)) return 'code';
        return 'text';
    }

    const KIND_LABEL = { link: 'Link', code: 'Code', text: 'Tekst' };

    const ICONS = {
        link: '<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>',
        code: '<path d="M5 9h14M5 15h14M10 4 8 20M16 4l-2 16"/>',
        text: '<path d="M5 6h14M5 12h14M5 18h9"/>',
        copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
        open: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
        qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/>'
    };

    function icon(name) {
        const span = document.createElement('span');
        span.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">' + ICONS[name] + '</svg>';
        return span.firstChild;
    }

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    /* ---------------- tijd ---------------- */

    function whenText(ts) {
        const diff = Math.floor(Date.now() / 1000) - ts;
        if (diff < 60) return 'zojuist';
        if (diff < 3600) return Math.floor(diff / 60) + ' min geleden';
        if (diff < 86400) return Math.floor(diff / 3600) + ' uur geleden';
        const d = new Date(ts * 1000);
        const time = d.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
        if (diff < 172800) return 'gisteren om ' + time;
        return d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' }) + ' om ' + time;
    }

    /* ---------------- kopiëren ---------------- */

    // navigator.clipboard werkt alleen op HTTPS/localhost; anders de oude manier
    function copyText(text) {
        if (navigator.clipboard && window.isSecureContext) {
            return navigator.clipboard.writeText(text);
        }
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok ? Promise.resolve() : Promise.reject();
    }

    // Feedback in de knop zelf
    function flashButton(btn, text, ok = true) {
        const label = btn.querySelector('.label');
        if (!btn.dataset.label) btn.dataset.label = label.textContent;
        label.textContent = text;
        btn.classList.toggle('is-done', ok);
        btn.classList.toggle('is-failed', !ok);
        clearTimeout(btn._t);
        btn._t = setTimeout(() => {
            label.textContent = btn.dataset.label;
            btn.classList.remove('is-done', 'is-failed');
        }, 1800);
    }

    function copyButton(text, extraClass, withKbd) {
        const btn = el('button', 'btn ' + extraClass);
        btn.type = 'button';
        btn.append(icon('copy'), el('span', 'label', 'Kopieer'));
        if (withKbd && finePointer) {
            const kbd = el('kbd', null, 'C');
            kbd.title = 'Sneltoets';
            btn.append(kbd);
        }
        btn.addEventListener('click', () => {
            copyText(text)
                .then(() => flashButton(btn, 'Gekopieerd ✓'))
                .catch(() => flashButton(btn, 'Kopiëren lukte niet', false));
        });
        return btn;
    }

    /* ---------------- weergave ---------------- */

    function contentNode(text, kind, tag) {
        if (kind === 'link') {
            const a = el('a', 'content content-link', text.trim());
            a.href = text.trim();
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            return a;
        }
        return el(tag, 'content content-' + kind, text);
    }

    function renderLatest(highlight) {
        latestEl.querySelectorAll(':scope > :not(h2)').forEach(n => n.remove());
        const m = messages[0];

        if (!m) {
            const empty = el('div', 'latest-empty');
            empty.append(
                el('p', 'latest-empty-title', 'Nog niets ontvangen'),
                el('p', 'hint-text', 'Plaats een bericht op je telefoon, dan verschijnt het hier om te kopiëren.')
            );
            latestEl.append(empty);
            return;
        }

        const kind = kindOf(m.content);
        const card = el('article', 'latest-card kind-' + kind);

        const meta = el('p', 'meta');
        const tag = el('span', 'kind-tag');
        tag.append(icon(kind), document.createTextNode(KIND_LABEL[kind]));
        const time = el('time', 'when', whenText(m.timestamp));
        time.dataset.ts = m.timestamp;
        meta.append(tag, time);

        const actions = el('div', 'actions');
        actions.append(copyButton(m.content, 'btn-primary btn-copy', true));
        if (kind === 'link') {
            const open = el('a', 'btn btn-quiet');
            open.href = m.content.trim();
            open.target = '_blank';
            open.rel = 'noopener noreferrer';
            open.append(icon('open'), el('span', 'label', 'Openen'));
            actions.append(open);
        }
        const qrBtn = el('button', 'btn btn-quiet');
        qrBtn.type = 'button';
        qrBtn.setAttribute('aria-expanded', 'false');
        qrBtn.append(icon('qr'), el('span', 'label', 'QR-code'));
        actions.append(qrBtn);

        const qrBox = el('div', 'qr-box');
        qrBox.hidden = true;
        qrBtn.addEventListener('click', () => {
            const show = qrBox.hidden;
            if (show && !qrBox.firstChild) {
                qrBox.innerHTML = qrSvg(m.content);
                qrBox.append(el('p', 'hint-text', 'Scan om dit bericht op je telefoon te openen.'));
            }
            qrBox.hidden = !show;
            qrBtn.setAttribute('aria-expanded', String(show));
        });

        card.append(meta, contentNode(m.content, kind, 'p'), actions, qrBox);
        latestEl.append(card);

        if (highlight && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
            card.classList.add('is-new');
        }
    }

    function renderHistory() {
        historyEl.replaceChildren();
        const rest = messages.slice(1);
        counterEl.textContent = messages.length ? messages.length + ' van ' + MAX : '';

        if (!rest.length) {
            const li = el('li', 'history-empty hint-text',
                messages.length ? 'Je vorige berichten komen hier te staan.' : '');
            if (messages.length) historyEl.append(li);
            return;
        }

        rest.forEach((m, i) => {
            const kind = kindOf(m.content);
            const li = el('li', 'history-item kind-' + kind);
            const isOldest = messages.length === MAX && i === rest.length - 1;
            if (isOldest) {
                li.classList.add('is-oldest');
                li.title = 'Dit bericht verdwijnt bij je volgende bericht';
            }

            const kindIcon = icon(kind);
            kindIcon.setAttribute('aria-label', KIND_LABEL[kind]);
            kindIcon.setAttribute('role', 'img');
            kindIcon.removeAttribute('aria-hidden');

            const body = el('div', 'history-body');
            const content = contentNode(m.content, kind, 'p');
            if (kind === 'text') {
                content.tabIndex = 0;
                content.addEventListener('click', () => content.classList.toggle('is-open'));
                content.addEventListener('keydown', e => {
                    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); content.classList.toggle('is-open'); }
                });
            }
            const time = el('time', 'when', whenText(m.timestamp));
            time.dataset.ts = m.timestamp;
            body.append(content, time);

            li.append(kindIcon, body, copyButton(m.content, 'btn-quiet btn-small', false));
            historyEl.append(li);
        });
    }

    function render(highlight) {
        renderLatest(highlight);
        renderHistory();
    }

    function setMessages(list, highlight) {
        messages = list;
        const id = messages.length ? messages[0].id : null;
        const changed = id !== newestId;
        newestId = id;
        if (changed || !highlight) render(highlight && changed);
    }

    // Relatieve tijden bijwerken
    setInterval(() => {
        document.querySelectorAll('time[data-ts]').forEach(t => t.textContent = whenText(+t.dataset.ts));
    }, 30000);

    /* ---------------- QR ---------------- */

    function qrSvg(text) {
        const qr = qrcode(0, 'M');
        qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
        qr.addData(text);
        qr.make();
        return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    }

    /* ---------------- live verversen ---------------- */

    let polling = false;
    const serverDown = document.querySelector('.server-down');

    async function poll() {
        if (polling || document.hidden) return;
        polling = true;
        try {
            const res = await fetch('api.php?action=list', { cache: 'no-store' });
            if (res.status === 401) { location.reload(); return; }
            if (!res.ok) throw new Error();
            const data = await res.json();
            if (serverDown) serverDown.hidden = true;
            setMessages(data.messages, true);
        } catch (e) {
            if (serverDown) serverDown.hidden = false;
        } finally {
            polling = false;
        }
    }

    setInterval(poll, POLL_MS);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });

    /* ---------------- versturen ---------------- */

    function updateCount() {
        const n = input.value.length;
        charCount.textContent = n === 0 ? '' : (n === 1 ? '1 teken' : n + ' tekens');
    }
    input.addEventListener('input', updateCount);
    updateCount();

    sendButton.innerHTML = '<span class="label">Plaats bericht</span>';

    form.addEventListener('submit', async e => {
        e.preventDefault();
        sendError.hidden = true;
        const text = input.value;
        if (!text.trim()) {
            input.focus();
            return;
        }
        sendButton.disabled = true;
        try {
            const body = new FormData();
            body.append('message', text);
            const res = await fetch('api.php?action=send', { method: 'POST', body });
            if (res.status === 401) { location.reload(); return; }
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);
            input.value = '';
            updateCount();
            flashButton(sendButton, 'Geplaatst ✓');
            setMessages(data.messages, true);
        } catch (err) {
            sendError.textContent = (err && err.message) || 'Plaatsen lukte niet. Controleer je verbinding en probeer het opnieuw.';
            sendError.hidden = false;
            flashButton(sendButton, 'Niet geplaatst', false);
        } finally {
            sendButton.disabled = false;
        }
    });

    // Ctrl/Cmd + Enter plaatst het bericht
    input.addEventListener('keydown', e => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) form.requestSubmit();
    });

    // Plakken uit klembord (alleen waar de browser dat toestaat)
    if (navigator.clipboard && navigator.clipboard.readText && window.isSecureContext) {
        pasteButton.hidden = false;
        pasteButton.addEventListener('click', async () => {
            try {
                input.value = await navigator.clipboard.readText();
                updateCount();
                input.focus();
            } catch (e) { /* geen toestemming: dan plakt de gebruiker zelf */ }
        });
    }

    /* ---------------- sneltoets C ---------------- */

    document.addEventListener('keydown', e => {
        if (e.key.toLowerCase() !== 'c' || e.ctrlKey || e.metaKey || e.altKey) return;
        const t = e.target;
        if (t.closest('textarea, input, [contenteditable], dialog[open]')) return;
        if (window.getSelection().toString()) return;
        const btn = latestEl.querySelector('.btn-copy');
        if (btn) { e.preventDefault(); btn.click(); btn.focus({ preventScroll: true }); }
    });

    /* ---------------- apparaat koppelen ---------------- */

    const dialog = $('pairDialog');
    const pairQr = $('pairQr');
    const pairCodeText = $('pairCodeText');
    const pairExpires = $('pairExpires');
    let pairTimer = null;
    let pairLeft = 0;

    async function loadPairCode() {
        try {
            const res = await fetch('api.php?action=pair-code', { cache: 'no-store' });
            if (!res.ok) throw new Error();
            const data = await res.json();
            pairCodeText.textContent = data.code.slice(0, 3) + ' ' + data.code.slice(3);
            pairQr.innerHTML = qrSvg(data.url);
            pairLeft = data.expiresIn;
            tickPair();
        } catch (e) {
            pairExpires.textContent = 'Kon geen koppelcode ophalen. Probeer het opnieuw.';
        }
    }

    function tickPair() {
        clearTimeout(pairTimer);
        if (!dialog.open) return;
        if (pairLeft <= 0) { loadPairCode(); return; }
        const m = Math.floor(pairLeft / 60), s = String(pairLeft % 60).padStart(2, '0');
        pairExpires.textContent = 'Nog ' + m + ':' + s + ' geldig, daarna komt er vanzelf een nieuwe code.';
        pairLeft--;
        pairTimer = setTimeout(tickPair, 1000);
    }

    $('pairOpen').addEventListener('click', () => {
        dialog.showModal();
        loadPairCode();
    });
    dialog.addEventListener('close', () => clearTimeout(pairTimer));
    dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });

    $('unpairButton').addEventListener('click', async () => {
        if (!confirm('Dit apparaat ontkoppelen? Je hebt daarna een koppelcode nodig om ClipCloud hier weer te gebruiken.')) return;
        await fetch('api.php?action=unpair', { method: 'POST' });
        location.reload();
    });

    /* ---------------- start ---------------- */

    render(false);
    if (window.CLIPCLOUD.sent) flashButton(sendButton, 'Geplaatst ✓');
    if (/[?&](sent|failed)=1/.test(location.search)) history.replaceState(null, '', location.pathname);
})();
