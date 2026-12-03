<?php

use App\Models\User;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('docutrack:ensure-accounts', function () {
    User::ensureRolesAndDefaultAccounts();
    $count = User::count();
    $admins = User::where('role', 'admin')->pluck('email')->implode(', ');
    $this->info("DocuTrack accounts ready (total users: {$count}, admins: {$admins}).");
})->purpose('Ensure default DocuTrack accounts exist on a fresh database');
