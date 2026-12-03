<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('documents')) {
            Schema::table('documents', function (Blueprint $table) {
                if (! Schema::hasColumn('documents', 'quantity')) {
                    $table->unsignedInteger('quantity')->default(1)->after('end_user_unit');
                }
                if (! Schema::hasColumn('documents', 'unit_price')) {
                    $table->decimal('unit_price', 15, 2)->nullable()->after('quantity');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('documents')) {
            Schema::table('documents', function (Blueprint $table) {
                if (Schema::hasColumn('documents', 'unit_price')) {
                    $table->dropColumn('unit_price');
                }
                if (Schema::hasColumn('documents', 'quantity')) {
                    $table->dropColumn('quantity');
                }
            });
        }
    }
};
