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

    // Gelijk aan CC_INLINE_TYPES in auth.php: deze foto's tonen we in de pagina
    const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif'];
    const MAX_FILE = 10 * 1024 * 1024;

    function kindOf(m) {
        if (m.type === 'file') return IMAGE_TYPES.includes(m.mime) ? 'image' : 'file';
        const t = m.content.trim();
        if (/^https?:\/\/\S+$/i.test(t)) return 'link';
        if (!/\s/.test(t) && t.length <= 40 && /\d/.test(t)) return 'code';
        return 'text';
    }

    const KIND_LABEL = { link: 'Link', code: 'Code', text: 'Tekst', image: 'Foto', file: 'Bestand' };

    const ICONS = {
        link: '<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>',
        code: '<path d="M5 9h14M5 15h14M10 4 8 20M16 4l-2 16"/>',
        text: '<path d="M5 6h14M5 12h14M5 18h9"/>',
        copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
        open: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
        image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
        file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
        download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
        share: '<path d="M12 15V3M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/>',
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

    /* ---------------- bestanden ---------------- */

    function fileUrl(m, download) {
        return 'api.php?action=file&id=' + m.id + (download ? '&download=1' : '');
    }

    function sizeText(bytes) {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' kB';
        return (bytes / 1024 / 1024).toFixed(1).replace('.', ',') + ' MB';
    }

    function downloadButton(m, extraClass, withLabel) {
        const a = el('a', 'btn ' + extraClass);
        a.href = fileUrl(m, true);
        a.download = m.name || '';
        a.append(icon('download'));
        if (withLabel) a.append(el('span', 'label', 'Download'));
        else { a.title = 'Download'; a.setAttribute('aria-label', 'Download ' + (m.name || '')); }
        return a;
    }

    async function fetchFile(m) {
        const res = await fetch(fileUrl(m, true));
        if (!res.ok) throw new Error();
        return new File([await res.blob()], m.name || 'bestand', { type: m.mime || 'application/octet-stream' });
    }

    // Afbeelding als PNG (dat is wat klemborden overal begrijpen)
    async function asPng(blob) {
        if (blob.type === 'image/png') return blob;
        const img = await createImageBitmap(blob);
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        canvas.getContext('2d').drawImage(img, 0, 0);
        return new Promise((ok, fail) => canvas.toBlob(b => b ? ok(b) : fail(), 'image/png'));
    }

    const canCopyImage = !!(window.ClipboardItem && navigator.clipboard && navigator.clipboard.write && window.isSecureContext);

    function copyImageButton(m) {
        const btn = el('button', 'btn btn-primary btn-copy');
        btn.type = 'button';
        btn.append(icon('copy'), el('span', 'label', 'Kopieer foto'));
        if (finePointer) {
            const kbd = el('kbd', null, 'C');
            kbd.title = 'Sneltoets';
            btn.append(kbd);
        }
        btn.addEventListener('click', () => {
            // De promise direct meegeven: Safari wil dat de klembord-actie meteen bij de klik start
            const item = new ClipboardItem({ 'image/png': fetchFile(m).then(asPng) });
            navigator.clipboard.write([item])
                .then(() => flashButton(btn, 'Gekopieerd ✓'))
                .catch(() => flashButton(btn, 'Kopiëren lukte niet', false));
        });
        return btn;
    }

    // Delen (iPhone: "Bewaar afbeelding" of naar een andere app)
    function shareButton(m) {
        const probe = new File([''], m.name || 'bestand', { type: m.mime || 'application/octet-stream' });
        if (!navigator.canShare || !navigator.canShare({ files: [probe] })) return null;
        const btn = el('button', 'btn btn-quiet');
        btn.type = 'button';
        btn.append(icon('share'), el('span', 'label', 'Delen'));
        btn.addEventListener('click', async () => {
            try {
                await navigator.share({ files: [await fetchFile(m)] });
            } catch (e) {
                if (e && e.name !== 'AbortError') flashButton(btn, 'Delen lukte niet', false);
            }
        });
        return btn;
    }

    /* ---------------- weergave ---------------- */

    function contentNode(m, kind, tag) {
        const text = m.content;
        if (kind === 'image') {
            const a = el('a', 'content content-image');
            a.href = fileUrl(m, false);
            a.target = '_blank';
            a.rel = 'noopener';
            const img = el('img');
            img.src = fileUrl(m, false);
            img.alt = m.name || 'Foto';
            img.loading = 'lazy';
            img.decoding = 'async';
            a.append(img);
            return a;
        }
        if (kind === 'file') {
            const box = el('div', 'content content-file');
            box.append(el('strong', 'file-name', m.name || 'bestand'), el('span', 'file-size', sizeText(m.size || 0)));
            return box;
        }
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

        const kind = kindOf(m);
        const isFile = kind === 'image' || kind === 'file';
        const card = el('article', 'latest-card kind-' + kind);

        const meta = el('p', 'meta');
        const tag = el('span', 'kind-tag');
        tag.append(icon(kind), document.createTextNode(KIND_LABEL[kind]));
        const time = el('time', 'when', whenText(m.timestamp));
        time.dataset.ts = m.timestamp;
        meta.append(tag, time);

        const actions = el('div', 'actions');

        if (isFile) {
            if (kind === 'image' && canCopyImage) {
                actions.append(copyImageButton(m), downloadButton(m, 'btn-quiet', true));
            } else {
                actions.append(downloadButton(m, 'btn-primary btn-download', true));
            }
            const share = shareButton(m);
            if (share) actions.append(share);
            const body = contentNode(m, kind, 'p');
            if (kind === 'image') {
                const caption = el('p', 'file-caption', (m.name || '') + ' · ' + sizeText(m.size || 0));
                card.append(meta, body, caption, actions);
            } else {
                card.append(meta, body, actions);
            }
            latestEl.append(card);
            if (highlight && !matchMedia('(prefers-reduced-motion: reduce)').matches) card.classList.add('is-new');
            return;
        }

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

        card.append(meta, contentNode(m, kind, 'p'), actions, qrBox);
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
            const kind = kindOf(m);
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
            const content = contentNode(m, kind, 'p');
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

            const action = (kind === 'image' || kind === 'file')
                ? downloadButton(m, 'btn-quiet btn-small', false)
                : copyButton(m.content, 'btn-quiet btn-small', false);
            li.append(kindIcon, body, action);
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

    /* ---------------- bestanden uploaden ---------------- */

    const fileButton = $('fileButton');
    const fileInput = $('fileInput');
    const composeEl = form.closest('.compose');
    let uploading = false;

    function showSendError(text) {
        sendError.textContent = text;
        sendError.hidden = false;
    }

    async function uploadFile(file) {
        if (uploading || !file) return;
        sendError.hidden = true;
        if (file.size === 0) { showSendError('Dit bestand is leeg.'); return; }
        if (file.size > MAX_FILE) {
            showSendError('Dit bestand is te groot (' + sizeText(file.size) + '). ClipCloud neemt bestanden tot 10 MB.');
            return;
        }
        uploading = true;
        sendButton.disabled = true;
        fileButton.disabled = true;
        const label = sendButton.querySelector('.label');
        label.textContent = 'Uploaden…';
        try {
            const body = new FormData();
            // Geplakte afbeeldingen hebben vaak geen (zinnige) naam
            const name = file.name && file.name !== 'image.png' ? file.name
                : 'plak-' + new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-') + '.' + ((file.type.split('/')[1] || 'bin').replace('jpeg', 'jpg'));
            body.append('file', file, name);
            const res = await fetch('api.php?action=upload', { method: 'POST', body });
            if (res.status === 401) { location.reload(); return; }
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error);
            label.textContent = 'Plaats bericht';
            flashButton(sendButton, 'Geplaatst ✓');
            setMessages(data.messages, true);
        } catch (err) {
            label.textContent = 'Plaats bericht';
            showSendError((err && err.message) || 'Uploaden lukte niet. Controleer je verbinding en probeer het opnieuw.');
            flashButton(sendButton, 'Niet geplaatst', false);
        } finally {
            uploading = false;
            sendButton.disabled = false;
            fileButton.disabled = false;
            fileInput.value = '';
        }
    }

    fileButton.hidden = false;
    fileButton.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => uploadFile(fileInput.files[0]));

    // Foto plakken (Ctrl/Cmd+V) in het tekstvak
    input.addEventListener('paste', e => {
        const file = [...(e.clipboardData ? e.clipboardData.files : [])][0];
        if (file) { e.preventDefault(); uploadFile(file); }
    });

    // Bestand op het invoerveld slepen
    ['dragenter', 'dragover'].forEach(type => composeEl.addEventListener(type, e => {
        if (![...e.dataTransfer.types].includes('Files')) return;
        e.preventDefault();
        composeEl.classList.add('is-dragging');
    }));
    ['dragleave', 'drop'].forEach(type => composeEl.addEventListener(type, e => {
        if (type === 'dragleave' && composeEl.contains(e.relatedTarget)) return;
        composeEl.classList.remove('is-dragging');
    }));
    composeEl.addEventListener('drop', e => {
        const file = e.dataTransfer.files[0];
        if (file) { e.preventDefault(); uploadFile(file); }
    });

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
