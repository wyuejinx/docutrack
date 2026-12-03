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
        Schema::create('documents', function (Blueprint $table) {
            $table->id();
            $table->string('pr_number')->index();        // Fast lookup by PR No.
            $table->string('po_number')->index();        // Fast lookup by PO No.
            $table->string('title_particulars');         // Procurement description
            $table->string('supplier_name')->index();    // Fast lookup by Supplier
            $table->string('end_user_unit')->index();    // Requesting section/unit
            $table->decimal('total_amount', 15, 2)->nullable();
            $table->date('date_completed');              // Date PR/PO cycle completed
            $table->foreignId('storage_location_id')->constrained('storage_locations')->onDelete('restrict');
            $table->string('folder_no');                 // Specific folder number inside the box (e.g., "FLD-01")
            $table->string('pdf_file_path')->nullable(); // Uploaded scanned PDF path
            $table->enum('physical_status', ['in_archive', 'checked_out', 'missing'])->default('in_archive');
            $table->foreignId('encoded_by')->constrained('users');
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('documents');
    }
};
