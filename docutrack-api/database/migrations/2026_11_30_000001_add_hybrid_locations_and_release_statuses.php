<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('storage_locations')) {
            Schema::table('storage_locations', function (Blueprint $table) {
                if (! Schema::hasColumn('storage_locations', 'location_type')) {
                    $table->string('location_type', 30)->default('archive_box')->after('id')->index();
                }
                if (! Schema::hasColumn('storage_locations', 'zone_label')) {
                    $table->string('zone_label', 120)->nullable()->after('location_code');
                }
            });
        }

        if (Schema::hasTable('documents')) {
            Schema::table('documents', function (Blueprint $table) {
                if (! Schema::hasColumn('documents', 'released_to')) {
                    $table->string('released_to', 150)->nullable()->after('physical_status');
                }
                if (! Schema::hasColumn('documents', 'released_office')) {
                    $table->string('released_office', 150)->nullable()->after('released_to');
                }
                if (! Schema::hasColumn('documents', 'released_at')) {
                    $table->timestamp('released_at')->nullable()->after('released_office');
                }
                if (! Schema::hasColumn('documents', 'release_remarks')) {
                    $table->string('release_remarks', 500)->nullable()->after('released_at');
                }
            });

            // Expand physical_status from strict ENUM to VARCHAR(30) so 'on_desk' and 'released' work seamlessly
            $driver = DB::getDriverName();
            if ($driver === 'mysql' || $driver === 'mariadb') {
                DB::statement("ALTER TABLE documents MODIFY COLUMN physical_status VARCHAR(30) NOT NULL DEFAULT 'in_archive'");
                DB::statement("ALTER TABLE documents MODIFY COLUMN folder_no VARCHAR(255) NOT NULL DEFAULT ''");
            } else {
                Schema::table('documents', function (Blueprint $table) {
                    $table->string('physical_status', 30)->default('on_desk')->change();
                    $table->string('folder_no', 255)->default('')->change();
                });
            }
        }

        if (Schema::hasTable('retrieval_logs')) {
            $driver = DB::getDriverName();
            if ($driver === 'mysql' || $driver === 'mariadb') {
                DB::statement("ALTER TABLE retrieval_logs MODIFY COLUMN action VARCHAR(30) NOT NULL");
            } else {
                Schema::table('retrieval_logs', function (Blueprint $table) {
                    $table->string('action', 30)->change();
                });
            }
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('storage_locations')) {
            Schema::table('storage_locations', function (Blueprint $table) {
                if (Schema::hasColumn('storage_locations', 'zone_label')) {
                    $table->dropColumn('zone_label');
                }
                if (Schema::hasColumn('storage_locations', 'location_type')) {
                    $table->dropColumn('location_type');
                }
            });
        }

        if (Schema::hasTable('documents')) {
            Schema::table('documents', function (Blueprint $table) {
                $cols = array_filter(
                    ['released_to', 'released_office', 'released_at', 'release_remarks'],
                    fn ($col) => Schema::hasColumn('documents', $col)
                );
                if (! empty($cols)) {
                    $table->dropColumn($cols);
                }
            });
        }
    }
};
