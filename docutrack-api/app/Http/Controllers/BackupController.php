<?php

namespace App\Http\Controllers;

use App\Models\ApprovalRequest;
use App\Models\AuditLog;
use App\Models\Document;
use App\Models\SystemSetting;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class BackupController extends Controller
{
    protected function authorizeAdmin(Request $request): void
    {
        if ($request->user()->role !== 'admin') {
            abort(403, 'Access denied: Only Supply Head (System Admin) can run database backup and restore.');
        }
    }

    public function status(Request $request)
    {
        $this->authorizeAdmin($request);

        SystemSetting::ensureTableExists();
        AuditLog::ensureTableExists();
        ApprovalRequest::ensureTableExists();
        Document::ensureQuantityColumns();
        Document::ensureHybridColumns();

        $settings = SystemSetting::getAllSettings();

        return response()->json([
            'last_backup_at' => $settings['last_backup_at'] ?? '',
            'last_backup_by' => $settings['last_backup_by'] ?? '',
            'counts' => [
                'users' => DB::table('users')->count(),
                'storage_locations' => DB::table('storage_locations')->count(),
                'documents' => DB::table('documents')->count(),
                'retrieval_logs' => DB::table('retrieval_logs')->count(),
                'approval_requests' => Schema::hasTable('approval_requests') ? DB::table('approval_requests')->count() : 0,
                'system_settings' => Schema::hasTable('system_settings') ? DB::table('system_settings')->count() : 0,
                'audit_logs' => Schema::hasTable('audit_logs') ? DB::table('audit_logs')->count() : 0,
            ],
        ]);
    }

    public function export(Request $request)
    {
        $this->authorizeAdmin($request);

        SystemSetting::ensureTableExists();
        AuditLog::ensureTableExists();
        ApprovalRequest::ensureTableExists();
        Document::ensureQuantityColumns();
        Document::ensureHybridColumns();

        $exportedAt = now()->toIso8601String();
        $exportedBy = $request->user()->name;

        SystemSetting::updateSettings([
            'last_backup_at' => $exportedAt,
            'last_backup_by' => $exportedBy,
        ]);

        AuditLog::record(
            $request->user(),
            'database_backup',
            'backup',
            'Exported full DocuTrack database backup snapshot.'
        );

        $tables = [
            'users' => DB::table('users')->orderBy('id')->get(),
            'storage_locations' => DB::table('storage_locations')->orderBy('id')->get(),
            'documents' => DB::table('documents')->orderBy('id')->get(),
            'retrieval_logs' => DB::table('retrieval_logs')->orderBy('id')->get(),
            'approval_requests' => DB::table('approval_requests')->orderBy('id')->get(),
            'system_settings' => DB::table('system_settings')->orderBy('id')->get(),
            'audit_logs' => DB::table('audit_logs')->orderBy('id')->get(),
        ];

        $counts = [];
        foreach ($tables as $name => $rows) {
            $counts[$name] = $rows->count();
        }

        return response()->json([
            'app' => 'ZPPSU DocuTrack',
            'version' => '1.0',
            'exported_at' => $exportedAt,
            'exported_by' => $exportedBy,
            'counts' => $counts,
            'tables' => $tables,
        ]);
    }

    public function restore(Request $request)
    {
        $this->authorizeAdmin($request);

        SystemSetting::ensureTableExists();
        AuditLog::ensureTableExists();
        ApprovalRequest::ensureTableExists();
        Document::ensureQuantityColumns();
        Document::ensureHybridColumns();

        $rawContent = null;
        if ($request->hasFile('backup_file')) {
            $request->validate([
                'backup_file' => 'required|file|max:51200',
            ]);
            $rawContent = file_get_contents($request->file('backup_file')->getRealPath());
        } else {
            $rawContent = $request->input('backup_json');
        }

        $decoded = is_array($rawContent) ? $rawContent : json_decode((string) $rawContent, true);
        if (! is_array($decoded) || ($decoded['app'] ?? '') !== 'ZPPSU DocuTrack' || ! isset($decoded['tables']) || ! is_array($decoded['tables'])) {
            return response()->json([
                'message' => 'Invalid backup file. Please upload a valid ZPPSU DocuTrack JSON backup snapshot.',
            ], 422);
        }

        $tables = $decoded['tables'];
        $currentAdmin = $request->user();
        $currentAdminRow = DB::table('users')->where('id', $currentAdmin->id)->first();

        $restoredCounts = [];

        DB::statement('SET FOREIGN_KEY_CHECKS=0');
        try {
            DB::transaction(function () use ($tables, $currentAdminRow, &$restoredCounts) {
                // 1. Restore core operational tables from the backup snapshot
                $replaceTables = [
                    'storage_locations',
                    'documents',
                    'retrieval_logs',
                    'approval_requests',
                    'system_settings',
                ];

                foreach ($replaceTables as $tableName) {
                    if (! array_key_exists($tableName, $tables) || ! is_array($tables[$tableName])) {
                        continue;
                    }
                    if (! Schema::hasTable($tableName)) {
                        continue;
                    }

                    $columns = Schema::getColumnListing($tableName);
                    $rows = $tables[$tableName];

                    DB::table($tableName)->delete();

                    $cleanRows = [];
                    foreach ($rows as $row) {
                        if (! is_array($row)) {
                            continue;
                        }
                        $filtered = [];
                        foreach ($columns as $col) {
                            if (array_key_exists($col, $row)) {
                                $val = $row[$col];
                                if (is_array($val)) {
                                    $val = json_encode($val);
                                }
                                $filtered[$col] = $val;
                            }
                        }
                        if (! empty($filtered)) {
                            $cleanRows[] = $filtered;
                        }
                    }

                    foreach (array_chunk($cleanRows, 100) as $chunk) {
                        DB::table($tableName)->insert($chunk);
                    }

                    $restoredCounts[$tableName] = count($cleanRows);
                }

                // 2. Users: PRESERVE all existing live accounts & their current passwords!
                //    Only insert historical users from the backup that do not exist yet so foreign keys stay valid.
                if (array_key_exists('users', $tables) && is_array($tables['users']) && Schema::hasTable('users')) {
                    $userColumns = Schema::getColumnListing('users');
                    $existingUsers = DB::table('users')->get();
                    $existingIds = [];
                    $existingEmails = [];
                    foreach ($existingUsers as $eu) {
                        $existingIds[(int) $eu->id] = true;
                        if (! empty($eu->email)) {
                            $existingEmails[strtolower(trim((string) $eu->email))] = true;
                        }
                    }

                    $missingUsers = [];
                    foreach ($tables['users'] as $row) {
                        if (! is_array($row)) {
                            continue;
                        }
                        $rowId = isset($row['id']) ? (int) $row['id'] : null;
                        $rowEmail = isset($row['email']) ? strtolower(trim((string) $row['email'])) : '';

                        if (($rowId !== null && isset($existingIds[$rowId])) || ($rowEmail !== '' && isset($existingEmails[$rowEmail]))) {
                            // Live user already exists — keep their current password, role, and profile intact
                            continue;
                        }

                        $filtered = [];
                        foreach ($userColumns as $col) {
                            if (array_key_exists($col, $row)) {
                                $val = $row[$col];
                                if (is_array($val)) {
                                    $val = json_encode($val);
                                }
                                $filtered[$col] = $val;
                            }
                        }
                        if (! empty($filtered)) {
                            $missingUsers[] = $filtered;
                            if ($rowId !== null) {
                                $existingIds[$rowId] = true;
                            }
                            if ($rowEmail !== '') {
                                $existingEmails[$rowEmail] = true;
                            }
                        }
                    }

                    foreach (array_chunk($missingUsers, 100) as $chunk) {
                        DB::table('users')->insert($chunk);
                    }

                    $restoredCounts['users_added'] = count($missingUsers);
                    $restoredCounts['users_preserved'] = $existingUsers->count();
                }

                // 3. Audit Logs: NEVER wipe existing audit logs!
                //    Keep all current/latest audit logs intact and merge in any missing historical entries from the backup.
                if (array_key_exists('audit_logs', $tables) && is_array($tables['audit_logs']) && Schema::hasTable('audit_logs')) {
                    $auditColumns = array_values(array_diff(Schema::getColumnListing('audit_logs'), ['id']));
                    $existingLogs = DB::table('audit_logs')->get();
                    $seenKeys = [];
                    foreach ($existingLogs as $el) {
                        $key = implode('|', [
                            trim((string) ($el->created_at ?? '')),
                            trim((string) ($el->action ?? '')),
                            trim((string) ($el->module ?? '')),
                            trim((string) ($el->description ?? '')),
                            (string) ($el->user_id ?? ''),
                        ]);
                        $seenKeys[$key] = true;
                    }

                    $mergedLogs = [];
                    foreach ($tables['audit_logs'] as $row) {
                        if (! is_array($row)) {
                            continue;
                        }
                        $key = implode('|', [
                            trim((string) ($row['created_at'] ?? '')),
                            trim((string) ($row['action'] ?? '')),
                            trim((string) ($row['module'] ?? '')),
                            trim((string) ($row['description'] ?? '')),
                            (string) ($row['user_id'] ?? ''),
                        ]);
                        if (isset($seenKeys[$key])) {
                            continue;
                        }

                        $filtered = [];
                        foreach ($auditColumns as $col) {
                            if (array_key_exists($col, $row)) {
                                $val = $row[$col];
                                if (is_array($val)) {
                                    $val = json_encode($val);
                                }
                                $filtered[$col] = $val;
                            }
                        }
                        if (! empty($filtered)) {
                            $mergedLogs[] = $filtered;
                            $seenKeys[$key] = true;
                        }
                    }

                    foreach (array_chunk($mergedLogs, 100) as $chunk) {
                        DB::table('audit_logs')->insert($chunk);
                    }

                    $restoredCounts['audit_logs_merged'] = count($mergedLogs);
                    $restoredCounts['audit_logs_preserved'] = $existingLogs->count();
                }

                // Ensure the currently signed-in Supply Head still exists so their active session doesn't break
                if ($currentAdminRow && ! DB::table('users')->where('id', $currentAdminRow->id)->exists()) {
                    DB::table('users')->insert((array) $currentAdminRow);
                }
            });
        } finally {
            DB::statement('SET FOREIGN_KEY_CHECKS=1');
        }

        $freshAdmin = User::find($currentAdmin->id) ?? $currentAdmin;
        AuditLog::record(
            $freshAdmin,
            'database_restored',
            'backup',
            'Restored DocuTrack records from backup snapshot (' . ($decoded['exported_at'] ?? 'unknown date') . ') while preserving current user passwords and existing audit logs.'
        );

        return response()->json([
            'message' => 'Backup restored! Existing user passwords and recent audit logs were safely preserved.',
            'restored_counts' => $restoredCounts,
        ]);
    }
}
