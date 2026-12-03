<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Models\Document;
use App\Models\RetrievalLog;
use App\Models\StorageLocation;
use App\Models\SystemSetting;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

class DocumentController extends Controller
{
    protected function authorizeRecordManager(Request $request): void
    {
        if (! in_array($request->user()->role, ['admin', 'supply_officer'], true)) {
            abort(403, 'Access denied: Only Supply Head (System Admin) and Supply Officer can archive or modify PR/PO records.');
        }
    }

    protected function authorizeAdmin(Request $request): void
    {
        if ($request->user()->role !== 'admin') {
            abort(403, 'Access denied: Only Supply Head (System Admin) can permanently delete archived documents.');
        }
    }
    protected function findFormatError(array $validated, ?StorageLocation $targetLocation = null): ?string
    {
        $settings = SystemSetting::getAllSettings();
        if (! ($settings['enforce_pr_po_format'] ?? true)) {
            return null;
        }

        $prPrefix = strtoupper(trim((string) ($settings['pr_prefix'] ?? '')));
        $poPrefix = strtoupper(trim((string) ($settings['po_prefix'] ?? '')));
        $folderPrefix = strtoupper(trim((string) ($settings['folder_prefix'] ?? '')));

        $pr = strtoupper(trim((string) $validated['pr_number']));
        $po = strtoupper(trim((string) $validated['po_number']));
        $folder = strtoupper(trim((string) ($validated['folder_no'] ?? '')));

        if ($prPrefix !== '' && ! preg_match('/^' . preg_quote($prPrefix, '/') . '[A-Z0-9-]*\d[A-Z0-9-]*$/', $pr)) {
            return "PR Number must follow the Admin-required code format starting with \"{$prPrefix}\" (e.g., {$prPrefix}0142).";
        }

        if ($poPrefix !== '' && ! preg_match('/^' . preg_quote($poPrefix, '/') . '[A-Z0-9-]*\d[A-Z0-9-]*$/', $po)) {
            return "PO Number must follow the Admin-required code format starting with \"{$poPrefix}\" (e.g., {$poPrefix}0098).";
        }

        if ($folder !== '' && $folderPrefix !== '' && ! preg_match('/^' . preg_quote($folderPrefix, '/') . '\d+$/', $folder)) {
            return "Folder / Stack No. must follow the Admin-required code format starting with \"{$folderPrefix}\" (e.g., {$folderPrefix}01), or leave blank for loose documents on table.";
        }

        return null;
    }

    protected function findDuplicateError(array $validated, ?int $ignoreId = null): ?string
    {
        $pr = trim($validated['pr_number']);
        $po = trim($validated['po_number']);
        $folder = trim((string) ($validated['folder_no'] ?? ''));
        $boxId = (int) $validated['storage_location_id'];

        $prQuery = Document::whereRaw('LOWER(pr_number) = ?', [strtolower($pr)]);
        if ($ignoreId !== null) {
            $prQuery->where('id', '!=', $ignoreId);
        }
        if ($prQuery->exists()) {
            return "Cannot record: PR Number \"{$pr}\" already exists in the system.";
        }

        $poQuery = Document::whereRaw('LOWER(po_number) = ?', [strtolower($po)]);
        if ($ignoreId !== null) {
            $poQuery->where('id', '!=', $ignoreId);
        }
        if ($poQuery->exists()) {
            return "Cannot record: PO Number \"{$po}\" already exists in the system.";
        }

        if ($folder !== '') {
            $folderQuery = Document::where('storage_location_id', $boxId)
                ->whereRaw('LOWER(folder_no) = ?', [strtolower($folder)]);
            if ($ignoreId !== null) {
                $folderQuery->where('id', '!=', $ignoreId);
            }
            $settings = SystemSetting::getAllSettings();
            $maxDocsPerFolder = max(1, (int) ($settings['default_folder_capacity'] ?? 10));
            $currentFolderDocs = $folderQuery->count();
            if ($currentFolderDocs >= $maxDocsPerFolder) {
                $boxCode = StorageLocation::where('id', $boxId)->value('location_code') ?? "Location #{$boxId}";
                return "Cannot save: Folder \"{$folder}\" inside {$boxCode} is already full ({$currentFolderDocs}/{$maxDocsPerFolder} documents). Please select another folder with available space or start a new folder.";
            }
        }

        return null;
    }

    public function index(Request $request)
    {
        Document::ensureQuantityColumns();
        Document::ensureHybridColumns();

        $query = Document::with(['storageLocation', 'encoder:id,name']);

        if ($search = $request->query('search')) {
            $query->where(function ($q) use ($search) {
                $q->where('pr_number', 'LIKE', "%{$search}%")
                  ->orWhere('po_number', 'LIKE', "%{$search}%")
                  ->orWhere('supplier_name', 'LIKE', "%{$search}%")
                  ->orWhere('title_particulars', 'LIKE', "%{$search}%")
                  ->orWhere('end_user_unit', 'LIKE', "%{$search}%")
                  ->orWhere('released_to', 'LIKE', "%{$search}%")
                  ->orWhere('released_office', 'LIKE', "%{$search}%");
            });
        }

        if ($status = $request->query('physical_status')) {
            $query->where('physical_status', $status);
        }

        return $query->orderByDesc('created_at')->orderByDesc('id')->paginate(20);
    }

    public function store(Request $request)
    {
        $this->authorizeRecordManager($request);
        Document::ensureQuantityColumns();
        Document::ensureHybridColumns();

        $validated = $request->validate([
            'pr_number' => 'required|string',
            'po_number' => 'required|string',
            'title_particulars' => 'required|string',
            'supplier_name' => 'required|string',
            'end_user_unit' => 'required|string',
            'quantity' => 'nullable|integer|min:1',
            'unit_price' => 'nullable|numeric|min:0',
            'total_amount' => 'nullable|numeric|min:0',
            'date_completed' => 'required|date',
            'storage_location_id' => 'required|exists:storage_locations,id',
            'folder_no' => 'nullable|string|max:60',
        ]);

        $targetLocation = StorageLocation::findOrFail($validated['storage_location_id']);

        $validated['pr_number'] = trim($validated['pr_number']);
        $validated['po_number'] = trim($validated['po_number']);
        $validated['folder_no'] = strtoupper(trim((string) ($validated['folder_no'] ?? '')));
        $validated['quantity'] = max(1, (int) ($validated['quantity'] ?? 1));
        $validated['physical_status'] = 'on_desk';

        if (isset($validated['unit_price']) && $validated['unit_price'] !== null && $validated['unit_price'] !== '') {
            $validated['total_amount'] = round($validated['quantity'] * (float) $validated['unit_price'], 2);
        }

        if ($formatError = $this->findFormatError($validated, $targetLocation)) {
            return response()->json(['message' => $formatError], 422);
        }

        if ($duplicateError = $this->findDuplicateError($validated)) {
            return response()->json(['message' => $duplicateError], 422);
        }

        $validated['encoded_by'] = $request->user()->id;

        $document = Document::create($validated);
        $document->load(['storageLocation', 'encoder:id,name']);

        $locDesc = $document->storageLocation?->zone_label
            ? "{$document->storageLocation->location_code} ({$document->storageLocation->zone_label})"
            : ($document->storageLocation?->location_code ?? 'Location');

        AuditLog::record(
            $request->user(),
            $targetLocation->isActiveSurface() ? 'document_logged' : 'document_archived',
            'documents',
            ($targetLocation->isActiveSurface() ? 'Logged active ' : 'Recorded ') . "PR {$document->pr_number} / PO {$document->po_number} at {$locDesc}.",
            'document',
            $document->id
        );

        return response()->json($document, 201);
    }

    public function show(Document $document)
    {
        Document::ensureHybridColumns();
        return $document->load(['storageLocation', 'encoder:id,name', 'retrievalLogs.user:id,name']);
    }

    public function update(Request $request, Document $document)
    {
        $this->authorizeRecordManager($request);
        Document::ensureQuantityColumns();
        Document::ensureHybridColumns();

        $validated = $request->validate([
            'pr_number' => 'required|string',
            'po_number' => 'required|string',
            'title_particulars' => 'required|string',
            'supplier_name' => 'required|string',
            'end_user_unit' => 'required|string',
            'quantity' => 'nullable|integer|min:1',
            'unit_price' => 'nullable|numeric|min:0',
            'total_amount' => 'nullable|numeric|min:0',
            'date_completed' => 'required|date',
            'storage_location_id' => 'required|exists:storage_locations,id',
            'folder_no' => 'nullable|string|max:60',
        ]);

        $targetLocation = StorageLocation::findOrFail($validated['storage_location_id']);

        $validated['pr_number'] = trim($validated['pr_number']);
        $validated['po_number'] = trim($validated['po_number']);
        $validated['folder_no'] = strtoupper(trim((string) ($validated['folder_no'] ?? '')));
        $validated['quantity'] = max(1, (int) ($validated['quantity'] ?? 1));

        if (isset($validated['unit_price']) && $validated['unit_price'] !== null && $validated['unit_price'] !== '') {
            $validated['total_amount'] = round($validated['quantity'] * (float) $validated['unit_price'], 2);
        }

        if ($formatError = $this->findFormatError($validated, $targetLocation)) {
            return response()->json(['message' => $formatError], 422);
        }

        if ($duplicateError = $this->findDuplicateError($validated, $document->id)) {
            return response()->json(['message' => $duplicateError], 422);
        }

        $oldLocationId = $document->storage_location_id;

        if ((int) $oldLocationId !== (int) $validated['storage_location_id'] && ! in_array($document->physical_status, ['in_archive', 'on_desk'], true)) {
            $statusWord = $document->physical_status === 'released' ? 'Released' : 'Borrowed';
            return response()->json([
                'message' => "Cannot relocate PR {$document->pr_number} / PO {$document->po_number} while its status is {$statusWord}. Return or re-receive the document first.",
            ], 422);
        }

        // If moving between an active table/rack and an archive box while not checked out or released, sync status automatically
        if (in_array($document->physical_status, ['in_archive', 'on_desk'], true)) {
            $validated['physical_status'] = $targetLocation->isActiveSurface() ? 'on_desk' : 'in_archive';
        }

        $document->update($validated);
        $document->load('storageLocation');

        if ((int) $oldLocationId !== (int) $document->storage_location_id) {
            $locLabel = $document->storageLocation?->zone_label
                ? "{$document->storageLocation->location_code} — {$document->storageLocation->zone_label}"
                : ($document->storageLocation?->location_code ?? 'Location');

            RetrievalLog::create([
                'document_id' => $document->id,
                'user_id' => $request->user()->id,
                'borrower_name' => $request->user()->name ?? 'Supply Officer',
                'action' => 'relocated',
                'purpose' => "Moved to {$locLabel}",
                'logged_at' => now(),
            ]);

            AuditLog::record(
                $request->user(),
                'document_relocated',
                'documents',
                "Relocated PR {$document->pr_number} / PO {$document->po_number} to {$locLabel}.",
                'document',
                $document->id
            );
        } else {
            AuditLog::record(
                $request->user(),
                'document_updated',
                'documents',
                "Updated record details for PR {$document->pr_number} / PO {$document->po_number}.",
                'document',
                $document->id
            );
        }

        return response()->json($document);
    }

    public function destroy(Request $request, Document $document)
    {
        $this->authorizeRecordManager($request);

        $pr = $document->pr_number;
        $po = $document->po_number;
        $docId = $document->id;

        if ($document->pdf_file_path) {
            Storage::disk('public')->delete($document->pdf_file_path);
        }

        $document->delete();

        AuditLog::record(
            $request->user(),
            'document_deleted',
            'documents',
            "Permanently deleted PR {$pr} / PO {$po}.",
            'document',
            $docId
        );

        return response()->json(['message' => 'Archived document deleted successfully.']);
    }
}