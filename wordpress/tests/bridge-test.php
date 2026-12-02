<?php
declare(strict_types=1);
define('ABSPATH', '/test/');
define('DAY_IN_SECONDS', 86400);
$options = []; $transients = []; $requests = []; $hooks = []; $allowed = true; $nonce_ok = true; $delivery_ok = true;
function check($condition, string $message): void { if (!$condition) { throw new RuntimeException($message); } }
function get_option($key, $default = false) { global $options; return $options[$key] ?? $default; }
function add_option($key, $value, $deprecated = '', $autoload = false) { global $options; $options[$key] = $value; return true; }
function update_option($key, $value, $autoload = false) { global $options; $options[$key] = $value; return true; }
function get_transient($key) { global $transients; return $transients[$key] ?? false; }
function set_transient($key, $value, $ttl) { global $transients; $transients[$key] = $value; }
function wp_generate_password($length, $special = true, $extra = false) { return substr(str_repeat('abcdefghijklmnop0123456789', 10), 0, $length); }
function register_activation_hook($file, $callback) {}
function add_action($name, $callback) { global $hooks; $hooks[$name] = $callback; }
function current_user_can($permission) { global $allowed; return $allowed && $permission === 'manage_options'; }
function check_admin_referer($action) { global $nonce_ok; if (!$nonce_ok) { throw new RuntimeException('nonce denied'); } }
function wp_die($message, $title = '', $args = []) { throw new RuntimeException('access denied'); }
function determine_locale() { return 'nl_NL'; }
function wp_unslash($value) { return $value; }
function sanitize_text_field($value) { return strip_tags($value); }
function admin_url($path) { return 'https://example.test/wp-admin/' . $path; }
function add_query_arg($key, $value, $url) { return $url . '&' . $key . '=' . $value; }
function wp_safe_redirect($url) { throw new RuntimeException('redirect:' . $url); }
function wp_remote_post($url, $args) { global $requests, $delivery_ok; $requests[] = ['url' => $url, 'args' => $args]; return ['response' => ['code' => $delivery_ok ? 200 : 503]]; }
function wp_remote_retrieve_response_code($response) { return $response['response']['code']; }
function is_wp_error($value) { return $value instanceof WP_Error; }
function esc_html($text) { return htmlspecialchars((string) $text, ENT_QUOTES); }
function esc_attr($text) { return esc_html($text); }
function esc_textarea($text) { return esc_html($text); }
function esc_url($text) { return esc_html($text); }
function checked($a, $b, $echo = true) { return $a === $b ? 'checked' : ''; }
function selected($a, $b, $echo = true) { return $a === $b ? 'selected' : ''; }
function wp_nonce_field($action) { echo '<input name="nonce" value="test">'; }
function submit_button($label, $type = '') { echo '<button>' . esc_html($label) . '</button>'; }
function wp_json_encode($value, $flags = 0) { return json_encode($value, $flags); }
function rest_url($path) { return 'https://example.test/wp-json/' . $path; }
function wp_date($format, $time) { return gmdate($format, $time); }
class WP_Error { public $code; public $data; function __construct($code, $message, $data) { $this->code = $code; $this->data = $data; } }
class WP_REST_Response { public $data; public $status; function __construct($data, $status) { $this->data = $data; $this->status = $status; } }
class WP_REST_Request implements ArrayAccess {
    private $body; private $signature; private $slot;
    function __construct($body, $signature, $slot = 'bedrijf-1') { $this->body = $body; $this->signature = $signature; $this->slot = $slot; }
    function get_body() { return $this->body; }
    function get_header($name) { return $this->signature; }
    public function offsetExists(mixed $offset): bool { return $offset === 'account'; }
    public function offsetGet(mixed $offset): mixed { return $this->slot; }
    public function offsetSet(mixed $offset, mixed $value): void {}
    public function offsetUnset(mixed $offset): void {}
}
require __DIR__ . '/../mmm-molliepayments-bridge/mmm-molliepayments-bridge.php';
$passed = [];
function scenario(string $name, callable $fn): void { global $passed; $fn(); $passed[] = $name; }
function event_data(string $id = 'event_123'): array { return ['resource' => 'event', 'id' => $id,
    'type' => 'payment.paid', 'entityId' => 'tr_123', 'createdAt' => gmdate('c'),
    '_embedded' => ['entity' => ['id' => 'tr_123', 'status' => 'paid', 'mode' => 'test',
        'description' => 'PRIVATE CUSTOMER', 'amount' => ['currency' => 'EUR', 'value' => '915.00']]]]; }
function signed_request(array $event, string $slot = 'bedrijf-1'): WP_REST_Request {
    global $options; $body = json_encode($event); $secret = $options['mmm_mollie_bridge_config']['accounts'][$slot]['signing_secret'];
    return new WP_REST_Request($body, 'sha256=' . hash_hmac('sha256', $body, $secret), $slot);
}
MMM_Mollie_Bridge::activate();
scenario('activation leaves receiver disabled and generates signing secrets', function () use (&$options) {
    check(!$options['mmm_mollie_bridge_config']['enabled'], 'must start disabled');
    check(strlen($options['mmm_mollie_bridge_config']['accounts']['bedrijf-1']['signing_secret']) >= 32, 'missing secret');
    $result = MMM_Mollie_Bridge::receive(signed_request(event_data()));
    check($result instanceof WP_Error && $result->data['status'] === 503, 'disabled receiver accepted');
});
$options['mmm_mollie_bridge_config'] = array_replace($options['mmm_mollie_bridge_config'], [
    'enabled' => true, 'app_id' => '123', 'key' => 'publickey12345678', 'secret' => 'privatesecret1234567890',
    'cluster' => 'eu', 'channel' => 'private-mmm-mollie']);
foreach ($options['mmm_mollie_bridge_config']['accounts'] as &$account) { $account['enabled'] = true; } unset($account);
scenario('valid signature delivers only a change signal using verified HTTPS without redirects', function () use (&$requests) {
    $result = MMM_Mollie_Bridge::receive(signed_request(event_data()));
    check($result->status === 200 && count($requests) === 1, 'delivery missing');
    check($requests[0]['args']['sslverify'] === true && $requests[0]['args']['redirection'] === 0, 'transport weakened');
    check(strpos($requests[0]['args']['body'], 'PRIVATE CUSTOMER') === false, 'customer leak');
    check(strpos($requests[0]['args']['body'], '915.00') === false, 'amount leak');
    check(strpos($requests[0]['args']['body'], 'tr_123') === false, 'payment ID leak');
    parse_str(parse_url($requests[0]['url'], PHP_URL_QUERY), $query);
    $signature = $query['auth_signature']; unset($query['auth_signature']); ksort($query);
    $expected = hash_hmac('sha256', "POST\n/apps/123/events\n" . http_build_query($query, '', '&', PHP_QUERY_RFC3986), 'privatesecret1234567890');
    check(hash_equals($expected, $signature), 'Pusher signature mismatch');
});
scenario('repeated webhook is idempotent', function () use (&$requests) {
    $result = MMM_Mollie_Bridge::receive(signed_request(event_data()));
    check($result->status === 200 && count($requests) === 1, 'duplicate was delivered');
});
scenario('forged signature and tampered body are rejected before publishing', function () use (&$requests) {
    $bad = MMM_Mollie_Bridge::receive(new WP_REST_Request(json_encode(event_data()), 'sha256=' . str_repeat('0', 64)));
    check($bad instanceof WP_Error && $bad->data['status'] === 401, 'forged event accepted');
    $body = json_encode(event_data('event_Tampered'));
    $secret = get_option('mmm_mollie_bridge_config')['accounts']['bedrijf-1']['signing_secret'];
    $bad = MMM_Mollie_Bridge::receive(new WP_REST_Request($body . ' ', 'sha256=' . hash_hmac('sha256', $body, $secret)));
    check($bad instanceof WP_Error && $bad->data['status'] === 401 && count($requests) === 1, 'tampered event accepted');
});
scenario('wrong mode, unpaid events and ancient events do not produce a payment signal', function () use (&$requests) {
    $event = event_data('event_Live'); $event['_embedded']['entity']['mode'] = 'live';
    check(MMM_Mollie_Bridge::receive(signed_request($event))->status === 202, 'wrong mode accepted');
    $event = event_data('event_Failed'); $event['type'] = 'payment.failed';
    check(MMM_Mollie_Bridge::receive(signed_request($event))->status === 202, 'failed event signaled');
    $event = event_data('event_Expired'); $event['createdAt'] = '2000-01-01T00:00:00Z';
    check(MMM_Mollie_Bridge::receive(signed_request($event)) instanceof WP_Error, 'ancient replay accepted');
    check(count($requests) === 1, 'unexpected extra publish');
});
scenario('failed delivery returns retryable status and does not poison duplicate cache', function () use (&$delivery_ok, &$requests) {
    $delivery_ok = false;
    $result = MMM_Mollie_Bridge::receive(signed_request(event_data('event_Retry')));
    check($result instanceof WP_Error && $result->data['status'] === 503, 'must tell Mollie to retry');
    $delivery_ok = true;
    check(MMM_Mollie_Bridge::receive(signed_request(event_data('event_Retry')))->status === 200, 'retry failed');
    check(count($requests) === 3, 'incorrect retry count');
});
scenario('body limit, snapshot validation and fixed destination prevent oversized or malformed signals', function () {
    $result = MMM_Mollie_Bridge::receive(new WP_REST_Request(str_repeat('x', 262145), ''));
    check($result instanceof WP_Error && $result->data['status'] === 413, 'body limit not enforced');
    $event = event_data('event_Simple'); unset($event['_embedded']);
    check(MMM_Mollie_Bridge::receive(signed_request($event)) instanceof WP_Error, 'missing snapshot accepted');
    try { MMM_Mollie_Bridge_Core::request(['app_id' => '1', 'key' => 'publickey12345678', 'secret' => str_repeat('x', 32),
        'channel' => 'private-test', 'cluster' => 'evil.example'], ['reason' => 'test', 'revision' => str_repeat('a', 32)]); }
    catch (RuntimeException $e) { return; }
    throw new RuntimeException('arbitrary HTTP destination accepted');
});
scenario('admin endpoints require capability and nonce; public users cannot render configuration', function () use (&$allowed, &$nonce_ok) {
    $allowed = false;
    ob_start(); MMM_Mollie_Bridge::render(); $output = ob_get_clean(); check($output === '', 'public config leak');
    try { MMM_Mollie_Bridge::test(); throw new RuntimeException('test allowed'); }
    catch (RuntimeException $e) { check($e->getMessage() === 'access denied', 'access gate failed'); }
    $allowed = true; $nonce_ok = false;
    try { MMM_Mollie_Bridge::test(); throw new RuntimeException('nonce bypass'); }
    catch (RuntimeException $e) { check($e->getMessage() === 'nonce denied', 'nonce gate failed'); }
    $nonce_ok = true;
});
scenario('admin connection test sends no payment and settings are escaped', function () use (&$requests, &$options) {
    try { MMM_Mollie_Bridge::test(); } catch (RuntimeException $e) { check(strpos($e->getMessage(), 'redirect:') === 0, 'test redirect failed'); }
    $last = json_decode($requests[count($requests) - 1]['args']['body'], true);
    check(json_decode($last['data'], true)['reason'] === 'test', 'not a harmless test');
    $options['mmm_mollie_bridge_config']['accounts']['bedrijf-1']['name'] = '"><script>alert(1)</script>';
    ob_start(); MMM_Mollie_Bridge::render(); $html = ob_get_clean();
    check(strpos($html, '<script>') === false, 'admin HTML injection');
    check(strpos($html, 'payment/bedrijf-1') !== false, 'webhook URL missing');
});
scenario('signed hook ping triggers only a deduplicated animation test without a payment snapshot', function () use (&$requests) {
    $ping = ['resource' => 'event', 'id' => 'event_Ping', 'type' => 'hook.ping', 'createdAt' => gmdate('c')];
    $before = count($requests);
    check(MMM_Mollie_Bridge::receive(signed_request($ping, 'bedrijf-2'))->status === 200, 'ping rejected');
    $data = json_decode($requests[$before]['args']['body'], true);
    check(json_decode($data['data'], true)['reason'] === 'test', 'ping became payment');
    check(MMM_Mollie_Bridge::receive(signed_request($ping, 'bedrijf-2'))->status === 200 && count($requests) === $before + 1, 'duplicate ping sent');
    $bad = MMM_Mollie_Bridge::receive(new WP_REST_Request(json_encode($ping), '', 'bedrijf-2'));
    check($bad instanceof WP_Error && $bad->data['status'] === 401, 'unsigned ping accepted');
    $ping['id'] = 'event_OldPing'; $ping['createdAt'] = '2000-01-01T00:00:00Z';
    check(MMM_Mollie_Bridge::receive(signed_request($ping)) instanceof WP_Error, 'expired ping accepted');
    check(count($requests) === $before + 1, 'invalid ping published');
});
echo json_encode(['passed' => count($passed), 'tests' => $passed], JSON_PRETTY_PRINT);
