<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\SystemSetting;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

class AuthController extends Controller
{
    public function register(Request $request)
    {
        User::ensureRolesAndDefaultAccounts();
        $settings = SystemSetting::getAllSettings();

        if (! ($settings['allow_self_registration'] ?? true)) {
            return response()->json([
                'message' => 'Self-registration is currently disabled by the System Administrator. Please ask the Admin to create your account.',
            ], 403);
        }

        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'email' => 'required|email|unique:users,email',
            'password' => 'required|string|min:6',
            'role' => 'required|in:supply_officer,supply_staff',
        ]);

        $requireApproval = (bool) ($settings['require_admin_approval'] ?? true);

        $user = User::create([
            'name' => trim($validated['name']),
            'email' => strtolower(trim($validated['email'])),
            'password' => Hash::make($validated['password']),
            'role' => $validated['role'],
            'is_active' => ! $requireApproval,
        ]);

        $roleLabel = $user->role === 'supply_officer' ? 'Supply Officer' : 'Supply Staff';

        $message = $requireApproval
            ? "Account created for {$user->name} ({$roleLabel}). Your account is now pending verification and approval by the Admin before you can sign in."
            : "Account created for {$user->name} ({$roleLabel}). You can now sign in immediately.";

        return response()->json([
            'message' => $message,
            'user' => $user,
        ], 201);
    }

    public function login(Request $request)
    {
        User::ensureRolesAndDefaultAccounts();

        $request->validate([
            'email' => 'required|email',
            'password' => 'required',
        ]);

        $normalizedEmail = strtolower(trim((string) $request->email));
        $user = User::whereRaw('LOWER(email) = ?', [$normalizedEmail])->first();

        if (! $user || ! Hash::check($request->password, $user->password)) {
            return response()->json(['message' => 'Invalid email address or password.'], 401);
        }

        if (! $user->is_active) {
            return response()->json([
                'message' => 'Your account is pending verification and approval by the System Administrator. Please ask the Admin to approve your account first.',
            ], 403);
        }

        $token = $user->createToken('docutrack-token')->plainTextToken;

        return response()->json([
            'user' => $user,
            'token' => $token,
        ]);
    }

    public function logout(Request $request)
    {
        $request->user()->currentAccessToken()->delete();
        return response()->json(['message' => 'Logged out successfully.']);
    }

    public function updatePassword(Request $request)
    {
        $validated = $request->validate([
            'current_password' => 'required|string',
            'new_password' => 'required|string|min:6|confirmed',
        ]);

        $user = $request->user();

        if (! Hash::check($validated['current_password'], $user->password)) {
            return response()->json([
                'message' => 'Your current password is incorrect.',
            ], 422);
        }

        if (Hash::check($validated['new_password'], $user->password)) {
            return response()->json([
                'message' => 'Your new password must be different from your current password.',
            ], 422);
        }

        $user->update([
            'password' => Hash::make($validated['new_password']),
        ]);

        AuditLog::record(
            $user,
            'password_updated',
            'users',
            "{$user->name} updated their own account password.",
            'user',
            $user->id
        );

        return response()->json([
            'message' => 'Password changed successfully!',
        ]);
    }
}