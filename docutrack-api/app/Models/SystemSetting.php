<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

class SystemSetting extends Model
{
    protected $table = 'system_settings';

    protected $fillable = ['key', 'value'];

    public const DEFAULTS = [
        'institution_name' => 'Zamboanga Peninsula Polytechnic State University',
        'office_name' => 'ZPPSU Supply Section',
        'system_subtitle' => 'PR & PO Desk & Release Tracking System',
        'archive_heading' => 'PR & PO Desk & Release Locator',
        'archive_description' => 'Locate and track active PR & PO documents across Supply Section tables, trays, and official releases.',
        'fiscal_year' => '2026',
        'default_box_capacity' => 50,
        'default_folder_capacity' => 10,
        'box_warning_threshold' => 80,
        'cabinet_prefix' => 'CAB-',
        'shelf_prefix' => 'SHL-',
        'box_prefix' => 'BOX-',
        'enforce_box_format' => true,
        'pr_prefix' => 'PR-2026-',
        'po_prefix' => 'PO-2026-',
        'folder_prefix' => 'FLD-',
        'enforce_pr_po_format' => true,
        'default_borrow_days' => 7,
        'time_format' => '12h',
        'show_seconds' => true,
        'compact_table' => false,
        'require_admin_approval' => true,
        'allow_self_registration' => true,
        'last_backup_at' => '',
        'last_backup_by' => '',
    ];

    protected const INT_KEYS = [
        'default_box_capacity',
        'default_folder_capacity',
        'box_warning_threshold',
        'default_borrow_days',
    ];

    protected const BOOL_KEYS = [
        'enforce_box_format',
        'enforce_pr_po_format',
        'show_seconds',
        'compact_table',
        'require_admin_approval',
        'allow_self_registration',
    ];

    public static function ensureTableExists(): void
    {
        if (! Schema::hasTable('system_settings')) {
            Schema::create('system_settings', function (Blueprint $table) {
                $table->id();
                $table->string('key', 100)->unique();
                $table->text('value')->nullable();
                $table->timestamps();
            });
        }
    }

    public static function getAllSettings(): array
    {
        try {
            self::ensureTableExists();
            $stored = self::pluck('value', 'key')->toArray();
        } catch (\Throwable $e) {
            return self::DEFAULTS;
        }

        $result = self::DEFAULTS;
        foreach (self::DEFAULTS as $key => $default) {
            if (! array_key_exists($key, $stored)) {
                continue;
            }
            $raw = $stored[$key];
            if (in_array($key, self::INT_KEYS, true)) {
                $result[$key] = (int) $raw;
            } elseif (in_array($key, self::BOOL_KEYS, true)) {
                $result[$key] = filter_var($raw, FILTER_VALIDATE_BOOLEAN);
            } else {
                $result[$key] = (string) $raw;
            }
        }

        return $result;
    }

    public static function updateSettings(array $data): array
    {
        self::ensureTableExists();

        foreach ($data as $key => $value) {
            if (! array_key_exists($key, self::DEFAULTS)) {
                continue;
            }

            if (in_array($key, self::BOOL_KEYS, true)) {
                $storedVal = $value ? '1' : '0';
            } elseif (in_array($key, self::INT_KEYS, true)) {
                $storedVal = (string) (int) $value;
            } else {
                $storedVal = trim((string) $value);
            }

            self::updateOrCreate(
                ['key' => $key],
                ['value' => $storedVal]
            );
        }

        return self::getAllSettings();
    }

    public static function resetToDefaults(): array
    {
        self::ensureTableExists();
        self::truncate();
        return self::DEFAULTS;
    }
}
