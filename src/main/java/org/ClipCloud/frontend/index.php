<?php
require __DIR__ . '/auth.php';

$pairError = null;

// Koppelen via de QR-code (?code=123456) of via het formulier
$codeAttempt = $_GET['code'] ?? ($_POST['pair_code'] ?? null);
if ($codeAttempt !== null && !cc_is_paired()) {
    $result = cc_try_pair((string) $codeAttempt);
    if ($result === 'ok') {
        header('Location: ' . strtok($_SERVER['REQUEST_URI'], '?'));
        exit;
    }
    $pairError = $result;
} elseif (isset($_GET['code'])) {
    // Al gekoppeld: code uit de adresbalk halen
    header('Location: ' . strtok($_SERVER['REQUEST_URI'], '?'));
    exit;
}

$paired = cc_is_paired();

// Versturen zonder JavaScript: gewoon formulier, daarna terug naar de pagina
if ($paired && $_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['message'])) {
    $ok = trim($_POST['message']) !== '' && cc_send($_POST['message']);
    header('Location: ' . strtok($_SERVER['REQUEST_URI'], '?') . ($ok ? '?sent=1' : '?failed=1'));
    exit;
}

$messages = $paired ? cc_messages() : null;
?>
<!DOCTYPE html>
<html lang="nl">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=0.88, maximum-scale=0.88, viewport-fit=cover">
  <!-- Telefoon: alles 12% kleiner (0.88). maximum-scale voorkomt inzoomen bij velden; knijpen blijft werken. Computers negeren dit. -->
    <meta name="theme-color" content="#FFFFFF" media="(prefers-color-scheme: light)">
    <meta name="theme-color" content="#0F1216" media="(prefers-color-scheme: dark)">
    <meta name="referrer" content="no-referrer">
    <title>ClipCloud</title>
    <link rel="stylesheet" href="style.css?v=<?= filemtime(__DIR__ . '/style.css') ?>">
</head>
<body>

<header class="top">
    <div class="top-left">
        <?php if (cc_behind_portal()): ?>
            <a class="back" href="/" title="Terug naar het portaal">&larr; Invictus</a>
        <?php endif; ?>
        <a class="brand" href="./">
            <svg class="brand-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 8.5a4 4 0 0 1-.5 9.5H7Z"/></svg>
            ClipCloud
        </a>
    </div>
    <?php if ($paired): ?>
        <button class="btn btn-quiet btn-small" id="pairOpen" type="button">
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/></svg>
            <span>Apparaat koppelen</span>
        </button>
    <?php endif; ?>
</header>

<?php if (!$paired): ?>
<!-- ================= Koppelscherm ================= -->
<main class="pair-screen">
    <h1>Koppel dit apparaat</h1>
    <p class="lead">Je berichten zijn alleen te zien op apparaten die je zelf hebt gekoppeld.</p>
    <p class="lead">Open ClipCloud op een gekoppeld apparaat, kies <strong>Apparaat koppelen</strong> en scan de QR-code. Of vul hieronder de code in die je daar ziet.</p>

    <form method="POST" action="./" class="pair-form">
        <label for="pairCode">Koppelcode of pincode</label>
        <input id="pairCode" name="pair_code" inputmode="numeric" autocomplete="one-time-code"
               autofocus required placeholder="123456">
        <button class="btn btn-primary" type="submit">Koppelen</button>
    </form>

    <?php if ($pairError === 'wrong'): ?>
        <p class="notice notice-err" role="alert">Deze code klopt niet of is verlopen. Een koppelcode is 2 minuten geldig; vraag een nieuwe op het gekoppelde apparaat.</p>
    <?php elseif ($pairError === 'locked'): ?>
        <p class="notice notice-err" role="alert">Te veel foute pogingen. Probeer het over <?= max(1, (int) ceil(cc_locked_for() / 60)) ?> minuut opnieuw.</p>
    <?php elseif ($pairError === 'nopin'): ?>
        <p class="notice notice-err" role="alert">Deze code klopt niet of is verlopen.</p>
    <?php endif; ?>

    <?php if (cc_pin() === null): ?>
        <p class="notice notice-info">Eerste apparaat? Er is nog geen pincode ingesteld. Zet <code>CLIPCLOUD_PIN</code> in de omgeving van de frontend-container en koppel dit apparaat daarmee.</p>
    <?php else: ?>
        <p class="hint-text">Eerste apparaat? Gebruik de pincode die bij de server is ingesteld.</p>
    <?php endif; ?>
</main>

<?php else: ?>
<!-- ================= App ================= -->
<main class="layout">

    <section class="compose" aria-labelledby="composeTitle">
        <h2 id="composeTitle" class="visually-hidden">Nieuw bericht</h2>
        <form method="POST" action="./" id="sendForm" class="compose-form">
            <textarea name="message" id="messageInput" aria-label="Bericht"
                      placeholder="Plak een tekst, link, code of foto…" autocomplete="off" spellcheck="false"></textarea>
            <div class="compose-bar">
                <button type="button" class="btn btn-quiet btn-small" id="pasteButton" hidden>
                    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="3" width="8" height="4" rx="1"/><path d="M8 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/></svg>
                    Plakken uit klembord
                </button>
                <button type="button" class="btn btn-quiet btn-small" id="fileButton" hidden>
                    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/></svg>
                    Foto of bestand
                </button>
                <input type="file" id="fileInput" hidden>
                <span class="char-count" id="charCount" aria-live="polite"></span>
            </div>
            <button type="submit" class="btn btn-primary btn-send" id="sendButton">Plaats bericht</button>
            <p class="form-error" id="sendError" role="alert" hidden></p>
        </form>
    </section>

    <section class="latest" id="latest" aria-live="polite" aria-labelledby="latestTitle">
        <h2 id="latestTitle" class="visually-hidden">Laatste bericht</h2>
        <!-- gevuld door app.js -->
    </section>

    <section class="history" aria-labelledby="historyTitle">
        <div class="history-head">
            <h2 id="historyTitle">Eerder</h2>
            <span class="counter" id="counter" title="ClipCloud bewaart de laatste 10 berichten"></span>
        </div>
        <ol class="history-list" id="historyList"></ol>
    </section>

    <?php if ($messages === null): ?>
        <p class="notice notice-err server-down" role="alert">De server is niet bereikbaar, dus je berichten kunnen niet worden geladen. ClipCloud probeert het automatisch opnieuw.</p>
    <?php endif; ?>
</main>

<dialog id="pairDialog" class="pair-dialog" aria-labelledby="pairTitle">
    <form method="dialog" class="dialog-close"><button class="btn btn-quiet btn-small" aria-label="Sluiten">Sluiten</button></form>
    <h2 id="pairTitle">Apparaat koppelen</h2>
    <p>Scan de QR-code met je andere apparaat, of open ClipCloud daar en vul deze code in.</p>
    <div class="pair-qr" id="pairQr"></div>
    <p class="pair-code" id="pairCodeText" aria-live="polite">······</p>
    <p class="hint-text" id="pairExpires"></p>
    <hr>
    <button class="btn btn-quiet btn-small btn-danger" id="unpairButton" type="button">Dit apparaat ontkoppelen</button>
</dialog>

<noscript><p class="notice notice-err">ClipCloud heeft JavaScript nodig om je berichten te tonen.</p></noscript>

<script>
    window.CLIPCLOUD = {
        messages: <?= json_encode($messages ?? [], JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?>,
        max: 10,
        sent: <?= isset($_GET['sent']) ? 'true' : 'false' ?>
    };
</script>
<script src="qrcode.js"></script>
<script src="app.js"></script>
<?php endif; ?>
</body>
</html>
