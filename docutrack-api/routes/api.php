<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\ApprovalRequestController;
use App\Http\Controllers\BackupController;
use App\Http\Controllers\DocumentController;
use App\Http\Controllers\ReportController;
use App\Http\Controllers\RetrievalLogController;
use App\Http\Controllers\SettingController;
use App\Http\Controllers\StorageLocationController;
use App\Http\Controllers\UserController;
use Illuminate\Support\Facades\Route;

// Public Auth & Branding Settings Endpoints
Route::post('/login', [AuthController::class, 'login']);
Route::post('/register', [AuthController::class, 'register']);
Route::get('/settings/public', [SettingController::class, 'publicSettings']);

// Protected Endpoints (Web & Mobile)
Route::middleware('auth:sanctum')->group(function () {
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::put('/account/password', [AuthController::class, 'updatePassword']);

    // Storage Coordinates (Cabinets -> Shelves -> Boxes)
    Route::apiResource('locations', StorageLocationController::class);

    // Completed PR & PO Archival & Multi-Field Search
    Route::apiResource('documents', DocumentController::class);

    // Physical Document Borrow / Release / Return Logging (Supply Head & Supply Officer)
    Route::post('/documents/{document}/logs', [RetrievalLogController::class, 'store']);

    // Check-Out, Official Release, Relocation & New Location Approval Requests
    Route::get('/requests', [ApprovalRequestController::class, 'index']);
    Route::post('/requests', [ApprovalRequestController::class, 'store']);
    Route::post('/requests/{id}/approve', [ApprovalRequestController::class, 'approve']);
    Route::post('/requests/{id}/reject', [ApprovalRequestController::class, 'reject']);

    // Reports, Borrowed Oversight & Audit Log (Supply Head & Supply Officer)
    Route::get('/reports/overview', [ReportController::class, 'overview']);

    // Database Backup & Restore (Supply Head / System Admin ONLY)
    Route::get('/backup/status', [BackupController::class, 'status']);
    Route::get('/backup/export', [BackupController::class, 'export']);
    Route::post('/backup/restore', [BackupController::class, 'restore']);

    // Supply Head User Accounts & Role Verification/Approval
    Route::apiResource('users', UserController::class)->except(['show']);

    // General System Settings
    Route::get('/settings', [SettingController::class, 'index']);
    Route::put('/settings', [SettingController::class, 'update']);
    Route::post('/settings/reset', [SettingController::class, 'reset']);
});
