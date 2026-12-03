<?php

namespace App\Http\Controllers;

use App\Models\ApprovalRequest;
use App\Models\AuditLog;
use App\Models\Document;
use App\Models\RetrievalLog;
use App\Models\StorageLocation;
use App\Models\SystemSetting;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Http\Request;

class ReportController extends Controller
{
    public function overview(Request $request)
    {
        if (! in_array($request->user()->role, ['admin', 'supply_officer'], true)) {
            abort(403, 'Access denied: Only Supply Head (System Admin) and Supply Officer can view reports and audit logs.');
        }

        AuditLog::ensureTableExists();
        ApprovalRequest::ensureTableExists();
        Document::ensureHybridColumns();

        $settings = SystemSetting::getAllSettings();
        $borrowDaysLimit = max(1, (int) ($settings['default_borrow_days'] ?? 7));

        $totalDocuments = Document::count();
        $onDesk = Document::where('physical_status', 'on_desk')->count();
        $inArchive = Document::where('physical_status', 'in_archive')->count();
        $checkedOut = Document::where('physical_status', 'checked_out')->count();
        $releasedCount = Document::where('physical_status', 'released')->count();
        $totalAmount = (float) (Document::sum('total_amount') ?? 0);

        $locations = StorageLocation::withCount('documents')->orderBy('location_code')->get();
        $totalBoxes = $locations->count();
        $totalCabinets = $locations->pluck('cabinet_no')->filter()->unique()->count();
        $deskLocationsCount = $locations->filter(fn ($l) => ($l->location_type ?? 'archive_box') === StorageLocation::TYPE_DESK_TRAY)->count();
        $rackLocationsCount = $locations->filter(fn ($l) => ($l->location_type ?? 'archive_box') === StorageLocation::TYPE_FILE_RACK)->count();
        $boxLocationsCount = $locations->filter(fn ($l) => ($l->location_type ?? 'archive_box') === StorageLocation::TYPE_ARCHIVE_BOX)->count();

        // Borrowed Documents Oversight (ONLY checked_out — released documents are never flagged overdue)
        $borrowedDocs = Document::with([
            'storageLocation',
            'retrievalLogs' => fn ($q) => $q->orderByDesc('logged_at')->orderByDesc('id'),
        ])
            ->where('physical_status', 'checked_out')
            ->orderByDesc('updated_at')
            ->get()
            ->map(function ($doc) use ($borrowDaysLimit) {
                $latestCheckout = $doc->retrievalLogs->firstWhere('action', 'checked_out')
                    ?? $doc->retrievalLogs->first();
                $borrowedAt = $latestCheckout?->logged_at ?? $doc->updated_at;
                $daysOut = $borrowedAt ? (int) Carbon::parse($borrowedAt)->diffInDays(now()) : 0;

                return [
                    'id' => $doc->id,
                    'pr_number' => $doc->pr_number,
                    'po_number' => $doc->po_number,
                    'title_particulars' => $doc->title_particulars,
                    'supplier_name' => $doc->supplier_name,
                    'end_user_unit' => $doc->end_user_unit,
                    'folder_no' => $doc->folder_no,
                    'location_code' => $doc->storageLocation?->location_code,
                    'zone_label' => $doc->storageLocation?->zone_label,
                    'location_type' => $doc->storageLocation?->location_type ?? 'archive_box',
                    'borrower_name' => $latestCheckout?->borrower_name ?? 'Unknown Borrower',
                    'purpose' => $latestCheckout?->purpose ?? '',
                    'borrowed_at' => $borrowedAt,
                    'days_out' => $daysOut,
                    'is_overdue' => $daysOut > $borrowDaysLimit,
                ];
            })
            ->values();

        // Officially Released / Transferred Documents
        $releasedDocs = Document::with([
            'storageLocation',
            'retrievalLogs' => fn ($q) => $q->orderByDesc('logged_at')->orderByDesc('id'),
        ])
            ->where('physical_status', 'released')
            ->orderByDesc('released_at')
            ->orderByDesc('updated_at')
            ->get()
            ->map(function ($doc) {
                $latestRelease = $doc->retrievalLogs->firstWhere('action', 'released')
                    ?? $doc->retrievalLogs->first();
                return [
                    'id' => $doc->id,
                    'pr_number' => $doc->pr_number,
                    'po_number' => $doc->po_number,
                    'title_particulars' => $doc->title_particulars,
                    'supplier_name' => $doc->supplier_name,
                    'end_user_unit' => $doc->end_user_unit,
                    'folder_no' => $doc->folder_no,
                    'location_code' => $doc->storageLocation?->location_code,
                    'zone_label' => $doc->storageLocation?->zone_label,
                    'released_to' => $doc->released_to ?: ($latestRelease?->borrower_name ?? 'Unknown Receiver'),
                    'released_office' => $doc->released_office ?: '',
                    'release_remarks' => $doc->release_remarks ?: ($latestRelease?->purpose ?? ''),
                    'released_at' => $doc->released_at ?? $latestRelease?->logged_at ?? $doc->updated_at,
                ];
            })
            ->values();

        $overdueCount = $borrowedDocs->where('is_overdue', true)->count();

        // Table / Desk / Rack Utilization Report
        $cabinetUtilization = $locations
            ->map(function ($loc) {
                $docsCount = (int) ($loc->documents_count ?? 0);
                $capacity = max(1, (int) ($loc->max_capacity ?? 50));
                return [
                    'cabinet_no' => $loc->zone_label ? "{$loc->location_code} — {$loc->zone_label}" : $loc->location_code,
                    'shelf_no' => $loc->shelf_no ?: 'Main Surface',
                    'location_type' => $loc->location_type ?: StorageLocation::TYPE_DESK_TRAY,
                    'boxes_count' => 1,
                    'documents_count' => $docsCount,
                    'total_capacity' => $capacity,
                    'utilization_percent' => (int) min(100, round(($docsCount / $capacity) * 100)),
                ];
            })
            ->values();

        $pendingRequests = ApprovalRequest::where('status', 'pending')->count();
        $totalUsers = User::count();
        $pendingUsers = User::where('is_active', false)->count();

        $auditLogs = AuditLog::orderByDesc('created_at')
            ->orderByDesc('id')
            ->limit(150)
            ->get();

        $recentMovements = RetrievalLog::with([
            'document:id,pr_number,po_number,title_particulars,folder_no,storage_location_id',
            'document.storageLocation:id,location_code,zone_label,location_type',
            'user:id,name,role',
        ])
            ->orderByDesc('logged_at')
            ->orderByDesc('id')
            ->limit(100)
            ->get();

        return response()->json([
            'summary' => [
                'total_documents' => $totalDocuments,
                'on_desk' => $onDesk,
                'in_archive' => $inArchive,
                'checked_out' => $checkedOut,
                'released' => $releasedCount,
                'overdue_borrowed' => $overdueCount,
                'total_amount' => round($totalAmount, 2),
                'total_boxes' => $totalBoxes,
                'desk_locations_count' => $deskLocationsCount,
                'rack_locations_count' => $rackLocationsCount,
                'box_locations_count' => $boxLocationsCount,
                'total_cabinets' => $totalCabinets,
                'pending_requests' => $pendingRequests,
                'total_users' => $totalUsers,
                'pending_users' => $pendingUsers,
                'borrow_days_limit' => $borrowDaysLimit,
            ],
            'borrowed_documents' => $borrowedDocs,
            'released_documents' => $releasedDocs,
            'cabinet_utilization' => $cabinetUtilization,
            'audit_logs' => $auditLogs,
            'recent_movements' => $recentMovements,
        ]);
    }
}
