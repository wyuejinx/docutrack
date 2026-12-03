<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

class ApprovalRequest extends Model
{
    protected $fillable = [
        'type',
        'status',
        'requested_by',
        'reviewed_by',
        'document_id',
        'target_storage_location_id',
        'target_folder_no',
        'borrower_name',
        'purpose',
        'payload',
        'review_notes',
        'reviewed_at',
    ];

    protected $casts = [
        'payload' => 'array',
        'reviewed_at' => 'datetime',
    ];

    public function requester()
    {
        return $this->belongsTo(User::class, 'requested_by');
    }

    public function reviewer()
    {
        return $this->belongsTo(User::class, 'reviewed_by');
    }

    public function document()
    {
        return $this->belongsTo(Document::class);
    }

    public function targetLocation()
    {
        return $this->belongsTo(StorageLocation::class, 'target_storage_location_id');
    }

    public static function ensureTableExists(): void
    {
        if (! Schema::hasTable('approval_requests')) {
            Schema::create('approval_requests', function (Blueprint $table) {
                $table->id();
                $table->string('type', 40); // checkout | relocation | new_location
                $table->string('status', 30)->default('pending'); // pending | approved | rejected
                $table->unsignedBigInteger('requested_by');
                $table->unsignedBigInteger('reviewed_by')->nullable();
                $table->unsignedBigInteger('document_id')->nullable();
                $table->unsignedBigInteger('target_storage_location_id')->nullable();
                $table->string('target_folder_no', 60)->nullable();
                $table->string('borrower_name', 150)->nullable();
                $table->text('purpose')->nullable();
                $table->json('payload')->nullable();
                $table->text('review_notes')->nullable();
                $table->timestamp('reviewed_at')->nullable();
                $table->timestamps();

                $table->index(['status', 'type']);
                $table->index('requested_by');
                $table->index('document_id');
            });
        }
    }
}
