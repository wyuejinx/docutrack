<?php

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\Document;
use App\Models\StorageLocation;
use App\Models\SystemSetting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class DocuTrackSystemTest extends TestCase
{
    use RefreshDatabase;

    private function createStakeholders(): array
    {
        $admin = User::create([
            'name' => 'Supply Section Head',
            'email' => 'admin@docutrack.local',
            'password' => Hash::make('admin123'),
            'role' => 'admin',
            'is_active' => true,
        ]);

        $officer = User::create([
            'name' => 'Supply Officer',
            'email' => 'officer@docutrack.local',
            'password' => Hash::make('officer123'),
            'role' => 'supply_officer',
            'is_active' => true,
        ]);

        $staff = User::create([
            'name' => 'Supply Staff',
            'email' => 'staff@docutrack.local',
            'password' => Hash::make('staff123'),
            'role' => 'supply_staff',
            'is_active' => true,
        ]);

        return [$admin, $officer, $staff];
    }

    private function createDesk(string $code = 'TBL-01', string $zone = 'Receiving Table'): StorageLocation
    {
        return StorageLocation::create([
            'location_type' => StorageLocation::TYPE_DESK_TRAY,
            'cabinet_no' => 'TABLES & DESKS',
            'shelf_no' => 'Incoming PR / PO',
            'box_no' => $code,
            'location_code' => $code,
            'zone_label' => $zone,
            'description' => 'Primary receiving desk',
            'max_capacity' => 50,
            'is_full' => false,
        ]);
    }

    public function test_public_settings_and_registration_require_admin_approval(): void
    {
        [$admin] = $this->createStakeholders();

        $this->getJson('/api/settings/public')
            ->assertOk()
            ->assertJsonStructure(['institution_name', 'office_name', 'system_subtitle', 'time_format']);

        $reg = $this->postJson('/api/register', [
            'name' => 'New Supply Staff',
            'email' => 'newstaff@docutrack.local',
            'password' => 'secret123',
            'role' => 'supply_staff',
        ]);

        $reg->assertStatus(201);
        $newUserId = $reg->json('user.id');

        // Pending user cannot log in before approval
        $this->postJson('/api/login', [
            'email' => 'newstaff@docutrack.local',
            'password' => 'secret123',
        ])->assertStatus(403);

        // Admin approves the pending user
        $this->actingAs($admin, 'sanctum')
            ->putJson("/api/users/{$newUserId}", [
                'name' => 'New Supply Staff',
                'email' => 'newstaff@docutrack.local',
                'role' => 'supply_staff',
                'is_active' => true,
            ])
            ->assertOk();

        // Case-insensitive login now succeeds and issues Sanctum token
        $login = $this->postJson('/api/login', [
            'email' => 'NEWSTAFF@docutrack.local',
            'password' => 'secret123',
        ]);

        $login->assertOk()->assertJsonStructure(['user', 'token']);

        // Invalid password is rejected
        $this->postJson('/api/login', [
            'email' => 'newstaff@docutrack.local',
            'password' => 'wrongpass',
        ])->assertStatus(401);
    }

    public function test_self_service_password_update_works_for_all_stakeholders(): void
    {
        [, , $staff] = $this->createStakeholders();

        // Wrong current password rejected
        $this->actingAs($staff, 'sanctum')
            ->putJson('/api/account/password', [
                'current_password' => 'wrong123',
                'new_password' => 'newstaff456',
                'new_password_confirmation' => 'newstaff456',
            ])
            ->assertStatus(422);

        // Reusing same password rejected
        $this->actingAs($staff, 'sanctum')
            ->putJson('/api/account/password', [
                'current_password' => 'staff123',
                'new_password' => 'staff123',
                'new_password_confirmation' => 'staff123',
            ])
            ->assertStatus(422);

        // Valid password update succeeds
        $this->actingAs($staff, 'sanctum')
            ->putJson('/api/account/password', [
                'current_password' => 'staff123',
                'new_password' => 'newstaff456',
                'new_password_confirmation' => 'newstaff456',
            ])
            ->assertOk()
            ->assertJson(['message' => 'Password changed successfully!']);

        $staff->refresh();
        $this->assertTrue(Hash::check('newstaff456', $staff->password));
    }

    public function test_storage_location_crud_and_role_restrictions(): void
    {
        [$admin, $officer, $staff] = $this->createStakeholders();

        // Staff cannot create a table directly
        $this->actingAs($staff, 'sanctum')
            ->postJson('/api/locations', [
                'location_type' => 'desk_tray',
                'location_code' => 'TBL-01',
                'zone_label' => 'Receiving Table',
            ])
            ->assertStatus(403);

        // Officer can create a table and an open rack
        $create = $this->actingAs($officer, 'sanctum')
            ->postJson('/api/locations', [
                'location_type' => 'desk_tray',
                'location_code' => 'TBL-01',
                'zone_label' => 'Receiving Table',
                'shelf_no' => 'Incoming Tray',
                'max_capacity' => 50,
            ]);
        $create->assertStatus(201)->assertJsonPath('location_code', 'TBL-01');
        $locId = $create->json('id');

        // Duplicate code rejected
        $this->actingAs($officer, 'sanctum')
            ->postJson('/api/locations', [
                'location_type' => 'desk_tray',
                'location_code' => 'tbl-01',
                'zone_label' => 'Duplicate Table',
            ])
            ->assertStatus(422);

        // Officer cannot permanently delete location
        $this->actingAs($officer, 'sanctum')
            ->deleteJson("/api/locations/{$locId}")
            ->assertStatus(403);

        // Admin can permanently delete empty location
        $this->actingAs($admin, 'sanctum')
            ->deleteJson("/api/locations/{$locId}")
            ->assertOk();
    }

    public function test_document_recording_validation_search_and_staff_restriction(): void
    {
        [$admin, $officer, $staff] = $this->createStakeholders();
        $desk = $this->createDesk('TBL-01', 'Supply Officer Desk');

        // Staff cannot record PR/PO directly
        $this->actingAs($staff, 'sanctum')
            ->postJson('/api/documents', [
                'pr_number' => 'PR-2026-0001',
                'po_number' => 'PO-2026-0001',
                'title_particulars' => 'Bond Paper A4',
                'supplier_name' => 'ABC Trading',
                'end_user_unit' => 'Registrar Office',
                'date_completed' => '2026-12-01',
                'storage_location_id' => $desk->id,
            ])
            ->assertStatus(403);

        // Invalid PR prefix rejected when enforce_pr_po_format is enabled
        $this->actingAs($officer, 'sanctum')
            ->postJson('/api/documents', [
                'pr_number' => 'INVALID-001',
                'po_number' => 'PO-2026-0001',
                'title_particulars' => 'Bond Paper A4',
                'supplier_name' => 'ABC Trading',
                'end_user_unit' => 'Registrar Office',
                'date_completed' => '2026-12-01',
                'storage_location_id' => $desk->id,
            ])
            ->assertStatus(422);

        // Valid PR/PO record auto-calculates total_amount = quantity * unit_price
        $created = $this->actingAs($officer, 'sanctum')
            ->postJson('/api/documents', [
                'pr_number' => 'PR-2026-0142',
                'po_number' => 'PO-2026-0098',
                'title_particulars' => 'EPSON L3210 Printer',
                'supplier_name' => 'EPSON Philippines',
                'end_user_unit' => 'Guidance Office',
                'quantity' => 3,
                'unit_price' => 9500.50,
                'date_completed' => '2026-12-01',
                'storage_location_id' => $desk->id,
            ]);

        $created->assertStatus(201)
            ->assertJsonPath('physical_status', 'on_desk');
        $this->assertEquals(28501.5, (float) $created->json('total_amount'));

        // Duplicate PR rejected
        $this->actingAs($officer, 'sanctum')
            ->postJson('/api/documents', [
                'pr_number' => 'PR-2026-0142',
                'po_number' => 'PO-2026-9999',
                'title_particulars' => 'Duplicate PR',
                'supplier_name' => 'Test',
                'end_user_unit' => 'CICS',
                'date_completed' => '2026-12-02',
                'storage_location_id' => $desk->id,
            ])
            ->assertStatus(422);

        // Staff can search and view documents
        $this->actingAs($staff, 'sanctum')
            ->getJson('/api/documents?search=EPSON')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.pr_number', 'PR-2026-0142');
    }

    public function test_borrow_release_return_and_relocation_lock(): void
    {
        [$admin, $officer, $staff] = $this->createStakeholders();
        $desk1 = $this->createDesk('TBL-01', 'Receiving Table');
        $desk2 = $this->createDesk('TBL-02', 'For Release Counter');

        $doc = Document::create([
            'pr_number' => 'PR-2026-0201',
            'po_number' => 'PO-2026-0201',
            'title_particulars' => 'Desktop Computers',
            'supplier_name' => 'TechCorp',
            'end_user_unit' => 'CICS Department',
            'quantity' => 5,
            'unit_price' => 35000,
            'total_amount' => 175000,
            'date_completed' => '2026-12-01',
            'storage_location_id' => $desk1->id,
            'folder_no' => '',
            'physical_status' => 'on_desk',
            'encoded_by' => $officer->id,
        ]);

        // Staff cannot directly borrow/release
        $this->actingAs($staff, 'sanctum')
            ->postJson("/api/documents/{$doc->id}/logs", [
                'borrower_name' => 'Juan Dela Cruz',
                'action' => 'checked_out',
            ])
            ->assertStatus(403);

        // Officer marks document Borrowed (checked_out)
        $this->actingAs($officer, 'sanctum')
            ->postJson("/api/documents/{$doc->id}/logs", [
                'borrower_name' => 'Juan Dela Cruz',
                'action' => 'checked_out',
                'purpose' => 'Verification',
            ])
            ->assertStatus(201);

        $doc->refresh();
        $this->assertEquals('checked_out', $doc->physical_status);

        // Relocation Lock: Borrowed document cannot be relocated directly or via request
        $this->actingAs($officer, 'sanctum')
            ->putJson("/api/documents/{$doc->id}", [
                'pr_number' => $doc->pr_number,
                'po_number' => $doc->po_number,
                'title_particulars' => $doc->title_particulars,
                'supplier_name' => $doc->supplier_name,
                'end_user_unit' => $doc->end_user_unit,
                'date_completed' => '2026-12-01',
                'storage_location_id' => $desk2->id,
            ])
            ->assertStatus(422);

        $this->actingAs($staff, 'sanctum')
            ->postJson('/api/requests', [
                'type' => 'relocation',
                'document_id' => $doc->id,
                'target_storage_location_id' => $desk2->id,
                'purpose' => 'Move while borrowed',
            ])
            ->assertStatus(422);

        // Officer returns document to On Desk
        $this->actingAs($officer, 'sanctum')
            ->postJson("/api/documents/{$doc->id}/logs", [
                'borrower_name' => 'Juan Dela Cruz',
                'action' => 'returned',
            ])
            ->assertStatus(201);

        // Officer officially releases document
        $this->actingAs($officer, 'sanctum')
            ->postJson("/api/documents/{$doc->id}/logs", [
                'borrower_name' => 'Ms. Reyes',
                'action' => 'released',
                'released_office' => 'Accounting Office',
                'purpose' => 'For payment processing',
            ])
            ->assertStatus(201);

        $doc->refresh();
        $this->assertEquals('released', $doc->physical_status);
        $this->assertEquals('Ms. Reyes', $doc->released_to);
        $this->assertEquals('Accounting Office', $doc->released_office);

        // Relocation Lock: Released document also cannot be relocated
        $this->actingAs($staff, 'sanctum')
            ->postJson('/api/requests', [
                'type' => 'relocation',
                'document_id' => $doc->id,
                'target_storage_location_id' => $desk2->id,
                'purpose' => 'Move while released',
            ])
            ->assertStatus(422);
    }

    public function test_staff_approval_request_workflow_approve_and_reject(): void
    {
        [, $officer, $staff] = $this->createStakeholders();
        $desk1 = $this->createDesk('TBL-01', 'Receiving Table');
        $desk2 = $this->createDesk('TBL-02', 'For Release Counter');

        $doc = Document::create([
            'pr_number' => 'PR-2026-0305',
            'po_number' => 'PO-2026-0305',
            'title_particulars' => 'Office Chairs',
            'supplier_name' => 'Furniture Plus',
            'end_user_unit' => 'Admin Office',
            'date_completed' => '2026-12-02',
            'storage_location_id' => $desk1->id,
            'folder_no' => '',
            'physical_status' => 'on_desk',
            'encoded_by' => $officer->id,
        ]);

        // Staff submits relocation request
        $relocReq = $this->actingAs($staff, 'sanctum')
            ->postJson('/api/requests', [
                'type' => 'relocation',
                'document_id' => $doc->id,
                'target_storage_location_id' => $desk2->id,
                'purpose' => 'Ready for release counter',
            ]);
        $relocReq->assertStatus(201);
        $reqId = $relocReq->json('id');

        // Staff cannot self-approve
        $this->actingAs($staff, 'sanctum')
            ->postJson("/api/requests/{$reqId}/approve")
            ->assertStatus(403);

        // Officer approves relocation request -> document moves to TBL-02
        $this->actingAs($officer, 'sanctum')
            ->postJson("/api/requests/{$reqId}/approve", ['review_notes' => 'Approved'])
            ->assertOk();

        $doc->refresh();
        $this->assertEquals($desk2->id, $doc->storage_location_id);

        // Staff submits checkout request, Officer rejects it
        $coReq = $this->actingAs($staff, 'sanctum')
            ->postJson('/api/requests', [
                'type' => 'checkout',
                'document_id' => $doc->id,
                'borrower_name' => 'Staff Member',
                'purpose' => 'Photocopy',
            ]);
        $coReq->assertStatus(201);

        $this->actingAs($officer, 'sanctum')
            ->postJson('/api/requests/' . $coReq->json('id') . '/reject', [
                'review_notes' => 'Already queued for release',
            ])
            ->assertOk();

        $doc->refresh();
        $this->assertEquals('on_desk', $doc->physical_status);
    }

    public function test_reports_and_settings_access_controls(): void
    {
        [$admin, $officer, $staff] = $this->createStakeholders();

        // Reports: Admin & Officer allowed, Staff forbidden
        $this->actingAs($staff, 'sanctum')->getJson('/api/reports/overview')->assertStatus(403);
        $this->actingAs($officer, 'sanctum')->getJson('/api/reports/overview')->assertOk();
        $this->actingAs($admin, 'sanctum')->getJson('/api/reports/overview')->assertOk();

        // Settings: All can read, only Admin can update or reset
        $this->actingAs($staff, 'sanctum')->getJson('/api/settings')->assertOk();
        $this->actingAs($officer, 'sanctum')
            ->putJson('/api/settings', ['fiscal_year' => '2027'])
            ->assertStatus(403);

        $this->actingAs($admin, 'sanctum')
            ->putJson('/api/settings', ['fiscal_year' => '2027', 'office_name' => 'ZPPSU Supply Section'])
            ->assertOk()
            ->assertJsonPath('settings.fiscal_year', '2027');

        $this->actingAs($admin, 'sanctum')
            ->postJson('/api/settings/reset')
            ->assertOk()
            ->assertJsonPath('settings.fiscal_year', '2026');
    }

    public function test_backup_export_and_restore_preserves_passwords_and_audit_logs(): void
    {
        [$admin, $officer, $staff] = $this->createStakeholders();
        $desk = $this->createDesk('TBL-01', 'Receiving Table');

        Document::create([
            'pr_number' => 'PR-2026-0999',
            'po_number' => 'PO-2026-0999',
            'title_particulars' => 'Backup Test Record',
            'supplier_name' => 'Test Supplier',
            'end_user_unit' => 'Supply Section',
            'date_completed' => '2026-12-01',
            'storage_location_id' => $desk->id,
            'folder_no' => '',
            'physical_status' => 'on_desk',
            'encoded_by' => $admin->id,
        ]);

        // Non-admin blocked from backup endpoints
        $this->actingAs($officer, 'sanctum')->getJson('/api/backup/status')->assertStatus(403);
        $this->actingAs($staff, 'sanctum')->getJson('/api/backup/export')->assertStatus(403);

        // Admin checks status and exports backup JSON
        $this->actingAs($admin, 'sanctum')
            ->getJson('/api/backup/status')
            ->assertOk()
            ->assertJsonPath('counts.documents', 1);

        $exportResp = $this->actingAs($admin, 'sanctum')->get('/api/backup/export');
        $exportResp->assertOk();
        $backupJson = $exportResp->getContent();
        $this->assertStringContainsString('ZPPSU DocuTrack', $backupJson);

        // AFTER backup export: staff changes password & a new audit log is created
        $this->actingAs($staff, 'sanctum')
            ->putJson('/api/account/password', [
                'current_password' => 'staff123',
                'new_password' => 'postbackup999',
                'new_password_confirmation' => 'postbackup999',
            ])
            ->assertOk();

        AuditLog::record($admin, 'post_backup_event', 'documents', 'Latest December audit log after backup', 'document', 1);

        // Delete document to simulate data loss before restore
        Document::query()->delete();
        $this->assertEquals(0, Document::count());

        // Admin restores older backup JSON
        $this->actingAs($admin, 'sanctum')
            ->postJson('/api/backup/restore', ['backup_json' => $backupJson])
            ->assertOk();

        // Document is restored!
        $this->assertEquals(1, Document::where('pr_number', 'PR-2026-0999')->count());

        // Updated staff password was PRESERVED (not overwritten by old backup!)
        $staff->refresh();
        $this->assertTrue(Hash::check('postbackup999', $staff->password));

        // Post-backup audit log was PRESERVED & merged!
        $this->assertTrue(
            AuditLog::where('description', 'Latest December audit log after backup')->exists()
        );
    }
}
