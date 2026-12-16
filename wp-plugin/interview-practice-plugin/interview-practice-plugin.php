<?php
/**
 * Plugin Name: Interview Practice App
 * Description: 音声読み上げ・AI添削コピー・URL共有に対応したクライアント完結型の面接練習Webアプリ（Shadow DOM隔離版）
 * Version: 0.1.0
 * Requires at least: 6.0
 * Requires PHP: 8.0
 * Author: Interview Practice Team
 * License: GPL-2.0-or-later
 */

declare(strict_types=1);

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'INTERVIEW_APP_PLUGIN_DIR', plugin_dir_path( __FILE__ ) );
define( 'INTERVIEW_APP_PLUGIN_URL', plugin_dir_url( __FILE__ ) );

// === DEBUG LOG BLOCK: BEGIN ===
define( 'INTERVIEW_APP_DEBUG', true );

/**
 * 開発用デバッグログを log/debug_log_YYYYMMDD_HHMMSS.txt に追記する。
 *
 * @param string $category ログ分類
 * @param string $message  メッセージ
 * @param array  $context  補足データ
 */
function interview_app_debug_log( string $category, string $message, array $context = [] ): void {
	if ( ! INTERVIEW_APP_DEBUG ) {
		return;
	}

	static $log_file = null;
	if ( $log_file === null ) {
		$log_dir = INTERVIEW_APP_PLUGIN_DIR . 'log';
		if ( ! is_dir( $log_dir ) ) {
			@wp_mkdir_p( $log_dir );
		}
		$timestamp = gmdate( 'Ymd_His' );
		$log_file  = $log_dir . '/debug_log_' . $timestamp . '.txt';
	}

	$detail = ! empty( $context ) ? ' | ' . wp_json_encode( $context, JSON_UNESCAPED_UNICODE ) : '';
	$line   = sprintf( "[%s] [%s] %s%s\n", gmdate( 'c' ), $category, $message, $detail );
	@file_put_contents( $log_file, $line, FILE_APPEND | LOCK_EX );
}
// === DEBUG LOG BLOCK: END ===

/**
 * 文字列属性を "true" / "false" に正規化する。
 */
function interview_app_normalize_bool( mixed $value, bool $default ): string {
	if ( is_bool( $value ) ) {
		return $value ? 'true' : 'false';
	}
	$normalized = strtolower( trim( (string) $value ) );
	if ( in_array( $normalized, [ 'true', '1', 'yes', 'on' ], true ) ) {
		return 'true';
	}
	if ( in_array( $normalized, [ 'false', '0', 'no', 'off' ], true ) ) {
		return 'false';
	}
	return $default ? 'true' : 'false';
}

/**
 * ショートコード [interview_practice] の登録とアセット遅延読み込み。
 *
 * @param array<string, mixed>|string $atts ショートコード属性
 */
function interview_app_render_shortcode( array|string $atts = [] ): string {
	$atts = shortcode_atts(
		[
			'preset'               => 'default',
			'allow_edit'           => 'true',
			'allow_bulk_import'    => 'true',
			'allow_share'          => 'true',
			'allow_export'         => 'true',
			'allow_ai_copy'        => 'true',
			'default_thinking_sec' => '0',
		],
		is_array( $atts ) ? $atts : [],
		'interview_practice'
	);

	// 1. ビルド済みアセットの読み込み（ショートコードが存在するページのみ）
	$js_path = INTERVIEW_APP_PLUGIN_DIR . 'assets/index.js';
	$js_url  = INTERVIEW_APP_PLUGIN_URL . 'assets/index.js';

	if ( file_exists( $js_path ) ) {
		wp_enqueue_script(
			'interview-practice-app-js',
			$js_url,
			[],
			(string) filemtime( $js_path ),
			true // フッター出力
		);
	} else {
		interview_app_debug_log( 'Assets', 'Missing assets/index.js', [ 'path' => $js_path ] );
		return '<div class="interview-app-error">面接練習アプリのアセット（assets/index.js）が見つかりません。ビルドを実行してください。</div>';
	}

	// Shadow DOM へ ?inline でCSSを埋め込む構成のため、index.css がある場合のみ任意ロード
	$css_path = INTERVIEW_APP_PLUGIN_DIR . 'assets/index.css';
	if ( file_exists( $css_path ) ) {
		wp_enqueue_style(
			'interview-practice-app-css',
			INTERVIEW_APP_PLUGIN_URL . 'assets/index.css',
			[],
			(string) filemtime( $css_path )
		);
	}

	// 2. 記事別プリセットJSONの安全な解決（英数字・ハイフン・アンダースコアのみ許可）
	$preset_key  = preg_replace( '/[^a-zA-Z0-9_-]/', '', (string) $atts['preset'] );
	$preset_key  = $preset_key !== '' ? $preset_key : 'default';
	$preset_file = INTERVIEW_APP_PLUGIN_DIR . 'presets/' . $preset_key . '.json';
	$preset_url  = '';

	if ( file_exists( $preset_file ) ) {
		$preset_url = add_query_arg(
			'v',
			(string) filemtime( $preset_file ),
			INTERVIEW_APP_PLUGIN_URL . 'presets/' . $preset_key . '.json'
		);
	} else {
		interview_app_debug_log( 'Preset', 'Preset JSON not found, using client fallback', [ 'preset' => $preset_key ] );
	}

	// 3. 各種属性のサニタイズ
	$thinking_sec = max( 0, min( 600, (int) $atts['default_thinking_sec'] ) );
	$data_attrs   = [
		'data-preset'               => $preset_key,
		'data-preset-url'           => $preset_url,
		'data-allow-edit'           => interview_app_normalize_bool( $atts['allow_edit'], true ),
		'data-allow-bulk-import'    => interview_app_normalize_bool( $atts['allow_bulk_import'], true ),
		'data-allow-share'          => interview_app_normalize_bool( $atts['allow_share'], true ),
		'data-allow-export'         => interview_app_normalize_bool( $atts['allow_export'], true ),
		'data-allow-ai-copy'        => interview_app_normalize_bool( $atts['allow_ai_copy'], true ),
		'data-default-thinking-sec' => (string) $thinking_sec,
	];

	interview_app_debug_log( 'Shortcode', 'Rendered shortcode container', $data_attrs );

	$attr_html = '';
	foreach ( $data_attrs as $key => $val ) {
		$escaped    = ( $key === 'data-preset-url' ) ? esc_url( $val ) : esc_attr( $val );
		$attr_html .= sprintf( ' %s="%s"', esc_attr( $key ), $escaped );
	}

	// 同一ページ複数配置にも対応するため class でマウント
	return sprintf(
		'<div class="wp-interview-app-root"%s><noscript>この面接練習アプリを利用するにはJavaScriptを有効にしてください。</noscript></div>',
		$attr_html
	);
}
add_shortcode( 'interview_practice', 'interview_app_render_shortcode' );
