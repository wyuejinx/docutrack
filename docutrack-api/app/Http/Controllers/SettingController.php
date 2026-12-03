<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Models\SystemSetting;
use Illuminate\Http\Request;

class SettingController extends Controller
{
    protected function authorizeAdmin(Request $request): void
    {
        if ($request->user()->role !== 'admin') {
            abort(403, 'Only the Supply Head (System Admin) can modify global system settings.');
        }
    }

    public function publicSettings()
    {
        $all = SystemSetting::getAllSettings();

        return response()->json([
            'institution_name' => $all['institution_name'],
            'office_name' => $all['office_name'],
            'system_subtitle' => $all['system_subtitle'],
            'time_format' => $all['time_format'],
            'show_seconds' => $all['show_seconds'],
            'require_admin_approval' => $all['require_admin_approval'],
            'allow_self_registration' => $all['allow_self_registration'],
        ]);
    }

    public function index()
    {
        return response()->json(SystemSetting::getAllSettings());
    }

    public function update(Request $request)
    {
        $this->authorizeAdmin($request);

        $validated = $request->validate([
            'institution_name' => 'sometimes|required|string|max:255',
            'office_name' => 'sometimes|required|string|max:120',
            'system_subtitle' => 'sometimes|required|string|max:255',
            'archive_heading' => 'sometimes|required|string|max:120',
            'archive_description' => 'sometimes|required|string|max:255',
            'fiscal_year' => 'sometimes|required|string|max:10',
            'default_box_capacity' => 'sometimes|required|integer|min:1|max:1000',
            'default_folder_capacity' => 'sometimes|required|integer|min:1|max:500',
            'box_warning_threshold' => 'sometimes|required|integer|min:50|max:100',
            'cabinet_prefix' => 'sometimes|required|string|max:20',
            'shelf_prefix' => 'sometimes|required|string|max:20',
            'box_prefix' => 'sometimes|required|string|max:20',
            'enforce_box_format' => 'sometimes|boolean',
            'pr_prefix' => 'sometimes|nullable|string|max:30',
            'po_prefix' => 'sometimes|nullable|string|max:30',
            'folder_prefix' => 'sometimes|nullable|string|max:30',
            'enforce_pr_po_format' => 'sometimes|boolean',
            'default_borrow_days' => 'sometimes|required|integer|min:1|max:365',
            'time_format' => 'sometimes|required|in:12h,24h',
            'show_seconds' => 'sometimes|boolean',
            'compact_table' => 'sometimes|boolean',
            'require_admin_approval' => 'sometimes|boolean',
            'allow_self_registration' => 'sometimes|boolean',
        ]);

        foreach (['cabinet_prefix', 'shelf_prefix', 'box_prefix', 'pr_prefix', 'po_prefix', 'folder_prefix'] as $prefixKey) {
            if (array_key_exists($prefixKey, $validated) && $validated[$prefixKey] !== null) {
                $validated[$prefixKey] = strtoupper(trim((string) $validated[$prefixKey]));
            }
        }

        $updated = SystemSetting::updateSettings($validated);

        AuditLog::record(
            $request->user(),
            'settings_updated',
            'settings',
            'Updated global system settings and archival rules.'
        );

        return response()->json([
            'message' => 'General system settings saved successfully.',
            'settings' => $updated,
        ]);
    }

    public function reset(Request $request)
    {
        $this->authorizeAdmin($request);

        $defaults = SystemSetting::resetToDefaults();

        AuditLog::record(
            $request->user(),
            'settings_reset',
            'settings',
            'Restored general system settings to ZPPSU defaults.'
        );

        return response()->json([
            'message' => 'General settings restored to ZPPSU defaults.',
            'settings' => $defaults,
        ]);
    }
}
