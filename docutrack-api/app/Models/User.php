<?php

namespace App\Models;

use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    use HasApiTokens, Notifiable;

    protected $fillable = [
        'name',
        'email',
        'password',
        'role',
        'is_active',
    ];

    protected $casts = [
        'is_active' => 'boolean',
    ];

    protected $hidden = [
        'password',
        'remember_token',
    ];

    /**
     * Ensures the MySQL `users.role` column supports `supply_officer` and `supply_staff`
     * and seeds default pending Supply Officer & Supply Staff accounts if they don't exist yet.
     */
    public static function ensureRolesAndDefaultAccounts(): void
    {
        try {
            DB::statement("ALTER TABLE users MODIFY COLUMN role VARCHAR(50) NOT NULL DEFAULT 'supply_staff'");
        } catch (\Throwable $e) {
            // Safe to ignore if already VARCHAR(50) or non-MySQL driver
        }

        try {
            if (! static::where('role', 'admin')->exists() && ! static::where('email', 'admin@docutrack.local')->exists()) {
                static::create([
                    'name' => 'Supply Section Admin',
                    'email' => 'admin@docutrack.local',
                    'password' => Hash::make('password123'),
                    'role' => 'admin',
                    'is_active' => true,
                ]);
            }

            if (! static::where('role', 'supply_officer')->exists() && ! static::where('email', 'officer@docutrack.local')->exists()) {
                static::create([
                    'name' => 'ZPPSU Supply Officer',
                    'email' => 'officer@docutrack.local',
                    'password' => Hash::make('password123'),
                    'role' => 'supply_officer',
                    'is_active' => false, // Pending Admin Verification/Approval
                ]);
            }

            if (! static::where('role', 'supply_staff')->exists() && ! static::where('email', 'staff@docutrack.local')->exists()) {
                static::create([
                    'name' => 'ZPPSU Supply Staff',
                    'email' => 'staff@docutrack.local',
                    'password' => Hash::make('password123'),
                    'role' => 'supply_staff',
                    'is_active' => false, // Pending Admin Verification/Approval
                ]);
            }
        } catch (\Throwable $e) {
            // Ignore if table doesn't exist yet
        }
    }
}