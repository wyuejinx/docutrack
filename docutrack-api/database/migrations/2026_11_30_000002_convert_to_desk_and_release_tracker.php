<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('documents')) {
            DB::table('documents')
                ->where('physical_status', 'in_archive')
                ->update(['physical_status' => 'on_desk']);
        }

        if (Schema::hasTable('storage_locations')) {
            $presetTables = [
                ['zone_label' => 'Receiving Table', 'shelf_no' => 'Incoming PR / PO', 'description' => 'Newly received active PR & PO documents'],
                ['zone_label' => 'Supply Officer Desk', 'shelf_no' => 'Active Processing', 'description' => 'Documents currently being reviewed or signed'],
                ['zone_label' => 'For Release Counter', 'shelf_no' => 'For Release Tray', 'description' => 'Ready for pickup or routing to offices'],
                ['zone_label' => 'Pending Follow-Up Table', 'shelf_no' => 'Waiting Documents', 'description' => 'PR/PO records awaiting supporting papers'],
                ['zone_label' => 'Active Reference Desk', 'shelf_no' => 'Current Year Stack', 'description' => 'Frequently accessed current-year records'],
            ];

            $existingCodes = DB::table('storage_locations')
                ->where('location_type', '!=', 'archive_box')
                ->pluck('location_code')
                ->map(fn ($c) => strtoupper((string) $c))
                ->all();
            $usedCodes = array_flip($existingCodes);

            $legacyBoxes = DB::table('storage_locations')
                ->where(function ($q) {
                    $q->where('location_type', 'archive_box')
                      ->orWhereNull('location_type')
                      ->orWhere('location_type', '');
                })
                ->orderBy('id')
                ->get();

            $tblSeq = 1;
            foreach ($legacyBoxes as $idx => $box) {
                while (isset($usedCodes['TBL-' . str_pad((string) $tblSeq, 2, '0', STR_PAD_LEFT)])) {
                    $tblSeq++;
                }
                $newCode = 'TBL-' . str_pad((string) $tblSeq, 2, '0', STR_PAD_LEFT);
                $usedCodes[$newCode] = true;
                $tblSeq++;

                $preset = $presetTables[$idx] ?? [
                    'zone_label' => "Supply Table " . ($idx + 1),
                    'shelf_no' => 'Main Surface',
                    'description' => $box->description ?: 'Active PR & PO holding table',
                ];

                DB::table('storage_locations')
                    ->where('id', $box->id)
                    ->update([
                        'location_type' => 'desk_tray',
                        'cabinet_no' => 'TABLES & DESKS',
                        'shelf_no' => $preset['shelf_no'],
                        'box_no' => $newCode,
                        'location_code' => $newCode,
                        'zone_label' => $preset['zone_label'],
                        'description' => $preset['description'],
                    ]);
            }
        }

        if (Schema::hasTable('system_settings')) {
            DB::table('system_settings')
                ->where('key', 'system_subtitle')
                ->whereIn('value', ['PR & PO Physical Archival Locator System', 'PR & PO Physical Locator & Release System'])
                ->update(['value' => 'PR & PO Desk & Release Tracking System']);

            DB::table('system_settings')
                ->where('key', 'archive_heading')
                ->whereIn('value', ['PR & PO Physical Archive', 'PR & PO Physical Locator'])
                ->update(['value' => 'PR & PO Desk & Release Locator']);

            DB::table('system_settings')
                ->where('key', 'archive_description')
                ->whereIn('value', [
                    'Locate and manage physical documents across storage boxes.',
                    'Track active PR/PO documents on tables, racks, releases, and archive storage boxes.',
                ])
                ->update(['value' => 'Locate and track active PR & PO documents across Supply Section tables, trays, and official releases.']);
        }
    }

    public function down(): void
    {
        // One-way data normalization migration
    }
};
