<?php
declare(strict_types=1);

if (!defined('ABSPATH')) { exit; }

final class MMM_Mollie_Bridge_Core {
    public static function verify_event(string $body, string $signature, string $secret, string $mode, int $now = 0): ?array {
        if (strlen($body) > 262144) { throw new RuntimeException('body_too_large'); }
        if (strlen($secret) < 32 || !in_array($mode, ['test', 'live'], true)) { throw new RuntimeException('not_configured'); }
        if (!preg_match('/^sha256=([a-f0-9]{64})$/iD', trim($signature), $match) ||
            !hash_equals(hash_hmac('sha256', $body, $secret), strtolower($match[1]))) {
            throw new RuntimeException('invalid_signature');
        }
        try { $event = json_decode($body, true, 32, JSON_THROW_ON_ERROR); }
        catch (Throwable $e) { throw new RuntimeException('invalid_json'); }
        if (!is_array($event) || ($event['resource'] ?? '') !== 'event') { throw new RuntimeException('invalid_event'); }
        $type = $event['type'] ?? '';
        if (!in_array($type, ['payment.paid', 'hook.ping'], true)) { return null; }
        $id = $event['id'] ?? '';
        if (!is_string($id) || !preg_match('/^event_[a-zA-Z0-9]{1,100}$/D', $id)) {
            throw new RuntimeException('invalid_event');
        }
        $created = is_string($event['createdAt'] ?? null) ? strtotime($event['createdAt']) : false;
        $now = $now ?: time();
        if ($created === false || $created > $now + 300 || $created < $now - 604800) { throw new RuntimeException('expired_event'); }
        // A signed reachability test has no payment snapshot or financial effect.
        if ($type === 'hook.ping') {
            return ['revision' => hash('sha256', $id . ':hook.ping'), 'reason' => 'test'];
        }
        $payment_id = $event['entityId'] ?? '';
        if (!is_string($payment_id) || !preg_match('/^tr_[a-zA-Z0-9]{1,100}$/D', $payment_id)) {
            throw new RuntimeException('invalid_event');
        }
        // Require snapshot mode: verify the event and embedded entity agree before signaling.
        $entity = $event['_embedded']['entity'] ?? null;
        if (!is_array($entity) || ($entity['id'] ?? '') !== $payment_id || ($entity['status'] ?? '') !== 'paid' ||
            !in_array($entity['mode'] ?? '', ['test', 'live'], true)) { throw new RuntimeException('snapshot_required'); }
        if ($entity['mode'] !== $mode) { return null; }
        return ['revision' => hash('sha256', $id . ':' . $mode), 'reason' => 'payment'];
    }

    public static function request(array $config, array $signal, int $now = 0): array {
        $app_id = (string) ($config['app_id'] ?? '');
        $key = (string) ($config['key'] ?? '');
        $secret = (string) ($config['secret'] ?? '');
        $cluster = (string) ($config['cluster'] ?? '');
        $channel = (string) ($config['channel'] ?? '');
        if (!preg_match('/^[0-9]{1,20}$/D', $app_id) || !preg_match('/^[a-zA-Z0-9]{8,80}$/D', $key) ||
            !preg_match('/^[a-zA-Z0-9]{16,128}$/D', $secret) || !preg_match('/^[a-z0-9-]{2,12}$/D', $cluster) ||
            !preg_match('/^private-[a-zA-Z0-9_-]{1,100}$/D', $channel)) { throw new RuntimeException('invalid_push_config'); }
        if (!in_array($signal['reason'] ?? '', ['payment', 'test'], true) ||
            !preg_match('/^[a-f0-9]{32,64}$/D', (string) ($signal['revision'] ?? ''))) { throw new RuntimeException('invalid_signal'); }
        // Only a change signal leaves WordPress; never forward a Mollie payload or customer data.
        $data = ['revision' => $signal['revision'], 'reason' => $signal['reason']];
        $body = json_encode(['name' => 'mollie-changed', 'channels' => [$channel],
            'data' => json_encode($data, JSON_THROW_ON_ERROR)], JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES);
        $path = '/apps/' . $app_id . '/events';
        $query = ['auth_key' => $key, 'auth_timestamp' => (string) ($now ?: time()), 'auth_version' => '1.0', 'body_md5' => md5($body)];
        ksort($query);
        $encoded = http_build_query($query, '', '&', PHP_QUERY_RFC3986);
        $signature = hash_hmac('sha256', "POST\n" . $path . "\n" . $encoded, $secret);
        return ['url' => 'https://api-' . $cluster . '.pusher.com' . $path . '?' . $encoded . '&auth_signature=' . $signature,
            'body' => $body];
    }
}
