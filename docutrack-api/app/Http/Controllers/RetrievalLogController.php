<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Models\Document;
use App\Models\RetrievalLog;
use Carbon\Carbon;
use Illuminate\Http\Request;

class RetrievalLogController extends Controller
{
    public function store(Request $request, Document $document)
    {
        if (! in_array($request->user()->role, ['admin', 'supply_officer'], true)) {
            abort(403, 'Access denied: Supply Staff cannot directly check out, release, or return documents. Please submit a request for Supply Officer approval.');
        }

        Document::ensureHybridColumns();

        $validated = $request->validate([
            'borrower_name' => 'required|string|max:150',
            'action' => 'required|in:checked_out,returned,released,relocated',
            'released_office' => 'nullable|string|max:150',
            'purpose' => 'nullable|string|max:500',
            'logged_at' => 'nullable|date',
        ]);

        $loggedAt = ! empty($validated['logged_at'])
            ? Carbon::parse($validated['logged_at'])->utc()
            : now();

        $office = trim((string) ($validated['released_office'] ?? ''));
        $purposeText = trim((string) ($validated['purpose'] ?? ''));

        $logPurpose = $purposeText;
        if ($validated['action'] === 'released' && $office !== '') {
            $logPurpose = $purposeText !== ''
                ? "Released to {$office} — {$purposeText}"
                : "Released to {$office}";
        }

        $log = RetrievalLog::create([
            'document_id' => $document->id,
            'user_id' => $request->user()->id,
            'borrower_name' => trim($validated['borrower_name']),
            'action' => $validated['action'],
            'purpose' => $logPurpose !== '' ? $logPurpose : null,
            'logged_at' => $loggedAt,
        ]);

        $document->load('storageLocation');
        $defaultRestoredStatus = 'on_desk';

        if ($validated['action'] === 'released') {
            $document->update([
                'physical_status' => 'released',
                'released_to' => trim($validated['borrower_name']),
                'released_office' => $office !== '' ? $office : null,
                'released_at' => $loggedAt,
                'release_remarks' => $purposeText !== '' ? $purposeText : null,
            ]);
        } elseif ($validated['action'] === 'checked_out') {
            $document->update([
                'physical_status' => 'checked_out',
            ]);
        } else {
            $document->update([
                'physical_status' => $defaultRestoredStatus,
                'released_to' => null,
                'released_office' => null,
                'released_at' => null,
                'release_remarks' => null,
            ]);
        }

        $auditAction = match ($validated['action']) {
            'checked_out' => 'document_checked_out',
            'released' => 'document_released',
            default => 'document_returned',
        };
        $auditDesc = match ($validated['action']) {
            'checked_out' => "Issued check-out for PR {$document->pr_number} / PO {$document->po_number} (Borrower: {$validated['borrower_name']}).",
            'released' => "Officially released PR {$document->pr_number} / PO {$document->po_number} to {$validated['borrower_name']}" . ($office !== '' ? " ({$office})" : '') . '.',
            default => "Logged return / receipt of PR {$document->pr_number} / PO {$document->po_number} (Handled by / From: {$validated['borrower_name']}).",
        };

        AuditLog::record(
            $request->user(),
            $auditAction,
            'documents',
            $auditDesc,
            'document',
            $document->id
        );

        return response()->json($log->load('document.storageLocation'), 201);
    }
}