<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Models\Document;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

class UserController extends Controller
{
    protected function authorizeAdmin(Request $request)
    {
        if ($request->user()->role !== 'admin') {
            abort(403, 'Only the Supply Head (System Admin) can manage and verify user accounts.');
        }
    }

    public function index(Request $request)
    {
        $this->authorizeAdmin($request);
        User::ensureRolesAndDefaultAccounts();

        return User::orderByRaw('is_active ASC, created_at DESC')->get();
    }

    public function store(Request $request)
    {
        $this->authorizeAdmin($request);
        User::ensureRolesAndDefaultAccounts();

        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'email' => 'required|email|unique:users,email',
            'password' => 'required|string|min:6',
            'role' => 'required|in:admin,supply_officer,supply_staff',
            'is_active' => 'nullable|boolean',
        ]);

        $user = User::create([
            'name' => trim($validated['name']),
            'email' => strtolower(trim($validated['email'])),
            'password' => Hash::make($validated['password']),
            'role' => $validated['role'],
            'is_active' => $validated['is_active'] ?? false,
        ]);

        AuditLog::record(
            $request->user(),
            'user_created',
            'users',
            "Created {$user->role} account for {$user->name} ({$user->email}).",
            'user',
            $user->id
        );

        return response()->json($user, 201);
    }

    public function update(Request $request, $id)
    {
        $this->authorizeAdmin($request);
        $user = User::findOrFail($id);

        $validated = $request->validate([
            'name' => 'sometimes|required|string|max:255',
            'email' => 'sometimes|required|email|unique:users,email,' . $user->id,
            'password' => 'nullable|string|min:6',
            'role' => 'sometimes|required|in:admin,supply_officer,supply_staff',
            'is_active' => 'sometimes|boolean',
        ]);

        if ($user->id === $request->user()->id && isset($validated['is_active']) && ! $validated['is_active']) {
            return response()->json([
                'message' => 'You cannot deactivate your own Administrator account.',
            ], 422);
        }

        $updateData = [];
        if (isset($validated['name'])) {
            $updateData['name'] = trim($validated['name']);
        }
        if (isset($validated['email'])) {
            $updateData['email'] = strtolower(trim($validated['email']));
        }
        if (! empty($validated['password'])) {
            $updateData['password'] = Hash::make($validated['password']);
        }
        if (isset($validated['role'])) {
            $updateData['role'] = $validated['role'];
        }
        if (isset($validated['is_active'])) {
            $updateData['is_active'] = (bool) $validated['is_active'];
            if (! $updateData['is_active']) {
                $user->tokens()->delete();
            }
        }

        $user->update($updateData);

        AuditLog::record(
            $request->user(),
            'user_updated',
            'users',
            "Updated account for {$user->name} (role: {$user->role}, status: " . ($user->is_active ? 'Approved' : 'Pending') . ').',
            'user',
            $user->id
        );

        return response()->json($user);
    }

    public function destroy(Request $request, $id)
    {
        $this->authorizeAdmin($request);
        $user = User::findOrFail($id);

        if ($user->id === $request->user()->id) {
            return response()->json([
                'message' => 'You cannot delete your own Administrator account.',
            ], 422);
        }

        if (Document::where('encoded_by', $user->id)->exists()) {
            return response()->json([
                'message' => 'Cannot delete this user because they have archived documents on record. Deactivate their account instead.',
            ], 422);
        }

        $targetName = $user->name;
        $targetEmail = $user->email;
        $targetId = $user->id;

        $user->tokens()->delete();
        $user->delete();

        AuditLog::record(
            $request->user(),
            'user_deleted',
            'users',
            "Removed user account {$targetName} ({$targetEmail}).",
            'user',
            $targetId
        );

        return response()->json(['message' => 'User account removed successfully.']);
    }
}
