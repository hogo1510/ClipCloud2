<?php
/*
 * Koppelen van apparaten, zonder accounts.
 *
 * - Het eerste apparaat koppel je met de pincode uit de env var CLIPCLOUD_PIN.
 * - Een gekoppeld apparaat kan een tijdelijke koppelcode (6 cijfers, 2 minuten geldig)
 *   en een QR-code tonen om een volgend apparaat te koppelen.
 * - Een gekoppeld apparaat krijgt een ondertekende cookie die een jaar geldig is.
 *   Alle apparaten ontkoppelen = CLIPCLOUD_SECRET veranderen (of het geheime bestand weggooien).
 */

date_default_timezone_set('Europe/Amsterdam');

const CC_COOKIE = 'cc_device';
const CC_COOKIE_DAYS = 365;
const CC_PAIR_WINDOW = 120;     // seconden dat een koppelcode geldig is
const CC_MAX_FAILS = 5;         // foute pogingen voordat er even een pauze volgt
const CC_LOCK_SECONDS = 60;

function cc_backend_url(): string {
    return getenv('BACKEND_URL') ?: 'http://localhost:8000';
}

function cc_pin(): ?string {
    $pin = trim((string) getenv('CLIPCLOUD_PIN'));
    return $pin === '' ? null : $pin;
}

/** Geheime sleutel om cookies en koppelcodes te ondertekenen. */
function cc_secret(): string {
    $env = getenv('CLIPCLOUD_SECRET');
    if ($env !== false && strlen($env) >= 16) {
        return $env;
    }
    // Geen env var: één keer een willekeurige sleutel maken en bewaren
    $file = sys_get_temp_dir() . '/clipcloud-secret';
    $secret = @file_get_contents($file);
    if ($secret === false || strlen($secret) < 32) {
        $secret = bin2hex(random_bytes(32));
        @file_put_contents($file, $secret, LOCK_EX);
        @chmod($file, 0600);
    }
    return $secret;
}

function cc_b64(string $s): string {
    return rtrim(strtr(base64_encode($s), '+/', '-_'), '=');
}

function cc_is_https(): bool {
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
}

function cc_is_paired(): bool {
    $cookie = $_COOKIE[CC_COOKIE] ?? '';
    $parts = explode('.', $cookie);
    if (count($parts) !== 2) {
        return false;
    }
    [$payload, $sig] = $parts;
    return hash_equals(cc_b64(hash_hmac('sha256', $payload, cc_secret(), true)), $sig);
}

function cc_pair_this_device(): void {
    $payload = cc_b64(random_bytes(12)) . '-' . time();
    $value = $payload . '.' . cc_b64(hash_hmac('sha256', $payload, cc_secret(), true));
    setcookie(CC_COOKIE, $value, [
        'expires'  => time() + CC_COOKIE_DAYS * 86400,
        'path'     => '/',
        'secure'   => cc_is_https(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    $_COOKIE[CC_COOKIE] = $value;
}

function cc_unpair_this_device(): void {
    setcookie(CC_COOKIE, '', ['expires' => 1, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax']);
    unset($_COOKIE[CC_COOKIE]);
}

/** Tijdelijke koppelcode voor een bepaald tijdvak. */
function cc_pair_code(int $window): string {
    $h = hash_hmac('sha256', 'pair:' . $window, cc_secret());
    return str_pad((string) (hexdec(substr($h, 0, 8)) % 1000000), 6, '0', STR_PAD_LEFT);
}

function cc_current_pair_code(): array {
    $window = intdiv(time(), CC_PAIR_WINDOW);
    return [
        'code'      => cc_pair_code($window),
        'expiresIn' => ($window + 1) * CC_PAIR_WINDOW - time(),
    ];
}

/* ---------- pogingen beperken ---------- */

function cc_fail_file(): string {
    $ip = $_SERVER['REMOTE_ADDR'] ?? 'onbekend';
    return sys_get_temp_dir() . '/clipcloud-fails-' . hash('sha256', $ip);
}

function cc_locked_for(): int {
    $data = json_decode((string) @file_get_contents(cc_fail_file()), true);
    if (!$data || ($data['count'] ?? 0) < CC_MAX_FAILS) {
        return 0;
    }
    return max(0, ($data['last'] + CC_LOCK_SECONDS) - time());
}

function cc_register_fail(): void {
    $file = cc_fail_file();
    $data = json_decode((string) @file_get_contents($file), true) ?: ['count' => 0, 'last' => 0];
    if ($data['count'] >= CC_MAX_FAILS && time() - $data['last'] >= CC_LOCK_SECONDS) {
        $data['count'] = 0; // pauze voorbij, opnieuw beginnen
    }
    $data['count']++;
    $data['last'] = time();
    @file_put_contents($file, json_encode($data), LOCK_EX);
}

/**
 * Probeert te koppelen met een pincode of koppelcode.
 * Geeft 'ok', 'wrong', 'locked' of 'nopin' terug.
 */
function cc_try_pair(string $code): string {
    if (cc_locked_for() > 0) {
        return 'locked';
    }
    $code = preg_replace('/\s+/', '', $code);
    $window = intdiv(time(), CC_PAIR_WINDOW);

    $valid = false;
    $pin = cc_pin();
    if ($pin !== null && hash_equals($pin, $code)) {
        $valid = true;
    }
    // huidige en vorige koppelcode (zodat een code vlak voor de wissel nog werkt)
    foreach ([$window, $window - 1] as $w) {
        if (hash_equals(cc_pair_code($w), $code)) {
            $valid = true;
        }
    }

    if ($valid) {
        @unlink(cc_fail_file());
        cc_pair_this_device();
        return 'ok';
    }
    cc_register_fail();
    if ($pin === null) {
        return 'nopin';
    }
    return cc_locked_for() > 0 ? 'locked' : 'wrong';
}

/** Draait ClipCloud in een submap (bijv. /clipcloud/ achter het Invictus-portaal)? */
function cc_behind_portal(): bool {
    $dir = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/')), '/');
    return $dir !== '';
}

/** Basisadres van deze site, voor de koppel-link in de QR-code. */
function cc_base_url(): string {
    $scheme = cc_is_https() ? 'https' : 'http';
    $host = $_SERVER['HTTP_HOST'] ?? 'localhost';
    $dir = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/')), '/');
    return $scheme . '://' . $host . $dir . '/';
}

/* ---------- backend ---------- */

function cc_backend(string $path, string $method = 'GET', ?string $body = null) {
    $opts = ['http' => ['method' => $method, 'ignore_errors' => true, 'timeout' => 5]];
    if ($body !== null) {
        $opts['http']['header'] = "Content-Type: text/plain; charset=UTF-8\r\n";
        $opts['http']['content'] = $body;
    }
    return @file_get_contents(cc_backend_url() . $path, false, stream_context_create($opts));
}

/** Laatste berichten (nieuwste eerst), of null als de backend onbereikbaar is. */
function cc_messages(): ?array {
    $raw = cc_backend('/get');
    if ($raw === false) {
        return null;
    }
    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

function cc_send(string $text): bool {
    return cc_backend('/post', 'POST', $text) !== false;
}

/* ---------- bestanden ---------- */

const CC_MAX_FILE = 10 * 1024 * 1024; // gelijk aan Save2File.MAX_BESTAND

/** Afbeeldingen die de browser veilig in de pagina mag tonen (geen SVG: dat kan code bevatten). */
const CC_INLINE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif'];

/** Types die nooit met hun echte type worden uitgeleverd, omdat een browser ze als pagina kan uitvoeren. */
const CC_RISKY_TYPES = ['text/html', 'image/svg+xml', 'application/xhtml+xml', 'text/xml',
                        'application/xml', 'text/javascript', 'application/javascript'];

/** Stuurt een geüpload bestand naar de backend. */
function cc_send_file(string $path, string $name, string $mime): bool {
    $data = @file_get_contents($path);
    if ($data === false) {
        return false;
    }
    $url = cc_backend_url() . '/upload?' . http_build_query(['name' => $name, 'mime' => $mime]);
    $ctx = stream_context_create(['http' => [
        'method'        => 'POST',
        'header'        => "Content-Type: application/octet-stream\r\n",
        'content'       => $data,
        'ignore_errors' => true,
        'timeout'       => 30,
    ]]);
    $res = @file_get_contents($url, false, $ctx);
    return $res !== false && cc_status($http_response_header ?? []) === 200;
}

/** De bytes van bestand-bericht $id, of null. */
function cc_file(int $id): ?string {
    $ctx = stream_context_create(['http' => ['ignore_errors' => true, 'timeout' => 30]]);
    $data = @file_get_contents(cc_backend_url() . '/file?id=' . $id, false, $ctx);
    return ($data !== false && cc_status($http_response_header ?? []) === 200) ? $data : null;
}

function cc_status(array $headers): int {
    return preg_match('#^HTTP/\S+\s+(\d{3})#', $headers[0] ?? '', $m) ? (int) $m[1] : 0;
}
