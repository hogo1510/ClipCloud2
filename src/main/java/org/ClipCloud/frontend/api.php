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
