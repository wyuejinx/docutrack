<?php

namespace Tests\Feature;

use App\Models\Document;
use App\Models\StorageLocation;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class DocuTrackEdgeCaseTest extends TestCase
{
    use RefreshDatabase;

    private function makeUser(string $role, string $email): User
    {
        return User::create([
            'name' => strtoupper($role),
            'email' => $email,
            'password' => Hash::make('secret123'),
            'role' => $role,
            'is_active' => true,
        ]);
    }

    public function test_unauthenticated_requests_are_rejected_with_401(): void
    {
        $this->getJson('/api/documents')->assertStatus(401);
        $this->getJson('/api/locations')->assertStatus(401);
        $this->getJson('/api/requests')->assertStatus(401);
        $this->getJson('/api/reports/overview')->assertStatus(401);
        $this->getJson('/api/backup/status')->assertStatus(401);
    }

    public function test_logout_revokes_sanctum_token(): void
    {
        $user = $this->makeUser('supply_officer', 'logout@docutrack.local');
        $login = $this->postJson('/api/login', [
            'email' => 'logout@docutrack.local',
            'password' => 'secret123',
        ])->assertOk();

        $token = $login->json('token');

        $this->withHeader('Authorization', "Bearer {$token}")
            ->postJson('/api/logout')
            ->assertOk();

        $this->assertEquals(0, $user->tokens()->count());
    }

    public function test_new_location_request_approval_creates_storage_location(): void
    {
        $officer = $this->makeUser('supply_officer', 'off@docutrack.local');
        $staff = $this->makeUser('supply_staff', 'stf@docutrack.local');

        $req = $this->actingAs($staff, 'sanctum')
            ->postJson('/api/requests', [
                'type' => 'new_location',
                'location_type' => 'file_rack',
                'location_code' => 'RCK-01',
                'zone_label' => 'Active FY 2026 Rack',
                'shelf_no' => 'Tier A',
                'max_capacity' => 60,
                'purpose' => 'Need overflow open rack for Q4 POs',
            ])
            ->assertStatus(201);

        $this->actingAs($officer, 'sanctum')
            ->postJson('/api/requests/' . $req->json('id') . '/approve', [
                'review_notes' => 'Approved for Q4',
            ])
            ->assertOk();

        $this->assertDatabaseHas('storage_locations', [
            'location_code' => 'RCK-01',
            'location_type' => 'file_rack',
            'zone_label' => 'Active FY 2026 Rack',
        ]);
    }

    public function test_invalid_backup_json_payload_is_rejected_with_422(): void
    {
        $admin = $this->makeUser('admin', 'adm@docutrack.local');

        $this->actingAs($admin, 'sanctum')
            ->postJson('/api/backup/restore', [
                'backup_json' => '{"app":"WrongApp","tables":{}}',
            ])
            ->assertStatus(422);
    }

    public function test_official_release_request_approval_updates_document_status(): void
    {
        $officer = $this->makeUser('supply_officer', 'off2@docutrack.local');
        $staff = $this->makeUser('supply_staff', 'stf2@docutrack.local');

        $desk = StorageLocation::create([
            'location_type' => StorageLocation::TYPE_DESK_TRAY,
            'cabinet_no' => 'TABLES & DESKS',
            'shelf_no' => 'For Release Tray',
            'box_no' => 'TBL-03',
            'location_code' => 'TBL-03',
            'zone_label' => 'For Release Counter',
            'max_capacity' => 50,
            'is_full' => false,
        ]);

        $doc = Document::create([
            'pr_number' => 'PR-2026-0777',
            'po_number' => 'PO-2026-0777',
            'title_particulars' => 'Lab Equipment',
            'supplier_name' => 'MedLab Supply',
            'end_user_unit' => 'Science Dept',
            'date_completed' => '2026-12-03',
            'storage_location_id' => $desk->id,
            'folder_no' => '',
            'physical_status' => 'on_desk',
            'encoded_by' => $officer->id,
        ]);

        $req = $this->actingAs($staff, 'sanctum')
            ->postJson('/api/requests', [
                'type' => 'release',
                'document_id' => $doc->id,
                'borrower_name' => 'Mr. Santos',
                'released_office' => 'Budget Office',
                'purpose' => 'For obligation routing',
            ])
            ->assertStatus(201);

        $this->actingAs($officer, 'sanctum')
            ->postJson('/api/requests/' . $req->json('id') . '/approve', [
                'review_notes' => 'Released',
            ])
            ->assertOk();

        $doc->refresh();
        $this->assertEquals('released', $doc->physical_status);
        $this->assertEquals('Mr. Santos', $doc->released_to);
        $this->assertEquals('Budget Office', $doc->released_office);
    }

    public function test_remaining_crud_and_listing_endpoints_cover_full_api_surface(): void
    {
        $admin = $this->makeUser('admin', 'admin3@docutrack.local');
        $officer = $this->makeUser('supply_officer', 'officer3@docutrack.local');

        // Users index, create, show, delete
        $this->actingAs($admin, 'sanctum')->getJson('/api/users')->assertOk();
        $createdUser = $this->actingAs($admin, 'sanctum')
            ->postJson('/api/users', [
                'name' => 'Temp Staff',
                'email' => 'temp@docutrack.local',
                'password' => 'temp123',
                'role' => 'supply_staff',
                'is_active' => true,
            ])
            ->assertStatus(201);
        $tempUserId = $createdUser->json('id');
        $this->actingAs($admin, 'sanctum')->deleteJson("/api/users/{$tempUserId}")->assertOk();

        // Locations index, show, update
        $desk = StorageLocation::create([
            'location_type' => StorageLocation::TYPE_DESK_TRAY,
            'cabinet_no' => 'TABLES & DESKS',
            'shelf_no' => 'Incoming',
            'box_no' => 'TBL-09',
            'location_code' => 'TBL-09',
            'zone_label' => 'Receiving Table 9',
            'max_capacity' => 50,
            'is_full' => false,
        ]);
        $this->actingAs($officer, 'sanctum')->getJson('/api/locations')->assertOk();
        $this->actingAs($officer, 'sanctum')->getJson("/api/locations/{$desk->id}")->assertOk();
        $this->actingAs($officer, 'sanctum')
            ->putJson("/api/locations/{$desk->id}", [
                'location_type' => 'desk_tray',
                'location_code' => 'TBL-09',
                'zone_label' => 'Updated Receiving Table 9',
                'shelf_no' => 'Updated Tray',
                'max_capacity' => 60,
            ])
            ->assertOk();

        // Documents show & delete + Requests index
        $doc = Document::create([
            'pr_number' => 'PR-2026-0888',
            'po_number' => 'PO-2026-0888',
            'title_particulars' => 'Staplers & Folders',
            'supplier_name' => 'PaperMart',
            'end_user_unit' => 'Registrar',
            'date_completed' => '2026-12-03',
            'storage_location_id' => $desk->id,
            'folder_no' => '',
            'physical_status' => 'on_desk',
            'encoded_by' => $officer->id,
        ]);
        $staff = $this->makeUser('supply_staff', 'staff3@docutrack.local');
        $this->actingAs($officer, 'sanctum')->getJson("/api/documents/{$doc->id}")->assertOk();
        $this->actingAs($officer, 'sanctum')->getJson('/api/requests')->assertOk();
        $this->actingAs($staff, 'sanctum')->deleteJson("/api/documents/{$doc->id}")->assertStatus(403);
        $this->actingAs($admin, 'sanctum')->deleteJson("/api/documents/{$doc->id}")->assertOk();
    }
}
