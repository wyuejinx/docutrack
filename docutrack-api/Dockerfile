FROM php:8.3-cli

# Install system dependencies and PHP extensions required by Laravel + MySQL
RUN apt-get update && apt-get install -y \
    git \
    unzip \
    libzip-dev \
    libonig-dev \
    && docker-php-ext-install pdo_mysql mbstring zip bcmath \
    && rm -rf /var/lib/apt/lists/*

# Install Composer
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

WORKDIR /app

# Copy composer files first for better Docker layer caching
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-interaction --prefer-dist --no-scripts --no-autoloader

# Copy application source
COPY . .

# Generate optimized autoloader and ensure writable storage directories
RUN composer dump-autoload --optimize --no-dev \
    && mkdir -p storage/framework/sessions storage/framework/views storage/framework/cache storage/logs bootstrap/cache \
    && chmod -R 775 storage bootstrap/cache

EXPOSE 8000

# Clear any cached config, run migrations, ensure default accounts, and bind to Railway's PORT
CMD ["sh", "-c", "php artisan config:clear && php artisan migrate --force && php artisan docutrack:ensure-accounts && php artisan serve --host=0.0.0.0 --port=${PORT:-8000}"]
