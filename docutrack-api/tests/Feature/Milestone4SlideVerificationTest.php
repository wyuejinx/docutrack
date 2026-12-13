<?php

namespace Tests\Feature;

use App\Models\Document;
use App\Models\StorageLocation;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/**
 * Exact 1-to-1 automated verification of Milestone 4 Presentation Stage 5 test cases (TC-01 to TC-07).
 */
class Milestone4SlideVerificationTest extends TestCase
{
    use RefreshDatabase;

    private function seedActorsAndDesks(): array
    {
        $admin = User::create([
            'name' => 'Supply Section Head',
            'email' => 'head@zppsu.edu.ph',
            'password' => Hash::make('head123'),
            'role' => 'admin',
            'is_active' => true,
        ]);

        $officer = User::create([
            'name' => 'Supply Officer',
            'email' => 'officer@zppsu.edu.ph',
            'password' => Hash::make('officer123'),
            'role' => 'supply_officer',
            'is_active' => true,
        ]);

        $staff = User::create([
            'name' => 'Supply Staff',
            'email' => 'staff@zppsu.edu.ph',
            'password' => Hash::make('staff123'),
            'role' => 'supply_staff',
            'is_active' => true,
        ]);

        $tbl1 = StorageLocation::create([
            'location_type' => StorageLocation::TYPE_DESK_TRAY,
            'cabinet_no' => 'TABLES & DESKS',
            'shelf_no' => 'Incoming Tray',
            'box_no' => 'TBL-01',
            'location_code' => 'TBL-01',
            'zone_label' => 'Receiving Table',
            'max_capacity' => 50,
            'is_full' => false,
        ]);

        $tbl2 = StorageLocation::create([
            'location_type' => StorageLocation::TYPE_DESK_TRAY,
            'cabinet_no' => 'TABLES & DESKS',
            'shelf_no' => 'For Release Tray',
            'box_no' => 'TBL-02',
            'location_code' => 'TBL-02',
            'zone_label' => 'For Release Counter',
            'max_capacity' => 50,
            'is_full' => false,
        ]);

        return [$admin, $officer, $staff, $tbl1, $tbl2];
    }

    public function test_tc_01_search_known_pr_number_returns_record_with_exact_location(): void
    {
        [, $officer, $staff, $tbl1] = $this->seedActorsAndDesks();

        Document::create([
            'pr_number' => 'PR-2026-0142',
            'po_number' => 'PO-2026-0098',
            'title_particulars' => 'Bond Paper A4 & Office Supplies',
            'supplier_name' => 'Zamboanga Paper Mart',
            'end_user_unit' => 'Registrar Office',
            'date_completed' => '2026-12-01',
            'storage_location_id' => $tbl1->id,
            'folder_no' => '',
            'physical_status' => 'on_desk',
            'encoded_by' => $officer->id,
        ]);

        $this->actingAs($staff, 'sanctum')
            ->getJson('/api/documents?search=PR-2026-0142')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.pr_number', 'PR-2026-0142')
            ->assertJsonPath('data.0.storage_location.location_code', 'TBL-01')
            ->assertJsonPath('data.0.storage_location.zone_label', 'Receiving Table');
    }

    public function test_tc_02_duplicate_pr_number_is_rejected_and_names_existing_record(): void
    {
        [, $officer, , $tbl1] = $this->seedActorsAndDesks();

        Document::create([
            'pr_number' => 'PR-2026-0142',
            'po_number' => 'PO-2026-0098',
            'title_particulars' => 'Original Record',
            'supplier_name' => 'ABC Trading',
            'end_user_unit' => 'CICS',
            'date_completed' => '2026-12-01',
            'storage_location_id' => $tbl1->id,
            'folder_no' => '',
            'physical_status' => 'on_desk',
            'encoded_by' => $officer->id,
        ]);

        $resp = $this->actingAs($officer, 'sanctum')
            ->postJson('/api/documents', [
                'pr_number' => 'PR-2026-0142',
                'po_number' => 'PO-2026-0999',
                'title_particulars' => 'Duplicate Attempt',
                'supplier_name' => 'XYZ Trading',
                'end_user_unit' => 'CICS',
                'date_completed' => '2026-12-02',
                'storage_location_id' => $tbl1->id,
            ]);

        $resp->assertStatus(422);
        $this->assertStringContainsString('PR-2026-0142', (string) $resp->json('message'));
    }

    public function test_tc_03_quantity_12_and_unit_price_250_computes_total_3000(): void
    {
        [, $officer, , $tbl1] = $this->seedActorsAndDesks();

        $resp = $this->actingAs($officer, 'sanctum')
            ->postJson('/api/documents', [
                'pr_number' => 'PR-2026-0300',
                'po_number' => 'PO-2026-0300',
                'title_particulars' => 'Ink Cartridges',
                'supplier_name' => 'Office Supply Co.',
                'end_user_unit' => 'Guidance Office',
                'quantity' => 12,
                'unit_price' => 250.00,
                'date_completed' => '2026-12-02',
                'storage_location_id' => $tbl1->id,
            ]);

        $resp->assertStatus(201);
        $this->assertEquals(3000.00, (float) $resp->json('total_amount'));
    }

    public function test_tc_04_relocating_borrowed_document_is_blocked_with_message(): void
    {
        [, $officer, $staff, $tbl1, $tbl2] = $this->seedActorsAndDesks();

        $doc = Document::create([
            'pr_number' => 'PR-2026-0400',
            'po_number' => 'PO-2026-0400',
            'title_particulars' => 'Borrowed File',
            'supplier_name' => 'TechHub',
            'end_user_unit' => 'Engineering',
            'date_completed' => '2026-12-02',
            'storage_location_id' => $tbl1->id,
            'folder_no' => '',
            'physical_status' => 'checked_out',
            'encoded_by' => $officer->id,
        ]);

        $resp = $this->actingAs($staff, 'sanctum')
            ->postJson('/api/requests', [
                'type' => 'relocation',
                'document_id' => $doc->id,
                'target_storage_location_id' => $tbl2->id,
                'purpose' => 'Try moving borrowed file',
            ]);

        $resp->assertStatus(422);
        $this->assertNotEmpty($resp->json('message'));
    }

    public function test_tc_05_release_without_receiver_is_blocked_as_required(): void
    {
        [, $officer, , $tbl1] = $this->seedActorsAndDesks();

        $doc = Document::create([
            'pr_number' => 'PR-2026-0500',
            'po_number' => 'PO-2026-0500',
            'title_particulars' => 'Printer Unit',
            'supplier_name' => 'EPSON PH',
            'end_user_unit' => 'Accounting Office',
            'date_completed' => '2026-12-02',
            'storage_location_id' => $tbl1->id,
            'folder_no' => '',
            'physical_status' => 'on_desk',
            'encoded_by' => $officer->id,
        ]);

        $this->actingAs($officer, 'sanctum')
            ->postJson("/api/documents/{$doc->id}/logs", [
                'borrower_name' => '',
                'action' => 'released',
                'released_office' => 'Accounting Office',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['borrower_name']);
    }

    public function test_tc_06_staff_calling_officer_function_is_denied_by_server(): void
    {
        [, , $staff, $tbl1] = $this->seedActorsAndDesks();

        $this->actingAs($staff, 'sanctum')
            ->postJson('/api/documents', [
                'pr_number' => 'PR-2026-0600',
                'po_number' => 'PO-2026-0600',
                'title_particulars' => 'Unauthorized Entry',
                'supplier_name' => 'Vendor',
                'end_user_unit' => 'Supply',
                'date_completed' => '2026-12-02',
                'storage_location_id' => $tbl1->id,
            ])
            ->assertStatus(403);
    }

    public function test_tc_07_restore_json_backup_restores_records_and_keeps_passwords(): void
    {
        [$admin, $officer, $staff, $tbl1] = $this->seedActorsAndDesks();

        Document::create([
            'pr_number' => 'PR-2026-0700',
            'po_number' => 'PO-2026-0700',
            'title_particulars' => 'Backed Up Record',
            'supplier_name' => 'Reliable Supply',
            'end_user_unit' => 'Budget Office',
            'date_completed' => '2026-12-02',
            'storage_location_id' => $tbl1->id,
            'folder_no' => '',
            'physical_status' => 'on_desk',
            'encoded_by' => $officer->id,
        ]);

        $backupJson = $this->actingAs($admin, 'sanctum')
            ->get('/api/backup/export')
            ->assertOk()
            ->getContent();

        // Update staff password after backup & remove record
        $this->actingAs($staff, 'sanctum')
            ->putJson('/api/account/password', [
                'current_password' => 'staff123',
                'new_password' => 'updatedPass2026',
                'new_password_confirmation' => 'updatedPass2026',
            ])
            ->assertOk();

        Document::query()->delete();
        $this->assertEquals(0, Document::count());

        // Restore JSON backup
        $this->actingAs($admin, 'sanctum')
            ->postJson('/api/backup/restore', ['backup_json' => $backupJson])
            ->assertOk();

        $this->assertEquals(1, Document::where('pr_number', 'PR-2026-0700')->count());
        $staff->refresh();
        $this->assertTrue(Hash::check('updatedPass2026', $staff->password));
    }
}
