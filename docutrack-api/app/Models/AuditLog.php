<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

class AuditLog extends Model
{
    protected $fillable = [
        'user_id',
        'user_name',
        'user_role',
        'action',
        'module',
        'description',
        'target_type',
        'target_id',
        'metadata',
    ];

    protected $casts = [
        'metadata' => 'array',
    ];

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public static function ensureTableExists(): void
    {
        if (! Schema::hasTable('audit_logs')) {
            Schema::create('audit_logs', function (Blueprint $table) {
                $table->id();
                $table->unsignedBigInteger('user_id')->nullable();
                $table->string('user_name', 150)->nullable();
                $table->string('user_role', 50)->nullable();
                $table->string('action', 80);
                $table->string('module', 60);
                $table->text('description');
                $table->string('target_type', 60)->nullable();
                $table->unsignedBigInteger('target_id')->nullable();
                $table->json('metadata')->nullable();
                $table->timestamps();

                $table->index(['module', 'created_at']);
                $table->index('user_id');
            });
        }
    }

    public static function record(
        ?User $user,
        string $action,
        string $module,
        string $description,
        ?string $targetType = null,
        ?int $targetId = null,
        ?array $metadata = null
    ): void {
        try {
            self::ensureTableExists();
            self::create([
                'user_id' => $user?->id,
                'user_name' => $user?->name ?? 'System',
                'user_role' => $user?->role ?? 'system',
                'action' => $action,
                'module' => $module,
                'description' => $description,
                'target_type' => $targetType,
                'target_id' => $targetId,
                'metadata' => $metadata,
            ]);
        } catch (\Throwable $e) {
            // Never block main workflow if audit logging fails
        }
    }
}
