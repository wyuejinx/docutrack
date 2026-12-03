<?php

namespace App\Http\Controllers;

use App\Models\ApprovalRequest;
use App\Models\AuditLog;
use App\Models\Document;
use App\Models\RetrievalLog;
use App\Models\StorageLocation;
use App\Models\SystemSetting;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ApprovalRequestController extends Controller
{
    protected function authorizeApprover(Request $request): void
    {
        if (! in_array($request->user()->role, ['admin', 'supply_officer'], true)) {
            abort(403, 'Access denied: Only Supply Head (System Admin) and Supply Officer can approve or reject requests.');
        }
    }

    public function index(Request $request)
    {
        ApprovalRequest::ensureTableExists();

        $query = ApprovalRequest::with([
            'requester:id,name,email,role',
            'reviewer:id,name,email,role',
            'document.storageLocation',
            'targetLocation',
        ]);

        // Supply Staff can only view their own submitted check-out requests
        if ($request->user()->role === 'supply_staff') {
            $query->where('requested_by', $request->user()->id);
        }

        if ($status = $request->query('status')) {
            $query->where('status', $status);
        }

        if ($type = $request->query('type')) {
            $query->where('type', $type);
        }

        return $query
            ->orderByRaw("CASE WHEN status = 'pending' THEN 0 ELSE 1 END")
            ->orderByDesc('created_at')
            ->get();
    }

    public function store(Request $request)
    {
        ApprovalRequest::ensureTableExists();
        Document::ensureHybridColumns();

        $user = $request->user();
        $type = $request->input('type', 'checkout');

        if (! in_array($type, ['checkout', 'release', 'relocation', 'new_location'], true)) {
            return response()->json(['message' => 'Invalid request type.'], 422);
        }

        // All authenticated roles (primarily Supply Staff) may submit check-out, release, relocation, or new-location requests.
        // Only Supply Officer and Supply Head can approve or reject them.

        if ($type === 'checkout' || $type === 'release') {
            $validated = $request->validate([
                'document_id' => 'required|exists:documents,id',
                'borrower_name' => 'required|string|max:150',
                'released_office' => 'nullable|string|max:150',
                'purpose' => 'required|string|max:500',
            ]);

            $document = Document::with('storageLocation')->findOrFail($validated['document_id']);

            if (! in_array($document->physical_status, ['in_archive', 'on_desk'], true)) {
                $statusWord = $document->physical_status === 'released' ? 'already released' : 'currently checked out';
                return response()->json([
                    'message' => "PR {$document->pr_number} / PO {$document->po_number} is {$statusWord} and unavailable.",
                ], 422);
            }

            $existingPending = ApprovalRequest::whereIn('type', ['checkout', 'release'])
                ->where('status', 'pending')
                ->where('document_id', $document->id)
                ->where('requested_by', $user->id)
                ->exists();

            if ($existingPending) {
                return response()->json([
                    'message' => "You already have a pending check-out or release request for PR {$document->pr_number}.",
                ], 422);
            }

            $office = trim((string) ($validated['released_office'] ?? ''));

            $req = ApprovalRequest::create([
                'type' => $type,
                'status' => 'pending',
                'requested_by' => $user->id,
                'document_id' => $document->id,
                'borrower_name' => trim($validated['borrower_name']),
                'purpose' => trim($validated['purpose']),
                'payload' => $type === 'release' ? ['released_office' => $office] : null,
            ]);

            AuditLog::record(
                $user,
                $type === 'release' ? 'release_requested' : 'checkout_requested',
                'requests',
                ($type === 'release'
                    ? "Requested official release of PR {$document->pr_number} / PO {$document->po_number} to {$req->borrower_name}" . ($office !== '' ? " ({$office})" : '') . '.'
                    : "Requested check-out for PR {$document->pr_number} / PO {$document->po_number} (Borrower: {$req->borrower_name})."),
                'approval_request',
                $req->id
            );

            return response()->json(
                $req->load(['requester:id,name,email,role', 'document.storageLocation']),
                201
            );
        }

        if ($type === 'relocation') {
            $validated = $request->validate([
                'document_id' => 'required|exists:documents,id',
                'target_storage_location_id' => 'required|exists:storage_locations,id',
                'target_folder_no' => 'nullable|string|max:60',
                'purpose' => 'required|string|max:500',
            ]);

            $document = Document::with('storageLocation')->findOrFail($validated['document_id']);
            if (! in_array($document->physical_status, ['in_archive', 'on_desk'], true)) {
                $statusWord = $document->physical_status === 'released' ? 'Released' : 'Borrowed';
                return response()->json([
                    'message' => "Cannot request relocation for PR {$document->pr_number} / PO {$document->po_number} because its status is currently {$statusWord}. Return or re-receive it first.",
                ], 422);
            }
            $targetBox = StorageLocation::findOrFail($validated['target_storage_location_id']);
            $targetFolder = strtoupper(trim((string) ($validated['target_folder_no'] ?? '')));

            $settings = SystemSetting::getAllSettings();
            $enforcePrPo = (bool) ($settings['enforce_pr_po_format'] ?? true);
            $folderPrefix = strtoupper(trim((string) ($settings['folder_prefix'] ?? '')));
            if ($targetFolder !== '' && $enforcePrPo && $folderPrefix !== '' && ! preg_match('/^' . preg_quote($folderPrefix, '/') . '\d+$/', $targetFolder)) {
                return response()->json([
                    'message' => "Target Folder No. must follow the Admin-required code format starting with \"{$folderPrefix}\" (e.g., {$folderPrefix}01).",
                ], 422);
            }

            if ($targetFolder !== '') {
                $maxDocsPerFolder = max(1, (int) ($settings['default_folder_capacity'] ?? 10));
                $currentCount = Document::where('storage_location_id', $targetBox->id)
                    ->whereRaw('LOWER(folder_no) = ?', [strtolower($targetFolder)])
                    ->where('id', '!=', $document->id)
                    ->count();

                if ($currentCount >= $maxDocsPerFolder) {
                    return response()->json([
                        'message' => "Target Folder \"{$targetFolder}\" inside {$targetBox->location_code} is already full ({$currentCount}/{$maxDocsPerFolder}).",
                    ], 422);
                }
            }

            $req = ApprovalRequest::create([
                'type' => 'relocation',
                'status' => 'pending',
                'requested_by' => $user->id,
                'document_id' => $document->id,
                'target_storage_location_id' => $targetBox->id,
                'target_folder_no' => $targetFolder,
                'purpose' => trim($validated['purpose']),
                'payload' => [
                    'from_location_code' => $document->storageLocation?->location_code,
                    'from_folder_no' => $document->folder_no,
                ],
            ]);

            $targetSuffix = $targetFolder !== '' ? " ({$targetFolder})" : ' (Loose / On Surface)';
            AuditLog::record(
                $user,
                'relocation_requested',
                'requests',
                "Submitted relocation request for PR {$document->pr_number} to {$targetBox->location_code}{$targetSuffix}.",
                'approval_request',
                $req->id
            );

            return response()->json(
                $req->load(['requester:id,name,email,role', 'document.storageLocation', 'targetLocation']),
                201
            );
        }

        // type === 'new_location'
        $settings = SystemSetting::getAllSettings();
        $locationType = trim((string) $request->input('location_type', StorageLocation::TYPE_DESK_TRAY));
        if (! in_array($locationType, [
            StorageLocation::TYPE_DESK_TRAY,
            StorageLocation::TYPE_FILE_RACK,
        ], true)) {
            $locationType = StorageLocation::TYPE_DESK_TRAY;
        }

        $rawCode = strtoupper(trim((string) ($request->input('location_code') ?: $request->input('box_no') ?: '')));
        $rawCode = preg_replace('/\s+/', '-', $rawCode);
        $request->merge([
            'location_code' => $rawCode,
            'zone_label' => trim((string) $request->input('zone_label')),
            'shelf_no' => trim((string) $request->input('shelf_no')),
        ]);

        $validated = $request->validate([
            'location_code' => 'required|string|max:50|regex:/^[A-Z0-9_-]+$/',
            'zone_label' => 'required|string|max:120',
            'shelf_no' => 'nullable|string|max:80',
            'description' => 'nullable|string|max:255',
            'max_capacity' => 'nullable|integer|min:1|max:1000',
            'purpose' => 'required|string|max:500',
        ]);

        $locationCode = $validated['location_code'];
        if (StorageLocation::whereRaw('UPPER(location_code) = ?', [$locationCode])->exists()) {
            return response()->json([
                'message' => "Location {$locationCode} already exists.",
            ], 422);
        }

        $shelfLabel = $validated['shelf_no'] !== ''
            ? $validated['shelf_no']
            : ($locationType === StorageLocation::TYPE_DESK_TRAY ? 'Main Surface' : 'Main Tier');

        $req = ApprovalRequest::create([
            'type' => 'new_location',
            'status' => 'pending',
            'requested_by' => $user->id,
            'purpose' => trim($validated['purpose']),
            'payload' => [
                'location_type' => $locationType,
                'cabinet_no' => $locationType === StorageLocation::TYPE_DESK_TRAY ? 'TABLES & DESKS' : 'OPEN RACKS',
                'shelf_no' => $shelfLabel,
                'box_no' => $locationCode,
                'location_code' => $locationCode,
                'zone_label' => $validated['zone_label'],
                'description' => $validated['description'] ?? '',
                'max_capacity' => (int) ($validated['max_capacity'] ?? ($settings['default_box_capacity'] ?? 50)),
            ],
        ]);

        AuditLog::record(
            $user,
            'new_location_requested',
            'requests',
            "Submitted new holding location request for {$locationCode} ({$validated['zone_label']}).",
            'approval_request',
            $req->id
        );

        return response()->json(
            $req->load(['requester:id,name,email,role']),
            201
        );
    }

    public function approve(Request $request, $id)
    {
        $this->authorizeApprover($request);
        ApprovalRequest::ensureTableExists();
        Document::ensureHybridColumns();

        $approval = ApprovalRequest::with(['document.storageLocation', 'targetLocation', 'requester'])->findOrFail($id);

        if ($approval->status !== 'pending') {
            return response()->json([
                'message' => "This request has already been {$approval->status}.",
            ], 422);
        }

        $reviewNotes = trim((string) $request->input('review_notes', ''));
        $reviewer = $request->user();

        try {
            DB::transaction(function () use ($approval, $reviewer, $reviewNotes) {
                if ($approval->type === 'checkout') {
                    $document = Document::lockForUpdate()->findOrFail($approval->document_id);
                    if (! in_array($document->physical_status, ['in_archive', 'on_desk'], true)) {
                        throw new \RuntimeException("PR {$document->pr_number} is no longer available for check-out.");
                    }

                    RetrievalLog::create([
                        'document_id' => $document->id,
                        'user_id' => $reviewer->id,
                        'borrower_name' => $approval->borrower_name ?: ($approval->requester?->name ?? 'Supply Staff'),
                        'action' => 'checked_out',
                        'purpose' => trim(($approval->purpose ? $approval->purpose : 'Approved Check-Out Request') . ($reviewNotes ? " • Officer Note: {$reviewNotes}" : '')),
                        'logged_at' => now(),
                    ]);

                    $document->update(['physical_status' => 'checked_out']);

                    AuditLog::record(
                        $reviewer,
                        'checkout_approved',
                        'requests',
                        "Approved & issued check-out for PR {$document->pr_number} / PO {$document->po_number} to {$approval->borrower_name}.",
                        'document',
                        $document->id
                    );
                } elseif ($approval->type === 'release') {
                    $document = Document::lockForUpdate()->findOrFail($approval->document_id);
                    if (! in_array($document->physical_status, ['in_archive', 'on_desk'], true)) {
                        throw new \RuntimeException("PR {$document->pr_number} is no longer available for release.");
                    }

                    $office = trim((string) (($approval->payload ?? [])['released_office'] ?? ''));
                    $receiver = $approval->borrower_name ?: ($approval->requester?->name ?? 'Receiver');
                    $releaseNote = trim(($approval->purpose ?: 'Approved Release Request') . ($reviewNotes ? " • Officer Note: {$reviewNotes}" : ''));
                    $logPurpose = $office !== '' ? "Released to {$office} — {$releaseNote}" : $releaseNote;

                    RetrievalLog::create([
                        'document_id' => $document->id,
                        'user_id' => $reviewer->id,
                        'borrower_name' => $receiver,
                        'action' => 'released',
                        'purpose' => $logPurpose,
                        'logged_at' => now(),
                    ]);

                    $document->update([
                        'physical_status' => 'released',
                        'released_to' => $receiver,
                        'released_office' => $office !== '' ? $office : null,
                        'released_at' => now(),
                        'release_remarks' => $releaseNote,
                    ]);

                    AuditLog::record(
                        $reviewer,
                        'release_approved',
                        'requests',
                        "Approved & officially released PR {$document->pr_number} / PO {$document->po_number} to {$receiver}" . ($office !== '' ? " ({$office})" : '') . '.',
                        'document',
                        $document->id
                    );
                } elseif ($approval->type === 'relocation') {
                    $document = Document::lockForUpdate()->findOrFail($approval->document_id);
                    if (! in_array($document->physical_status, ['in_archive', 'on_desk'], true)) {
                        $statusWord = $document->physical_status === 'released' ? 'Released' : 'Borrowed';
                        throw new \RuntimeException("Cannot approve relocation: PR {$document->pr_number} / PO {$document->po_number} is currently {$statusWord}. Return or re-receive it first.");
                    }
                    $targetBox = StorageLocation::findOrFail($approval->target_storage_location_id);
                    $targetFolder = strtoupper(trim((string) ($approval->target_folder_no ?? '')));

                    if ($targetFolder !== '') {
                        $settings = SystemSetting::getAllSettings();
                        $maxDocsPerFolder = max(1, (int) ($settings['default_folder_capacity'] ?? 10));
                        $currentCount = Document::where('storage_location_id', $targetBox->id)
                            ->whereRaw('LOWER(folder_no) = ?', [strtolower($targetFolder)])
                            ->where('id', '!=', $document->id)
                            ->count();

                        if ($currentCount >= $maxDocsPerFolder) {
                            throw new \RuntimeException("Target Folder \"{$targetFolder}\" inside {$targetBox->location_code} is now full ({$currentCount}/{$maxDocsPerFolder}).");
                        }
                    }

                    $updateData = [
                        'storage_location_id' => $targetBox->id,
                        'folder_no' => $targetFolder,
                    ];
                    if (in_array($document->physical_status, ['in_archive', 'on_desk'], true)) {
                        $updateData['physical_status'] = $targetBox->isActiveSurface() ? 'on_desk' : 'in_archive';
                    }
                    $document->update($updateData);

                    $folderSuffix = $targetFolder !== '' ? " ({$targetFolder})" : ' (Loose / On Surface)';
                    RetrievalLog::create([
                        'document_id' => $document->id,
                        'user_id' => $reviewer->id,
                        'borrower_name' => $reviewer->name,
                        'action' => 'relocated',
                        'purpose' => "Approved relocation to {$targetBox->location_code}{$folderSuffix}" . ($approval->purpose ? " — {$approval->purpose}" : ''),
                        'logged_at' => now(),
                    ]);

                    AuditLog::record(
                        $reviewer,
                        'relocation_approved',
                        'requests',
                        "Approved relocation of PR {$document->pr_number} to {$targetBox->location_code}{$folderSuffix}.",
                        'document',
                        $document->id
                    );
                } elseif ($approval->type === 'new_location') {
                    $payload = $approval->payload ?? [];
                    $locationCode = strtoupper(trim((string) ($payload['location_code'] ?? '')));

                    if ($locationCode === '' || StorageLocation::whereRaw('UPPER(location_code) = ?', [$locationCode])->exists()) {
                        throw new \RuntimeException("Location {$locationCode} already exists or has an invalid code.");
                    }

                    $newLoc = StorageLocation::create([
                        'location_type' => $payload['location_type'] ?? StorageLocation::TYPE_ARCHIVE_BOX,
                        'cabinet_no' => $payload['cabinet_no'],
                        'shelf_no' => $payload['shelf_no'],
                        'box_no' => $payload['box_no'],
                        'location_code' => $locationCode,
                        'zone_label' => $payload['zone_label'] ?? null,
                        'description' => $payload['description'] ?? null,
                        'max_capacity' => (int) ($payload['max_capacity'] ?? 50),
                    ]);

                    AuditLog::record(
                        $reviewer,
                        'new_location_approved',
                        'requests',
                        "Approved & created new Location {$newLoc->location_code}" . ($newLoc->zone_label ? " ({$newLoc->zone_label})" : '') . '.',
                        'storage_location',
                        $newLoc->id
                    );
                }

                $approval->update([
                    'status' => 'approved',
                    'reviewed_by' => $reviewer->id,
                    'review_notes' => $reviewNotes ?: null,
                    'reviewed_at' => now(),
                ]);
            });
        } catch (\RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json([
            'message' => 'Request approved and executed successfully.',
            'request' => $approval->fresh(['requester:id,name,email,role', 'reviewer:id,name,email,role', 'document.storageLocation', 'targetLocation']),
        ]);
    }

    public function reject(Request $request, $id)
    {
        $this->authorizeApprover($request);
        ApprovalRequest::ensureTableExists();

        $approval = ApprovalRequest::with('document')->findOrFail($id);

        if ($approval->status !== 'pending') {
            return response()->json([
                'message' => "This request has already been {$approval->status}.",
            ], 422);
        }

        $reviewNotes = trim((string) $request->input('review_notes', ''));

        $approval->update([
            'status' => 'rejected',
            'reviewed_by' => $request->user()->id,
            'review_notes' => $reviewNotes ?: 'Rejected by reviewer.',
            'reviewed_at' => now(),
        ]);

        AuditLog::record(
            $request->user(),
            'request_rejected',
            'requests',
            "Rejected {$approval->type} request #{$approval->id}" . ($approval->document ? " (PR {$approval->document->pr_number})" : '') . ($reviewNotes ? " — {$reviewNotes}" : '.'),
            'approval_request',
            $approval->id
        );

        return response()->json([
            'message' => 'Request rejected.',
            'request' => $approval->fresh(['requester:id,name,email,role', 'reviewer:id,name,email,role', 'document.storageLocation', 'targetLocation']),
        ]);
    }
}
