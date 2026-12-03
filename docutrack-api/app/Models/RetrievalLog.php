<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class RetrievalLog extends Model
{
    protected $fillable = [
        'document_id',
        'user_id',
        'borrower_name',
        'action',
        'purpose',
        'logged_at',
    ];

    protected $casts = [
        'logged_at' => 'datetime',
    ];

    public function document()
    {
        return $this->belongsTo(Document::class);
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }
}