<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    use WithoutModelEvents;

    /**
     * Seed the application's database.
     */
    public function run(): void
    {
    \App\Models\User::create([
        'name' => 'Supply Section Admin',
        'email' => 'admin@docutrack.local',
        'password' => bcrypt('password123'),
        'role' => 'admin',
        'is_active' => true,
    ]);

    \App\Models\User::create([
        'name' => 'ZPPSU Supply Officer',
        'email' => 'officer@docutrack.local',
        'password' => bcrypt('password123'),
        'role' => 'supply_officer',
        'is_active' => false, // Requires Admin Approval
    ]);

    \App\Models\User::create([
        'name' => 'ZPPSU Supply Staff',
        'email' => 'staff@docutrack.local',
        'password' => bcrypt('password123'),
        'role' => 'supply_staff',
        'is_active' => false, // Requires Admin Approval
    ]);

    \DB::table('storage_locations')->insert([
        'cabinet_no' => 'CAB-01',
        'shelf_no' => 'SHL-01',
        'box_no' => 'BOX-01',
        'location_code' => 'CAB-01-SHL-01-BOX-01',
        'description' => '2026 Completed PR & PO Archive Box 1',
        'max_capacity' => 50,
        'is_full' => false,
        'created_at' => now(),
        'updated_at' => now(),
    ]);
    }
}
