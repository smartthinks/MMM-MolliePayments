<?php
/**
 * Plugin Name: MMM-MolliePayments Push Bridge
 * Description: Verified Mollie payment notifications to MagicMirror via a private Pusher channel.
 * Version: 0.1.1
 * Requires at least: 6.2
 * Requires PHP: 8.0
 * License: GPL-2.0-or-later
 */
if (!defined('ABSPATH')) { exit; }
require_once __DIR__ . '/includes/bridge-core.php';

final class MMM_Mollie_Bridge {
    private const OPTION = 'mmm_mollie_bridge_config';
    private const STATUS = 'mmm_mollie_bridge_status';

    private static function defaults(): array {
        return ['enabled' => false, 'app_id' => '', 'key' => '', 'secret' => '', 'cluster' => 'eu',
            'channel' => 'private-mmm-mollie', 'accounts' => [
                'bedrijf-1' => ['enabled' => false, 'name' => '', 'mode' => 'test', 'signing_secret' => ''],
                'bedrijf-2' => ['enabled' => false, 'name' => '', 'mode' => 'test', 'signing_secret' => '']]];
    }

    public static function activate(): void {
        if (get_option(self::OPTION, false) !== false) { return; }
        $config = self::defaults();
        foreach ($config['accounts'] as &$account) { $account['signing_secret'] = wp_generate_password(64, false, false); }
        unset($account);
        add_option(self::OPTION, $config, '', false);
    }

    private static function config(): array { return array_replace_recursive(self::defaults(), (array) get_option(self::OPTION, [])); }

    private static function t(string $key): string {
        static $messages;
        if ($messages === null) {
            $locale = function_exists('determine_locale') ? determine_locale() : get_locale();
            $language = strtolower(substr($locale, 0, 2));
            if (!in_array($language, ['nl', 'en', 'de', 'fr'], true)) { $language = 'en'; }
            $messages = json_decode(file_get_contents(__DIR__ . '/languages/' . $language . '.json'), true) ?: [];
        }
        return $messages[$key] ?? $key;
    }

    public static function routes(): void {
        register_rest_route('mmm-molliepayments/v1', '/payment/(?P<account>bedrijf-[12])', [
            'methods' => 'POST', 'permission_callback' => '__return_true',
            'callback' => [self::class, 'receive']]);
    }

    private static function publish(array $signal, string $source): bool {
        $config = self::config();
        if (empty($config['enabled'])) { return false; }
        try { $request = MMM_Mollie_Bridge_Core::request($config, $signal); }
        catch (Throwable $e) { return false; }
        $response = wp_remote_post($request['url'], [
            'timeout' => 5, 'redirection' => 0, 'sslverify' => true,
            'headers' => ['Content-Type' => 'application/json'], 'body' => $request['body'],
            'limit_response_size' => 2048]);
        $success = !is_wp_error($response) && wp_remote_retrieve_response_code($response) >= 200 && wp_remote_retrieve_response_code($response) < 300;
        update_option(self::STATUS, ['time' => time(), 'ok' => $success, 'source' => $source], false);
        return $success;
    }

    public static function receive(WP_REST_Request $request) {
        $config = self::config();
        $slot = (string) $request['account'];
        $account = $config['accounts'][$slot] ?? null;
        if (empty($config['enabled']) || !$account || empty($account['enabled'])) {
            return new WP_Error('bridge_disabled', self::t('DISABLED'), ['status' => 503]);
        }
        try {
            $signal = MMM_Mollie_Bridge_Core::verify_event($request->get_body(),
                (string) $request->get_header('x-mollie-signature'), $account['signing_secret'], $account['mode']);
        } catch (Throwable $e) {
            $code = $e->getMessage();
            $status = $code === 'invalid_signature' ? 401 : ($code === 'body_too_large' ? 413 : 400);
            return new WP_Error('invalid_mollie_event', self::t('INVALID_EVENT'), ['status' => $status]);
        }
        if ($signal === null) { return new WP_REST_Response(['accepted' => true], 202); }
        $signal['revision'] = hash('sha256', $slot . ':' . $signal['revision']);
        $dedup_key = 'mmm_mollie_' . hash('sha256', $slot . ':' . $signal['revision']);
        if (get_transient($dedup_key)) { return new WP_REST_Response(['accepted' => true], 200); }
        if (!self::publish($signal, 'webhook')) {
            return new WP_Error('push_delivery_failed', self::t('DELIVERY_FAILED'), ['status' => 503]);
        }
        set_transient($dedup_key, true, 7 * DAY_IN_SECONDS);
        return new WP_REST_Response(['accepted' => true], 200);
    }

    public static function menu(): void {
        add_options_page('MMM-MolliePayments', 'MMM-MolliePayments', 'manage_options', 'mmm-molliepayments-bridge', [self::class, 'render']);
    }

    public static function admin_assets(string $hook): void {
        if ($hook === 'settings_page_mmm-molliepayments-bridge') {
            wp_enqueue_script('mmm-mollie-bridge-admin', plugins_url('admin.js', __FILE__), [], '0.1.1', true);
        }
    }

    private static function authorize(string $action): void {
        if (!current_user_can('manage_options')) { wp_die(esc_html(self::t('FORBIDDEN')), '', ['response' => 403]); }
        check_admin_referer($action);
    }

    private static function posted(string $name): string {
        return isset($_POST[$name]) && is_string($_POST[$name]) ? trim(wp_unslash($_POST[$name])) : '';
    }

    private static function redirect(string $notice): void {
        wp_safe_redirect(add_query_arg('mmm_notice', $notice, admin_url('options-general.php?page=mmm-molliepayments-bridge')));
        exit;
    }

    public static function save(): void {
        self::authorize('mmm_mollie_save');
        $config = self::config();
        $config['enabled'] = !empty($_POST['enabled']);
        foreach (['app_id', 'key', 'secret', 'cluster', 'channel'] as $name) { $config[$name] = self::posted($name); }
        foreach (['bedrijf-1', 'bedrijf-2'] as $slot) {
            $account = &$config['accounts'][$slot];
            $account['enabled'] = !empty($_POST[$slot . '_enabled']);
            $account['name'] = substr(sanitize_text_field(self::posted($slot . '_name')), 0, 80);
            $account['mode'] = self::posted($slot . '_mode') === 'live' ? 'live' : 'test';
            $account['signing_secret'] = self::posted($slot . '_signing_secret');
            if (!preg_match('/^[a-zA-Z0-9_-]{32,128}$/D', $account['signing_secret'])) { self::redirect('invalid'); }
            unset($account);
        }
        if ($config['enabled']) {
            try { MMM_Mollie_Bridge_Core::request($config, ['reason' => 'test', 'revision' => str_repeat('0', 32)]); }
            catch (Throwable $e) { self::redirect('invalid'); }
        }
        update_option(self::OPTION, $config, false);
        self::redirect('saved');
    }

    public static function test(): void {
        self::authorize('mmm_mollie_test');
        $sent = self::publish(['reason' => 'test', 'revision' => bin2hex(random_bytes(16))], 'test');
        self::redirect($sent ? 'sent' : 'failed');
    }

    private static function input(string $name, string $value, bool $secret = false): void {
        echo '<input class="regular-text" autocomplete="off" id="' . esc_attr($name) . '" type="' . ($secret ? 'password' : 'text') . '" name="' . esc_attr($name) . '" value="' . esc_attr($value) . '">';
        if ($secret) { echo ' <button type="button" class="button" data-mmm-reveal="' . esc_attr($name) . '" aria-pressed="false">' . esc_html(self::t('SHOW_HIDE')) . '</button>'; }
    }

    public static function render(): void {
        if (!current_user_can('manage_options')) { return; }
        $config = self::config();
        echo '<div class="wrap"><h1>MMM-MolliePayments Push Bridge</h1><p>' . esc_html(self::t('INTRO')) . '</p>';
        $notices = ['saved' => 'SAVED', 'invalid' => 'INVALID_CONFIG', 'sent' => 'TEST_SENT', 'failed' => 'DELIVERY_FAILED'];
        $notice = isset($_GET['mmm_notice']) && is_string($_GET['mmm_notice']) ? $_GET['mmm_notice'] : '';
        if (isset($notices[$notice])) { echo '<div class="notice notice-info"><p>' . esc_html(self::t($notices[$notice])) . '</p></div>'; }
        echo '<form method="post" action="' . esc_url(admin_url('admin-post.php')) . '"><input type="hidden" name="action" value="mmm_mollie_save">';
        wp_nonce_field('mmm_mollie_save');
        echo '<label><input type="checkbox" name="enabled" value="1" ' . checked($config['enabled'], true, false) . '> ' . esc_html(self::t('ENABLE')) . '</label>';
        echo '<h2>Pusher Channels</h2><table class="form-table">';
        foreach (['app_id' => 'APP_ID', 'key' => 'APP_KEY', 'secret' => 'APP_SECRET', 'cluster' => 'CLUSTER', 'channel' => 'CHANNEL'] as $name => $label) {
            echo '<tr><th>' . esc_html(self::t($label)) . '</th><td>';
            self::input($name, $config[$name], $name === 'secret');
            echo '</td></tr>';
        }
        echo '</table><p>' . esc_html(self::t('PRIVATE_ONLY')) . '</p>';
        foreach ($config['accounts'] as $slot => $account) {
            echo '<h2>' . esc_html($slot) . '</h2><table class="form-table"><tr><th>' . esc_html(self::t('ENABLED')) . '</th><td>';
            echo '<input type="checkbox" name="' . esc_attr($slot . '_enabled') . '" value="1" ' . checked($account['enabled'], true, false) . '></td></tr>';
            echo '<tr><th>' . esc_html(self::t('BUSINESS_NAME')) . '</th><td>'; self::input($slot . '_name', $account['name']); echo '</td></tr>';
            echo '<tr><th>' . esc_html(self::t('MODE')) . '</th><td><select name="' . esc_attr($slot . '_mode') . '">';
            foreach (['test', 'live'] as $mode) { echo '<option value="' . $mode . '" ' . selected($account['mode'], $mode, false) . '>' . esc_html($mode) . '</option>'; }
            echo '</select></td></tr><tr><th>' . esc_html(self::t('SIGNING_SECRET')) . '</th><td>';
            self::input($slot . '_signing_secret', $account['signing_secret'], true);
            echo '<p>' . esc_html(self::t('SECRET_HELP')) . '</p></td></tr><tr><th>' . esc_html(self::t('WEBHOOK_URL')) . '</th><td><code>';
            echo esc_html(rest_url('mmm-molliepayments/v1/payment/' . $slot)) . '</code></td></tr></table>';
        }
        echo '<p>' . esc_html(self::t('MOLLIE_HELP')) . '</p>';
        submit_button(self::t('SAVE'));
        echo '</form><h2>' . esc_html(self::t('CONNECTION')) . '</h2><p>' . esc_html(self::t('COPY_HELP')) . '</p>';
        $snippet = ['push' => array_intersect_key($config, array_flip(['key', 'secret', 'cluster', 'channel']))];
        echo '<textarea readonly rows="10" class="large-text code">' . esc_textarea(wp_json_encode($snippet, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES)) . '</textarea>';
        echo '<h2>' . esc_html(self::t('TEST')) . '</h2><p>' . esc_html(self::t('TEST_HELP')) . '</p>';
        echo '<form method="post" action="' . esc_url(admin_url('admin-post.php')) . '"><input type="hidden" name="action" value="mmm_mollie_test">';
        wp_nonce_field('mmm_mollie_test'); submit_button(self::t('SEND_TEST'), 'secondary'); echo '</form>';
        $status = get_option(self::STATUS, []);
        if (!empty($status['time'])) {
            echo '<p>' . esc_html(self::t('LAST_SIGNAL')) . ': ' . esc_html(wp_date('Y-m-d H:i:s', $status['time'])) . ' — ' . esc_html(self::t(!empty($status['ok']) ? 'SENT' : 'DELIVERY_FAILED')) . '</p>';
        }
        echo '</div>';
    }
}

register_activation_hook(__FILE__, [MMM_Mollie_Bridge::class, 'activate']);
add_action('rest_api_init', [MMM_Mollie_Bridge::class, 'routes']);
add_action('admin_menu', [MMM_Mollie_Bridge::class, 'menu']);
add_action('admin_enqueue_scripts', [MMM_Mollie_Bridge::class, 'admin_assets']);
add_action('admin_post_mmm_mollie_save', [MMM_Mollie_Bridge::class, 'save']);
add_action('admin_post_mmm_mollie_test', [MMM_Mollie_Bridge::class, 'test']);
