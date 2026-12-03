<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Models\StorageLocation;
use App\Models\SystemSetting;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class StorageLocationController extends Controller
{
    protected function authorizeLocationManager(Request $request): void
    {
        if (! in_array($request->user()->role, ['admin', 'supply_officer'], true)) {
            abort(403, 'Access denied: Only Supply Head (System Admin) and Supply Officer can add or edit storage locations.');
        }
    }

    protected function authorizeAdmin(Request $request): void
    {
        if ($request->user()->role !== 'admin') {
            abort(403, 'Access denied: Only Supply Head (System Admin) can permanently delete storage boxes.');
        }
    }
    public function index()
    {
        StorageLocation::ensureHybridColumns();
        $locations = StorageLocation::withCount('documents')->orderBy('location_code')->get();

        $folderStats = DB::table('documents')
            ->select('storage_location_id', 'folder_no', DB::raw('COUNT(*) as documents_count'))
            ->where('folder_no', '!=', '')
            ->groupBy('storage_location_id', 'folder_no')
            ->orderBy('folder_no')
            ->get()
            ->groupBy('storage_location_id');

        $locations->each(function ($loc) use ($folderStats) {
            $loc->location_type = in_array($loc->location_type, [StorageLocation::TYPE_DESK_TRAY, StorageLocation::TYPE_FILE_RACK], true)
                ? $loc->location_type
                : StorageLocation::TYPE_DESK_TRAY;
            $loc->folders = ($folderStats->get($loc->id) ?? collect())
                ->map(fn ($row) => [
                    'folder_no' => strtoupper(trim((string) $row->folder_no)),
                    'documents_count' => (int) $row->documents_count,
                ])
                ->values()
                ->all();
        });

        return $locations;
    }

    protected function validateBoxRequest(Request $request): array
    {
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
            'location_type' => $locationType,
            'location_code' => $rawCode,
            'zone_label' => trim((string) $request->input('zone_label')),
            'shelf_no' => trim((string) $request->input('shelf_no')),
        ]);

        $validated = $request->validate([
            'location_type' => 'required|in:desk_tray,file_rack',
            'location_code' => 'required|string|max:50|regex:/^[A-Z0-9_-]+$/',
            'zone_label' => 'required|string|max:120',
            'shelf_no' => 'nullable|string|max:80',
            'description' => 'nullable|string|max:255',
            'max_capacity' => 'nullable|integer|min:1|max:1000',
        ], [
            'location_code.required' => 'Location Code is required (e.g., TBL-01 or RCK-01).',
            'location_code.regex' => 'Location Code may only contain letters, numbers, dashes, or underscores (e.g., TBL-01).',
            'zone_label.required' => $locationType === StorageLocation::TYPE_DESK_TRAY
                ? 'Table / Desk Name is required (e.g., Supply Officer Table).'
                : 'Rack / Organizer Name is required (e.g., Active FY 2026 Rack).',
        ]);

        $validated['cabinet_no'] = $locationType === StorageLocation::TYPE_DESK_TRAY ? 'TABLES & DESKS' : 'OPEN RACKS';
        $validated['shelf_no'] = $validated['shelf_no'] !== ''
            ? $validated['shelf_no']
            : ($locationType === StorageLocation::TYPE_DESK_TRAY ? 'Main Surface' : 'Main Tier');
        $validated['box_no'] = $validated['location_code'];

        return $validated;
    }

    public function store(Request $request)
    {
        $this->authorizeLocationManager($request);
        StorageLocation::ensureHybridColumns();
        $validated = $this->validateBoxRequest($request);
        $validated['max_capacity'] = $validated['max_capacity'] ?? 50;

        if (StorageLocation::whereRaw('UPPER(location_code) = ?', [$validated['location_code']])->exists()) {
            return response()->json([
                'message' => "Cannot add location: {$validated['location_code']} already exists.",
            ], 422);
        }

        $location = StorageLocation::create($validated);
        $location->loadCount('documents');

        $typeLabel = match ($location->location_type) {
            StorageLocation::TYPE_DESK_TRAY => 'Table / Desk Tray',
            StorageLocation::TYPE_FILE_RACK => 'Open File Rack',
            default => 'Storage Box',
        };
        $nameSuffix = $location->zone_label ? " — {$location->zone_label}" : '';

        AuditLog::record(
            $request->user(),
            'location_created',
            'locations',
            "Created {$typeLabel} {$location->location_code}{$nameSuffix} (capacity: {$location->max_capacity}).",
            'storage_location',
            $location->id
        );

        return response()->json($location, 201);
    }

    public function show($id)
    {
        StorageLocation::ensureHybridColumns();
        $location = StorageLocation::with([
            'documents' => fn ($query) => $query->orderByDesc('created_at')->orderByDesc('id'),
        ])->findOrFail($id);
        return response()->json($location);
    }

    public function update(Request $request, $id)
    {
        $this->authorizeLocationManager($request);
        StorageLocation::ensureHybridColumns();
        $location = StorageLocation::findOrFail($id);

        $validated = $this->validateBoxRequest($request);
        $validated['max_capacity'] = $validated['max_capacity'] ?? $location->max_capacity ?? 50;

        $duplicate = StorageLocation::whereRaw('UPPER(location_code) = ?', [$validated['location_code']])
            ->where('id', '!=', $location->id)
            ->exists();

        if ($duplicate) {
            return response()->json([
                'message' => "Cannot update location: Another location with code {$validated['location_code']} already exists.",
            ], 422);
        }

        $location->update($validated);
        $location->loadCount('documents');

        AuditLog::record(
            $request->user(),
            'location_updated',
            'locations',
            "Updated Storage Location {$location->location_code}" . ($location->zone_label ? " ({$location->zone_label})" : '') . '.',
            'storage_location',
            $location->id
        );

        return response()->json($location);
    }

    public function destroy(Request $request, $id)
    {
        $this->authorizeAdmin($request);
        $location = StorageLocation::with('documents')->withCount('documents')->findOrFail($id);

        if ($location->documents_count > 0 && ! $request->boolean('force')) {
            return response()->json([
                'message' => "Box {$location->location_code} still contains {$location->documents_count} archived folder(s). Check \"Also delete all archived folders inside this box\" or move those folders first.",
            ], 422);
        }

        $code = $location->location_code;
        $docCount = $location->documents_count;

        DB::transaction(function () use ($location) {
            foreach ($location->documents as $doc) {
                if ($doc->pdf_file_path) {
                    Storage::disk('public')->delete($doc->pdf_file_path);
                }
                $doc->delete();
            }

            $location->delete();
        });

        AuditLog::record(
            $request->user(),
            'location_deleted',
            'locations',
            "Permanently deleted Storage Box {$code}" . ($docCount > 0 ? " along with {$docCount} archived document(s)." : '.'),
            'storage_location',
            (int) $id
        );

        return response()->json([
            'message' => "Storage box {$code} deleted successfully.",
            'deleted_id' => (int) $id,
        ]);
    }
}