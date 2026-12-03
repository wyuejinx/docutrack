<?php

use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return response()->json([
        'app' => 'ZPPSU Supply Section • DocuTrack API',
        'status' => 'online',
        'api_base' => url('/api'),
    ]);
});
