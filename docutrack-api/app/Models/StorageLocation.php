<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

class StorageLocation extends Model
{
    public const TYPE_DESK_TRAY = 'desk_tray';
    public const TYPE_FILE_RACK = 'file_rack';
    public const TYPE_ARCHIVE_BOX = 'archive_box';

    protected $fillable = [
        'location_type',
        'cabinet_no',
        'shelf_no',
        'box_no',
        'location_code',
        'zone_label',
        'description',
        'max_capacity',
        'is_full',
    ];

    public static function ensureHybridColumns(): void
    {
        if (! Schema::hasTable('storage_locations')) {
            return;
        }

        $needsType = ! Schema::hasColumn('storage_locations', 'location_type');
        $needsZone = ! Schema::hasColumn('storage_locations', 'zone_label');

        if ($needsType || $needsZone) {
            Schema::table('storage_locations', function (Blueprint $table) use ($needsType, $needsZone) {
                if ($needsType) {
                    $table->string('location_type', 30)->default('archive_box')->after('id')->index();
                }
                if ($needsZone) {
                    $table->string('zone_label', 120)->nullable()->after('location_code');
                }
            });
        }
    }

    public function isActiveSurface(): bool
    {
        return in_array($this->location_type ?: self::TYPE_ARCHIVE_BOX, [self::TYPE_DESK_TRAY, self::TYPE_FILE_RACK], true);
    }

    public function documents()
    {
        return $this->hasMany(Document::class);
    }
}