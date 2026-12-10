<?php
require __DIR__ . '/auth.php';

header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: no-store');

function respond(int $status, array $body): void {
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

if (!cc_is_paired()) {
    respond(401, ['error' => 'Dit apparaat is niet gekoppeld.']);
}

$action = $_GET['action'] ?? '';
$method = $_SERVER['REQUEST_METHOD'];

if ($action === 'list' && $method === 'GET') {
    $messages = cc_messages();
    if ($messages === null) {
        respond(502, ['error' => 'De server is niet bereikbaar.']);
    }
    respond(200, ['messages' => $messages]);
}

if ($action === 'send' && $method === 'POST') {
    $text = (string) ($_POST['message'] ?? '');
    if (trim($text) === '') {
        respond(400, ['error' => 'Het bericht is leeg.']);
    }
    if (!cc_send($text)) {
        respond(502, ['error' => 'De server is niet bereikbaar, dus het bericht is niet opgeslagen.']);
    }
    respond(200, ['messages' => cc_messages() ?? []]);
}

if ($action === 'upload' && $method === 'POST') {
    $file = $_FILES['file'] ?? null;
    // Groter dan post_max_size: PHP gooit dan alles weg en $_FILES is leeg
    if ($file === null && (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 0) {
        respond(413, ['error' => 'Het bestand is te groot (maximaal 10 MB).']);
    }
    if ($file === null || is_array($file['error'])) {
        respond(400, ['error' => 'Er is geen bestand ontvangen.']);
    }
    if (in_array($file['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true) || $file['size'] > CC_MAX_FILE) {
        respond(413, ['error' => 'Het bestand is te groot (maximaal 10 MB).']);
    }
    if ($file['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($file['tmp_name'])) {
        respond(400, ['error' => 'Uploaden lukte niet. Probeer het opnieuw.']);
    }
    if ($file['size'] === 0) {
        respond(400, ['error' => 'Het bestand is leeg.']);
    }
    // Type bepalen aan de hand van de inhoud, niet wat de browser zegt
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($file['tmp_name']) ?: 'application/octet-stream';
    if (!cc_send_file($file['tmp_name'], (string) $file['name'], $mime)) {
        respond(502, ['error' => 'De server is niet bereikbaar, dus het bestand is niet opgeslagen.']);
    }
    respond(200, ['messages' => cc_messages() ?? []]);
}

if ($action === 'file' && $method === 'GET') {
    $id = filter_var($_GET['id'] ?? '', FILTER_VALIDATE_INT, ['options' => ['min_range' => 0]]);
    $meta = null;
    foreach ($id === false ? [] : (cc_messages() ?? []) as $m) {
        if (($m['id'] ?? null) === $id && ($m['type'] ?? '') === 'file') {
            $meta = $m;
        }
    }
    $data = $meta ? cc_file($id) : null;
    if ($data === null) {
        respond(404, ['error' => 'Dit bestand is er niet meer.']);
    }

    $mime = (string) ($meta['mime'] ?? 'application/octet-stream');
    $inline = in_array($mime, CC_INLINE_TYPES, true) && !isset($_GET['download']);
    if (in_array($mime, CC_RISKY_TYPES, true) || str_starts_with($mime, 'multipart/')) {
        $mime = 'application/octet-stream';
    }
    $name = (string) ($meta['name'] ?? 'bestand');
    $ascii = preg_replace('/[^\x20-\x7E]|["\\\\]/', '_', $name);

    header('Content-Type: ' . $mime);
    header('Content-Length: ' . strlen($data));
    header('Content-Disposition: ' . ($inline ? 'inline' : 'attachment')
        . '; filename="' . $ascii . '"; filename*=UTF-8\'\'' . rawurlencode($name));
    header('X-Content-Type-Options: nosniff');
    header('Content-Security-Policy: sandbox; default-src \'none\'; img-src \'self\'; style-src \'unsafe-inline\'');
    // Een id wordt nooit hergebruikt, dus de inhoud verandert nooit
    header('Cache-Control: private, max-age=31536000, immutable');
    echo $data;
    exit;
}

if ($action === 'pair-code' && $method === 'GET') {
    $pair = cc_current_pair_code();
    respond(200, [
        'code'      => $pair['code'],
        'expiresIn' => $pair['expiresIn'],
        'url'       => cc_base_url() . '?code=' . $pair['code'],
    ]);
}

if ($action === 'unpair' && $method === 'POST') {
    cc_unpair_this_device();
    respond(200, ['ok' => true]);
}

respond(404, ['error' => 'Onbekende actie.']);
