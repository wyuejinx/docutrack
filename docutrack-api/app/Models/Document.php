<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class Document extends Model
{
    protected $fillable = [
        'pr_number',
        'po_number',
        'title_particulars',
        'supplier_name',
        'end_user_unit',
        'quantity',
        'unit_price',
        'total_amount',
        'date_completed',
        'storage_location_id',
        'folder_no',
        'pdf_file_path',
        'physical_status',
        'released_to',
        'released_office',
        'released_at',
        'release_remarks',
        'encoded_by',
    ];

    protected $casts = [
        'released_at' => 'datetime',
    ];

    public static function ensureQuantityColumns(): void
    {
        if (! Schema::hasTable('documents')) {
            return;
        }

        $needsQty = ! Schema::hasColumn('documents', 'quantity');
        $needsUnitPrice = ! Schema::hasColumn('documents', 'unit_price');

        if ($needsQty || $needsUnitPrice) {
            Schema::table('documents', function (Blueprint $table) use ($needsQty, $needsUnitPrice) {
                if ($needsQty) {
                    $table->unsignedInteger('quantity')->default(1)->after('end_user_unit');
                }
                if ($needsUnitPrice) {
                    $table->decimal('unit_price', 15, 2)->nullable()->after('quantity');
                }
            });
        }
    }

    public static function ensureHybridColumns(): void
    {
        StorageLocation::ensureHybridColumns();

        if (! Schema::hasTable('documents')) {
            return;
        }

        $needsReleasedTo = ! Schema::hasColumn('documents', 'released_to');
        $needsReleasedOffice = ! Schema::hasColumn('documents', 'released_office');
        $needsReleasedAt = ! Schema::hasColumn('documents', 'released_at');
        $needsReleaseRemarks = ! Schema::hasColumn('documents', 'release_remarks');

        if ($needsReleasedTo || $needsReleasedOffice || $needsReleasedAt || $needsReleaseRemarks) {
            Schema::table('documents', function (Blueprint $table) use (
                $needsReleasedTo,
                $needsReleasedOffice,
                $needsReleasedAt,
                $needsReleaseRemarks
            ) {
                if ($needsReleasedTo) {
                    $table->string('released_to', 150)->nullable()->after('physical_status');
                }
                if ($needsReleasedOffice) {
                    $table->string('released_office', 150)->nullable()->after('released_to');
                }
                if ($needsReleasedAt) {
                    $table->timestamp('released_at')->nullable()->after('released_office');
                }
                if ($needsReleaseRemarks) {
                    $table->string('release_remarks', 500)->nullable()->after('released_at');
                }
            });

            $driver = DB::getDriverName();
            if ($driver === 'mysql' || $driver === 'mariadb') {
                DB::statement("ALTER TABLE documents MODIFY COLUMN physical_status VARCHAR(30) NOT NULL DEFAULT 'in_archive'");
                DB::statement("ALTER TABLE documents MODIFY COLUMN folder_no VARCHAR(255) NOT NULL DEFAULT ''");
                if (Schema::hasTable('retrieval_logs')) {
                    DB::statement("ALTER TABLE retrieval_logs MODIFY COLUMN action VARCHAR(30) NOT NULL");
                }
            }
        }
    }

    public function storageLocation()
    {
        return $this->belongsTo(StorageLocation::class);
    }

    public function encoder()
    {
        return $this->belongsTo(User::class, 'encoded_by');
    }

    public function retrievalLogs()
    {
        return $this->hasMany(RetrievalLog::class)->latest('logged_at');
    }
}