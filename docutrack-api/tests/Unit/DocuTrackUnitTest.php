<?php

namespace Tests\Unit;

use App\Models\StorageLocation;
use App\Models\SystemSetting;
use Tests\TestCase;

class DocuTrackUnitTest extends TestCase
{
    public function test_storage_location_type_constants_match_desk_and_rack_model(): void
    {
        $this->assertEquals('desk_tray', StorageLocation::TYPE_DESK_TRAY);
        $this->assertEquals('file_rack', StorageLocation::TYPE_FILE_RACK);
    }

    public function test_system_setting_defaults_contain_required_zppsu_configuration(): void
    {
        $defaults = SystemSetting::DEFAULTS;

        $this->assertEquals('Zamboanga Peninsula Polytechnic State University', $defaults['institution_name']);
        $this->assertEquals('ZPPSU Supply Section', $defaults['office_name']);
        $this->assertEquals('PR & PO Desk & Release Tracking System', $defaults['system_subtitle']);
        $this->assertEquals('PR-2026-', $defaults['pr_prefix']);
        $this->assertEquals('PO-2026-', $defaults['po_prefix']);
        $this->assertTrue($defaults['enforce_pr_po_format']);
        $this->assertTrue($defaults['require_admin_approval']);
    }
}
