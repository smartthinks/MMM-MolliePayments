<?php
if (!defined('WP_UNINSTALL_PLUGIN')) { exit; }
delete_option('mmm_mollie_bridge_config');
delete_option('mmm_mollie_bridge_status');
global $wpdb;
foreach (['_transient_mmm_mollie_', '_transient_timeout_mmm_mollie_'] as $prefix) {
    $wpdb->query($wpdb->prepare("DELETE FROM {$wpdb->options} WHERE option_name LIKE %s", $wpdb->esc_like($prefix) . '%'));
}
