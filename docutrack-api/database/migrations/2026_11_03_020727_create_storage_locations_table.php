<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('storage_locations', function (Blueprint $table) {
            $table->id();
            $table->string('cabinet_no'); // e.g., "CAB-01"
            $table->string('shelf_no');   // e.g., "SHL-02"
            $table->string('box_no');     // e.g., "BOX-05"
            $table->string('location_code')->unique(); // Auto-generated: "CAB-01-SHL-02-BOX-05"
            $table->string('description')->nullable(); // e.g., "2026 Completed PR/PO Box 1"
            $table->integer('max_capacity')->default(50);
            $table->boolean('is_full')->default(false);
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('storage_locations');
    }
};
